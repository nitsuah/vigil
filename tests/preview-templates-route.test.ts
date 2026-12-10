import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// Cloudflare Workers has no templates/ on disk: every fs read fails there.
vi.mock('fs/promises', () => {
    const readFile = vi.fn().mockRejectedValue(new Error('ENOENT: no filesystem on Workers'));
    return { default: { readFile }, readFile };
});
vi.mock('@/auth', () => ({ auth: vi.fn().mockResolvedValue({ user: { name: 'tester' } }) }));

import { POST } from '@/app/api/preview-templates/route';

// env_template is left out: templates/.env.example does not exist in the repo (see PR).
const FIXABLE = ['docker', 'dependabot', 'ci_cd', 'gitignore', 'pre_commit_hooks', 'testing_framework', 'linting'];

describe('POST /api/preview-templates without a filesystem (#644)', () => {
    it('returns a preview for every fixable practice type', async () => {
        const res = await POST(
            new NextRequest('http://localhost/api/preview-templates', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ docTypes: FIXABLE }),
            })
        );
        expect(res.status).toBe(200);
        const { previews } = (await res.json()) as { previews: { practiceType?: string; content: string }[] };
        for (const type of FIXABLE) {
            const preview = previews.find((p) => p.practiceType === type);
            expect(preview, type).toBeDefined();
            expect(preview?.content.trim().length, type).toBeGreaterThan(0);
        }
    });
});
