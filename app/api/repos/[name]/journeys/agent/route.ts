import { NextRequest, NextResponse, after } from 'next/server';
import { auth } from '@/auth';
import { runtimeConfigured, drainQueue, enqueueTask, QueueFullError } from '@/lib/agent-queue';
import { ensureSchema, getNeonClient } from '@/lib/db';
import {
    isFeatureId,
    JOURNEYS_MODES,
    journeysPrompt,
    journeysTaskType,
    type JourneysMode,
} from '@/lib/journeys-agent';
import logger from '@/lib/log';
import { checkPushAccess } from '@/lib/repo-access';

interface Body {
    fullName?: unknown;
    mode?: unknown;
    issue?: unknown;
    feature?: unknown;
}

/** Queue an agent run of a /journeys mode against one repository. */
export async function POST(
    req: NextRequest,
    props: { params: Promise<{ name: string }> }
) {
    try {
        const session = await auth();
        if (!session?.user || !session.accessToken || !session.userId) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        const { name } = await props.params;
        // Short names repeat across owners, so the caller names the exact repo.
        const body = ((await req.json().catch(() => null)) ?? {}) as Body;
        const { fullName, mode } = body;
        if (typeof fullName !== 'string' || fullName.split('/').length !== 2 || fullName.split('/')[1] !== name) {
            return NextResponse.json({ error: 'fullName must be owner/name for this repository' }, { status: 400 });
        }
        if (!JOURNEYS_MODES.includes(mode as JourneysMode)) {
            return NextResponse.json({ error: `mode must be one of: ${JOURNEYS_MODES.join(', ')}` }, { status: 400 });
        }
        const issue = mode === 'fix' ? body.issue : undefined;
        if (mode === 'fix' && !(Number.isSafeInteger(issue) && (issue as number) > 0)) {
            return NextResponse.json({ error: 'fix needs the issue number' }, { status: 400 });
        }
        const feature = mode === 'adopt' && body.feature ? body.feature : undefined;
        if (feature !== undefined && !(typeof feature === 'string' && isFeatureId(feature))) {
            return NextResponse.json({ error: 'feature must be a feature id (letters, digits, hyphens)' }, { status: 400 });
        }
        const db = getNeonClient();
        await ensureSchema(db);
        const rows = await db`SELECT id FROM repos WHERE full_name = ${fullName}`;
        if (rows.length === 0) {
            return NextResponse.json({ error: 'Repo not found' }, { status: 404 });
        }
        if ((await checkPushAccess(fullName, session.accessToken)) !== 'push') {
            return NextResponse.json({ error: 'You need write access to queue a journeys run' }, { status: 403 });
        }

        const userId = session.userId;
        const options = { issue: issue as number | undefined, feature: feature as string | undefined };
        const task = await enqueueTask({
            type: journeysTaskType(mode as JourneysMode),
            priority: 'normal',
            payload: {
                repo: fullName,
                mode,
                ...options,
                prompt: journeysPrompt(fullName, mode as JourneysMode, options),
            },
            userId,
            email: session.user.email,
        });
        after(async () => {
            try {
                await drainQueue(userId);
            } catch (error) {
                logger.warn('[journeys] Failed to send the agent run:', error);
            }
        });
        return NextResponse.json({ success: true, task, runtimeConfigured: runtimeConfigured() }, { status: 202 });
    } catch (error) {
        if (error instanceof QueueFullError) return NextResponse.json({ error: error.message }, { status: 429 });
        logger.warn('[journeys] Failed to queue an agent run:', error);
        return NextResponse.json({ error: 'Could not queue the run' }, { status: 503 });
    }
}
