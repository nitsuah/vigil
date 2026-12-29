import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import logger from '@/lib/log';
import { createOctokitClient } from '@/lib/githubClient';
import { ensureSchema, getNeonClient } from '@/lib/db';
import { checkPushAccess } from '@/lib/repo-access';

/** "Run journeys now": workflow_dispatch of the repo's journeys workflow. */
export async function POST(
    req: NextRequest,
    props: { params: Promise<{ name: string }> }
) {
    try {
        const session = await auth();
        if (!session?.user || !session.accessToken) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        const { name } = await props.params;
        // Short names repeat across owners, so the caller names the exact repo.
        const fullName = ((await req.json().catch(() => null)) as { fullName?: unknown } | null)?.fullName;
        if (typeof fullName !== 'string' || fullName.split('/').length !== 2 || fullName.split('/')[1] !== name) {
            return NextResponse.json({ error: 'fullName must be owner/name for this repository' }, { status: 400 });
        }
        const db = getNeonClient();
        await ensureSchema(db);
        const rows = await db`SELECT id FROM repos WHERE full_name = ${fullName}`;
        if (rows.length === 0) {
            return NextResponse.json({ error: 'Repo not found' }, { status: 404 });
        }
        if ((await checkPushAccess(fullName, session.accessToken)) !== 'push') {
            return NextResponse.json({ error: 'You need write access to run journeys' }, { status: 403 });
        }

        const [owner, repo] = fullName.split('/');
        const octokit = createOctokitClient(session.accessToken);
        const { data } = await octokit.actions.listRepoWorkflows({ owner, repo, per_page: 100 });
        const matches = data.workflows.filter((w) => /^\.github\/workflows\/[^/]*journeys[^/]*\.ya?ml$/i.test(w.path));
        // The scaffolded name wins; any other name must be the only candidate.
        const workflow = matches.find((w) => /\/journeys\.ya?ml$/i.test(w.path)) ?? (matches.length === 1 ? matches[0] : undefined);
        if (!workflow) {
            return NextResponse.json(
                { error: matches.length ? 'Several journeys workflows found; start the right one on GitHub' : 'No journeys workflow found' },
                { status: 404 }
            );
        }
        const { data: info } = await octokit.repos.get({ owner, repo });
        await octokit.actions.createWorkflowDispatch({ owner, repo, workflow_id: workflow.id, ref: info.default_branch });
        return NextResponse.json({ success: true });
    } catch (error) {
        logger.warn('[journeys] Failed to start journeys:', error);
        const status = (error as { status?: number }).status;
        return NextResponse.json(
            { error: status === 422 ? 'The workflow cannot be started by hand (no workflow_dispatch trigger, or it is disabled)' : 'GitHub refused to start the run' },
            { status: 502 }
        );
    }
}
