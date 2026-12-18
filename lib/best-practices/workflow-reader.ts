import { Octokit } from '@octokit/rest';

/**
 * Read workflow files from the repository.
 * Returns a record of path -> content (base64 decoded).
 * Unreadable files are left out, so their file-name signal still applies.
 */
export async function readWorkflows(
    owner: string,
    repo: string,
    octokit: Octokit,
    paths: string[],
): Promise<Record<string, string>> {
    const out: Record<string, string> = {};
    await Promise.all(paths.map(async path => {
        try {
            const { data } = await octokit.repos.getContent({ owner, repo, path });
            if (!Array.isArray(data) && 'content' in data && data.content) {
                out[path] = Buffer.from(data.content, 'base64').toString('utf8');
            }
        } catch {
            // unreadable: keep the file-name signal
        }
    }));
    return out;
}