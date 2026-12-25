import { RepoMetadata } from '../github';
import { calculateHealthScore } from '../health-score';
import { buildHealthScoreInputs, type RepoHealthFields, type RepoHealthRows } from '../health-score-inputs';
import logger from '../log';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function syncRepoHealthScore(repo: RepoMetadata, db: any): Promise<number> {
    const repoId = await findRepoId(repo, db);
    let partialSteps = 0;

    try {
        // Score from the persisted rows (the upsert above wrote every repo
        // column the score reads) so a later profile change or dashboard
        // recompute lands on the same number.
        const [repoRows, docStatuses, bestPractices, communityStandards, metrics] = await db.transaction([
            db`SELECT * FROM repos WHERE id = ${repoId} LIMIT 1`,
            db`SELECT * FROM doc_status WHERE repo_id = ${repoId}`,
            db`SELECT * FROM best_practices WHERE repo_id = ${repoId}`,
            db`SELECT * FROM community_standards WHERE repo_id = ${repoId}`,
            db`SELECT * FROM metrics WHERE repo_id = ${repoId} ORDER BY timestamp DESC`,
        ]);
        const repoRow = repoRows[0];

        const healthScore = calculateHealthScore(
            buildHealthScoreInputs(repoRow as RepoHealthFields, {
                docStatuses,
                bestPractices,
                communityStandards,
                metrics,
            } as RepoHealthRows)
        );

        await db`
            UPDATE repos
            SET health_score = ${healthScore.total}
            WHERE id = ${repoId}
        `;

        // Record a time-series snapshot so velocity and tech-debt can be
        // trended over rolling quarters.
        try {
            await db`
                INSERT INTO repo_snapshots (
                    repo_id, commit_frequency, avg_pr_merge_time_hours,
                    health_score, open_prs, total_loc
                )
                VALUES (
                    ${repoId}, ${repoRow.commit_frequency ?? null}, ${repoRow.avg_pr_merge_time_hours ?? null},
                    ${healthScore.total}, ${repoRow.open_prs ?? 0}, ${repoRow.total_loc ?? 0}
                )
            `;
        } catch (snapshotError) {
            console.warn('Failed to record snapshot for %s', repo.fullName, snapshotError);
        }

        logger.info(`✓ Health score for ${repo.name}: ${healthScore.total}/100`);
    } catch (e) {
        console.warn('Failed to calculate health score for %s', repo.fullName, e);
        partialSteps++;
    }

    return partialSteps;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function findRepoId(repo: RepoMetadata, db: any): Promise<string> {
    const rows = await db`SELECT id FROM repos WHERE full_name = ${repo.fullName}`;
    if (!rows[0]) throw new Error('Repo row missing; run the metrics step first');
    return rows[0].id;
}