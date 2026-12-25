import { GitHubClient, RepoMetadata } from '../github';
import { parseRoadmap, diffRoadmapItems } from '../parsers/roadmap';
import { parseTasks } from '../parsers/tasks';
import { parseMetrics } from '../parsers/metrics';
import { parseFeatures } from '../parsers/features';
import { calculateDocHealthState, hashContent } from '../doc-health';
import { isTestFile, parseTestFile } from '../parsers/test-cases';
import { aggregateCodeDensity } from '../parsers/code-density';
import logger from '../log';

const MAX_TEST_FILES = 150;
// Code only: fixtures and screenshots under test directories hold no test cases.
const TESTABLE_SOURCE = /\.([cm]?[jt]sx?|py|go|rs|java|rb|php|cs|swift|kt|scala)$/i;
const SOURCE_FILE = /\.(ts|tsx|js|jsx|py|go|rs|java|rb|php|c|h|cpp|hpp|cs|swift|kt|scala|sh|sql)$/i;
const DOC_PATHS = [
    'ROADMAP.md', 'roadmap.md', 'docs/ROADMAP.md', 'TASKS.md', 'docs/TASKS.md', 'METRICS.md', 'docs/METRICS.md',
    'FEATURES.md', 'docs/FEATURES.md', 'README.md', 'LICENSE.md', 'CHANGELOG.md', 'docs/CHANGELOG.md',
    'CONTRIBUTING.md', '.github/CONTRIBUTING.md', 'docs/CONTRIBUTING.md',
];

// Docs parsed into stored rows: a cut-off copy would delete the rows past the cut.
const PARSED_DOC_PATHS = DOC_PATHS.filter((p) => /(ROADMAP|TASKS|METRICS|FEATURES)\.md$/i.test(p));

// PostgreSQL NUMERIC columns reject Infinity/-Infinity; return null for any non-finite value.
function finiteOrNull(n: number | null | undefined): number | null {
    return n != null && Number.isFinite(n) ? n : null;
}

/** File-derived data: test counts, code density and the tracked docs. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function syncRepoContent(repo: RepoMetadata, github: GitHubClient, db: any): Promise<void> {
    const owner = repo.fullName.split('/')[0];
    const repoId = await findRepoId(repo, db);

    // Get file list for best practices and community standards checks
    let fileList: string[] = [];
    try {
        fileList = await github.getRepoFileList(repo.name, owner);
    } catch (e) {
        console.warn('Failed to fetch file list for %s', repo.fullName, e);
    }

    // Test files and a sample of source files (up to 40), plus every doc
    // candidate, all read in a few bulk requests: one request per file ran past
    // the per-invocation subrequest limit. A failed read throws, so docs are
    // never recorded as missing just because GitHub couldn't be reached.
    const testFiles = fileList.filter((f) => TESTABLE_SOURCE.test(f) && isTestFile(f)).slice(0, MAX_TEST_FILES);
    const sampledFiles = fileList.filter((f) => SOURCE_FILE.test(f)).slice(0, 40);
    const contents = await github.getFileContents(repo.name, [...new Set([...DOC_PATHS, ...testFiles, ...sampledFiles])], owner, PARSED_DOC_PATHS);
    const read = (path: string): string | null => contents.get(path) ?? null;
    const firstOf = (...paths: string[]): string | null => paths.map(read).find((c) => !!c) ?? null;

    // Every write below is collected and sent as one transaction.
    const writes: unknown[] = [];

    let testCaseCount = 0;
    let testDescribeCount = 0;
    try {
        for (const testFile of testFiles) {
            const content = read(testFile);
            if (content) {
                const stats = parseTestFile(content);
                testCaseCount += stats.tests;
                testDescribeCount += stats.describes;
            }
        }
    } catch (e) {
        console.warn('Failed to count test cases for %s', repo.fullName, e);
    }

    // Update repo with test case counts
    writes.push(db`
        UPDATE repos
        SET test_case_count = ${testCaseCount}, test_describe_count = ${testDescribeCount}
        WHERE id = ${repoId}
    `);

    // Compute token density + comment-to-code ratio from source files.
    let tokenDensity: number | null = null;
    let commentToCodeRatio: number | null = null;
    try {
        const analyzed: { path: string; content: string }[] = [];
        for (const file of sampledFiles) {
            const content = read(file);
            if (content) analyzed.push({ path: file, content });
        }
        const density = aggregateCodeDensity(analyzed);
        tokenDensity = density.tokenDensity;
        commentToCodeRatio = density.commentToCodeRatio;
    } catch (e) {
        console.warn('Failed to compute code density for %s', repo.fullName, e);
    }

    writes.push(db`
        UPDATE repos
        SET token_density = ${finiteOrNull(tokenDensity)},
            comment_to_code_ratio = ${finiteOrNull(commentToCodeRatio)}
        WHERE id = ${repoId}
    `);

    // ROADMAP.md (try uppercase, lowercase, then docs/ subdirectory)
    const roadmapContent = firstOf('ROADMAP.md', 'roadmap.md', 'docs/ROADMAP.md');
    // Core docs should be in root - no template comparison
    const roadmapHealthState = calculateDocHealthState(!!roadmapContent, roadmapContent, null);
    if (roadmapContent) {
        const roadmapData = parseRoadmap(roadmapContent);
        logger.debug(`[SYNC] ${repo.name} - Roadmap items parsed: ${roadmapData.items.length}`);
        if (roadmapData.items.length === 0) {
            logger.debug(`[SYNC] ${repo.name} - Roadmap content preview:`, roadmapContent.substring(0, 200));
        }
        // Merge instead of delete+insert so DB-only fields (e.g. linked_pr_number,
        // agent_task_id) survive re-syncs - only items no longer present in
        // ROADMAP.md are removed.
        const existingItems = await db`SELECT id, title FROM roadmap_items WHERE repo_id = ${repoId}`;
        const plan = diffRoadmapItems(existingItems, roadmapData.items);
        for (const item of plan.toUpdate) {
            writes.push(db`
                UPDATE roadmap_items
                SET quarter = ${item.quarter}, status = ${item.status}, updated_at = NOW()
                WHERE id = ${item.id}
            `);
        }
        for (const item of plan.toInsert) {
            writes.push(db`
                INSERT INTO roadmap_items (repo_id, title, quarter, status)
                VALUES (${repoId}, ${item.title}, ${item.quarter}, ${item.status})
            `);
        }
        for (const staleId of plan.toDeleteIds) {
            writes.push(db`DELETE FROM roadmap_items WHERE id = ${staleId}`);
        }
    }
    writes.push(db`
        INSERT INTO doc_status (repo_id, doc_type, exists, health_state, content_hash, template_version, last_checked)
        VALUES (
            ${repoId}, 'roadmap', ${!!roadmapContent}, ${roadmapHealthState}, ${roadmapContent ? hashContent(roadmapContent) : null}, NULL, NOW()
        )
        ON CONFLICT (repo_id, doc_type) DO UPDATE SET
            exists = EXCLUDED.exists,
            health_state = EXCLUDED.health_state,
            content_hash = EXCLUDED.content_hash,
            template_version = EXCLUDED.template_version,
            last_checked = EXCLUDED.last_checked
    `);

    // TASKS.md (try root then docs/ subdirectory)
    const tasksContent = firstOf('TASKS.md', 'docs/TASKS.md');
    // Core docs should be in root - no template comparison
    const tasksHealthState = calculateDocHealthState(!!tasksContent, tasksContent, null);
    if (tasksContent) {
        const tasksData = parseTasks(tasksContent);
        logger.debug(`[SYNC] ${repo.name} - Tasks parsed: ${tasksData.tasks.length}`);
        if (tasksData.tasks.length === 0) {
            logger.debug(`[SYNC] ${repo.name} - Tasks content preview:`, tasksContent.substring(0, 200));
        }
        writes.push(db`DELETE FROM tasks WHERE repo_id = ${repoId}`);

        // Track seen task IDs to handle duplicates
        const seenTaskIds = new Set<string>();

        for (const task of tasksData.tasks) {
            let taskId = task.id;
            let counter = 1;

            // If duplicate task_id, append counter to make it unique
            while (seenTaskIds.has(taskId)) {
                taskId = `${task.id}-${counter}`;
                counter++;
            }
            seenTaskIds.add(taskId);

            writes.push(db`
                INSERT INTO tasks (repo_id, task_id, title, status, section, subsection, priority, owner)
                VALUES (${repoId}, ${taskId}, ${task.title}, ${task.status}, ${task.section}, ${task.subsection},
                        ${task.priority ?? null}, ${task.owner ?? null})
            `);
        }
    }
    writes.push(db`
        INSERT INTO doc_status (repo_id, doc_type, exists, health_state, content_hash, template_version, last_checked)
        VALUES (
            ${repoId}, 'tasks', ${!!tasksContent}, ${tasksHealthState}, ${tasksContent ? hashContent(tasksContent) : null}, NULL, NOW()
        )
        ON CONFLICT (repo_id, doc_type) DO UPDATE SET
            exists = EXCLUDED.exists,
            health_state = EXCLUDED.health_state,
            content_hash = EXCLUDED.content_hash,
            template_version = EXCLUDED.template_version,
            last_checked = EXCLUDED.last_checked
    `);

    // METRICS.md (try root then docs/ subdirectory)
    const metricsContent = firstOf('METRICS.md', 'docs/METRICS.md');
    const metricsHealthState = calculateDocHealthState(!!metricsContent, metricsContent, null);
    let coverageScore: number | null = null;
    if (metricsContent) {
        const metricsData = parseMetrics(metricsContent);
        // Use logger.debug so these parser logs can be gated in production
        logger.debug(`[SYNC] ${repo.name} - Metrics parsed: ${metricsData.metrics.length}`);
        if (metricsData.metrics.length === 0) {
            logger.debug(`[SYNC] ${repo.name} - Metrics content preview:`, metricsContent.substring(0, 200));
        }
        writes.push(db`DELETE FROM metrics WHERE repo_id = ${repoId}`);
        for (const metric of metricsData.metrics) {
            writes.push(db`
                INSERT INTO metrics (repo_id, metric_name, value, unit, timestamp)
                VALUES (${repoId}, ${metric.name}, ${metric.value}, ${metric.unit}, NOW())
            `);
            // Extract coverage metric for repos table
            if (metric.name.toLowerCase().includes('coverage') && metric.unit === '%') {
                // Value is already normalized to 0-100 range by parser
                coverageScore = metric.value;
            }
        }
    }

    // Always update coverage_score (set to NULL if no coverage found)
    writes.push(db`
        UPDATE repos
        SET coverage_score = ${finiteOrNull(coverageScore)}
        WHERE id = ${repoId}
    `);
    writes.push(db`
        INSERT INTO doc_status (repo_id, doc_type, exists, health_state, content_hash, last_checked)
        VALUES (${repoId}, 'metrics', ${!!metricsContent}, ${metricsHealthState}, ${metricsContent ? hashContent(metricsContent) : null}, NOW())
        ON CONFLICT (repo_id, doc_type) DO UPDATE SET
            exists = EXCLUDED.exists,
            health_state = EXCLUDED.health_state,
            content_hash = EXCLUDED.content_hash,
            last_checked = EXCLUDED.last_checked
    `);

    // FEATURES.md (try root then docs/ subdirectory)
    const featuresContent = firstOf('FEATURES.md', 'docs/FEATURES.md');
    const featuresHealthState = calculateDocHealthState(!!featuresContent, featuresContent, null);
    if (featuresContent) {
        const featuresData = parseFeatures(featuresContent);
        logger.debug(`[SYNC] ${repo.name} - Features categories parsed: ${featuresData.categories.length}`);
        if (featuresData.categories.length === 0) {
            logger.debug(`[SYNC] ${repo.name} - Features content preview:`, featuresContent.substring(0, 200));
        }
        writes.push(db`DELETE FROM features WHERE repo_id = ${repoId}`);
        for (const category of featuresData.categories) {
            writes.push(db`
                INSERT INTO features (repo_id, category, title, description, items)
                VALUES (${repoId}, ${category.name}, ${category.name}, ${category.description || ''}, ${category.items})
            `);
        }
    }
    writes.push(db`
        INSERT INTO doc_status (repo_id, doc_type, exists, health_state, content_hash, last_checked)
        VALUES (${repoId}, 'features', ${!!featuresContent}, ${featuresHealthState}, ${featuresContent ? hashContent(featuresContent) : null}, NOW())
        ON CONFLICT (repo_id, doc_type) DO UPDATE SET
            exists = EXCLUDED.exists,
            health_state = EXCLUDED.health_state,
            content_hash = EXCLUDED.content_hash,
            last_checked = EXCLUDED.last_checked
    `);

    // Other docs (README, LICENSE — root only; CHANGELOG, CONTRIBUTING — also check docs/)
    for (const docFile of ['README.md', 'LICENSE.md']) {
        const content = read(docFile);
        const docType = docFile.replace('.md', '').toLowerCase();
        const healthState = calculateDocHealthState(!!content, content, null);
        writes.push(db`
            INSERT INTO doc_status (repo_id, doc_type, exists, health_state, content_hash, last_checked)
            VALUES (${repoId}, ${docType}, ${content !== null}, ${healthState}, ${content ? hashContent(content) : null}, NOW())
            ON CONFLICT (repo_id, doc_type) DO UPDATE SET
                exists = EXCLUDED.exists,
                health_state = EXCLUDED.health_state,
                content_hash = EXCLUDED.content_hash,
                last_checked = EXCLUDED.last_checked
        `);
    }

    // CHANGELOG.md (try root then docs/ subdirectory)
    const changelogContent = firstOf('CHANGELOG.md', 'docs/CHANGELOG.md');
    const changelogHealthState = calculateDocHealthState(!!changelogContent, changelogContent, null);
    writes.push(db`
        INSERT INTO doc_status (repo_id, doc_type, exists, health_state, content_hash, last_checked)
        VALUES (${repoId}, 'changelog', ${changelogContent !== null}, ${changelogHealthState}, ${changelogContent ? hashContent(changelogContent) : null}, NOW())
        ON CONFLICT (repo_id, doc_type) DO UPDATE SET
            exists = EXCLUDED.exists,
            health_state = EXCLUDED.health_state,
            content_hash = EXCLUDED.content_hash,
            last_checked = EXCLUDED.last_checked
    `);

    // CONTRIBUTING.md (try root, then .github/, then docs/ — matches community-standards.ts order)
    const contributingContent = firstOf('CONTRIBUTING.md', '.github/CONTRIBUTING.md', 'docs/CONTRIBUTING.md');
    const contributingHealthState = calculateDocHealthState(!!contributingContent, contributingContent, null);
    writes.push(db`
        INSERT INTO doc_status (repo_id, doc_type, exists, health_state, content_hash, last_checked)
        VALUES (${repoId}, 'contributing', ${contributingContent !== null}, ${contributingHealthState}, ${contributingContent ? hashContent(contributingContent) : null}, NOW())
        ON CONFLICT (repo_id, doc_type) DO UPDATE SET
            exists = EXCLUDED.exists,
            health_state = EXCLUDED.health_state,
            content_hash = EXCLUDED.content_hash,
            last_checked = EXCLUDED.last_checked
    `);

    await db.transaction(writes);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function findRepoId(repo: RepoMetadata, db: any): Promise<string> {
    const rows = await db`SELECT id FROM repos WHERE full_name = ${repo.fullName}`;
    if (!rows[0]) throw new Error('Repo row missing; run the metrics step first');
    return rows[0].id;
}