import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import logger from '@/lib/log';
import { createOctokitClient } from '@/lib/githubClient';
import { resolveReadableRepo } from '@/lib/repo-access-guard';
import { checkPushAccess } from '@/lib/repo-access';

/** "Run journeys now": workflow_dispatch of the repo's journeys workflow. */
export async function POST(
    _req: NextRequest,
    props: { params: Promise<{ name: string }> }
) {
    try {
        const session = await auth();
        if (!session?.user || !session.accessToken) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        const { name } = await props.params;
        const resolved = await resolveReadableRepo(name, session);
        if (resolved.response) return resolved.response;
        if ((await checkPushAccess(resolved.fullName, session.accessToken)) !== 'push') {
            return NextResponse.json({ error: 'You need write access to run journeys' }, { status: 403 });
        }

        const [owner, repo] = resolved.fullName.split('/');
        const octokit = createOctokitClient(session.accessToken);
        const { data } = await octokit.actions.listRepoWorkflows({ owner, repo, per_page: 100 });
        const workflow = data.workflows.find((w) => /^\.github\/workflows\/[^/]*journeys[^/]*\.ya?ml$/i.test(w.path));
        if (!workflow) {
            return NextResponse.json({ error: 'No journeys workflow found' }, { status: 404 });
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
