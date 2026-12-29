import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { ensureSchema, getNeonClient } from '@/lib/db';
import { createOctokitClient } from '@/lib/githubClient';
import logger from '@/lib/log';
import { checkPushAccess } from '@/lib/repo-access';
import { deleteStaleBranches, listStaleBranches } from '@/lib/stale-branches';
import { MAX_BRANCH_DELETIONS } from '@/types/repo';

type Props = { params: Promise<{ name: string }> };

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * Short names repeat across owners, so the caller names the exact repo. Reading
 * or deleting branches needs push access confirmed by GitHub now; a stored
 * repo_access grant is not enough (read access can earn one).
 */
async function authorize(name: string, fullName: unknown) {
    const session = await auth();
    if (!session?.user || !session.accessToken) return { response: fail('Unauthorized', 401) };
    if (typeof fullName !== 'string' || fullName.split('/').length !== 2 || fullName.split('/')[1] !== name) {
        return { response: fail('fullName must be owner/name for this repository', 400) };
    }
    const db = getNeonClient();
    await ensureSchema(db);
    const rows = await db`SELECT id FROM repos WHERE full_name = ${fullName}`;
    if (rows.length === 0 || (await checkPushAccess(fullName, session.accessToken)) !== 'push') {
        return { response: fail('Repo not found', 404) };
    }
    const [owner, repo] = fullName.split('/');
    return { db, id: rows[0].id as string, owner, repo, octokit: createOctokitClient(session.accessToken) };
}

export async function GET(request: NextRequest, props: Props) {
    const { name } = await props.params;
    try {
        const ctx = await authorize(name, request.nextUrl.searchParams.get('fullName'));
        if (ctx.response) return ctx.response;
        return NextResponse.json({ branches: await listStaleBranches(ctx.octokit, ctx.owner, ctx.repo) });
    } catch (error: unknown) {
        logger.warn('Error listing stale branches:', error);
        return fail('Failed to list stale branches', 500);
    }
}

export async function DELETE(request: NextRequest, props: Props) {
    const { name } = await props.params;
    try {
        const body = (await request.json().catch(() => null)) as { fullName?: unknown; branches?: unknown } | null;
        const ctx = await authorize(name, body?.fullName);
        if (ctx.response) return ctx.response;

        const branches = body?.branches;
        if (!Array.isArray(branches) || branches.length === 0 || !branches.every((b) => typeof b === 'string' && b)) {
            return fail('branches must be a non-empty list of branch names', 400);
        }
        const names = [...new Set(branches as string[])];
        if (names.length > MAX_BRANCH_DELETIONS) {
            return fail(`At most ${MAX_BRANCH_DELETIONS} branches per request`, 400);
        }

        const results = await deleteStaleBranches(ctx.octokit, ctx.owner, ctx.repo, names);
        const deleted = results.filter((r) => r.deleted).length;
        if (deleted > 0) {
            // The branches are already gone, so a failed count update must not
            // turn the response into an error; the next sync corrects it.
            try {
                await ctx.db`
                    UPDATE repos SET
                        zombie_branch_count = GREATEST(COALESCE(zombie_branch_count, 0) - ${deleted}, 0),
                        branches_count = GREATEST(COALESCE(branches_count, 0) - ${deleted}, 0)
                    WHERE id = ${ctx.id}
                `;
            } catch (error: unknown) {
                logger.warn('Branches deleted but counts not updated:', error);
            }
        }
        return NextResponse.json({ results, deleted });
    } catch (error: unknown) {
        logger.warn('Error deleting branches:', error);
        return fail('Failed to delete branches', 500);
    }
}
