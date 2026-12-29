import { describe, it, expect } from 'vitest';
import { addDeployBadge, deployWorkflow, docSkipReason } from '@/lib/generator-rules';

describe('docSkipReason', () => {
    it('never allows the placeholder FEATURES and METRICS templates', () => {
        expect(docSkipReason('features')).toBeTruthy();
        expect(docSkipReason('metrics', { includeLicense: true })).toBeTruthy();
        expect(docSkipReason('roadmap')).toBeNull();
    });

    it('allows a license only when asked for', () => {
        expect(docSkipReason('license')).toBeTruthy();
        expect(docSkipReason('license', { includeLicense: true })).toBeNull();
    });
});

describe('deploy badge', () => {
    it('points only at a workflow that exists', () => {
        expect(deployWorkflow(['ci.yml', 'cd.yaml'])).toBe('cd.yaml');
        expect(deployWorkflow(['ci.yml', 'pages-publish.yml'])).toBe('pages-publish.yml');
        expect(deployWorkflow(['ci.yml', 'deploy.md'])).toBeNull();
        expect(deployWorkflow([])).toBeNull();
    });

    it('goes under the title and is not added twice', () => {
        const once = addDeployBadge('# App\n\nText', 'o', 'app', 'deploy.yml')!;
        expect(once.split('\n')[4]).toBe(
            '[![Deploy Status](https://github.com/o/app/actions/workflows/deploy.yml/badge.svg)](https://github.com/o/app/actions/workflows/deploy.yml)'
        );
        expect(addDeployBadge(once, 'o', 'app', 'deploy.yml')).toBeNull();
    });
});
