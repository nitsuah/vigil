import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { ensureSchema, getNeonClient } from '@/lib/db';
import logger from '@/lib/log';
import { checkPushAccess, isOwnNamespace } from '@/lib/repo-access';

const notFound = () => NextResponse.json({ error: 'Repo not found' }, { status: 404 });

/**
 * Permanently removes a hidden repo and, through ON DELETE CASCADE, everything
 * stored for it. Nothing on GitHub changes, so a later sync can add the repo
 * back as new.
 *
 * Short names repeat across owners, so `?fullName=` picks the exact row. A
 * stored repo_access grant is not enough here (read access can earn one):
 * GitHub must confirm push access now.
 */
export async function POST(
    request: NextRequest,
    props: { params: Promise<{ name: string }> }
) {
    const params = await props.params;
    try {
        const session = await auth();
        if (!session?.user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const fullName = request.nextUrl.searchParams.get('fullName') ?? '';
        if (fullName.split('/').length !== 2 || fullName.split('/')[1] !== params.name) {
            return NextResponse.json({ error: 'fullName must be owner/name for this repository' }, { status: 400 });
        }

        const db = getNeonClient();
        await ensureSchema(db);
        const rows = await db`SELECT id FROM repos WHERE full_name = ${fullName}`;
        if (rows.length === 0) return notFound();

        const access = await checkPushAccess(fullName, session.accessToken);
        // A repo deleted or renamed on GitHub can't be verified any more; its
        // owner may still clear it out.
        const allowed = access === 'push' || (access === 'missing' && (await isOwnNamespace(fullName, session.accessToken)));
        if (!allowed) return notFound();

        // Only hidden repos can be deleted, so a visible one takes two deliberate steps.
        const deleted = await db`DELETE FROM repos WHERE id = ${rows[0].id} AND is_hidden = TRUE RETURNING id`;
        if (deleted.length === 0) {
            return NextResponse.json({ error: 'Hide the repository before deleting it' }, { status: 409 });
        }
        return NextResponse.json({ success: true });
    } catch (error: unknown) {
        logger.warn('Error deleting repo:', error);
        return NextResponse.json({ error: 'Failed to delete repository' }, { status: 500 });
    }
}
