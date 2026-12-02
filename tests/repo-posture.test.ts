import { describe, expect, it } from 'vitest';
import { POSTURE_REPO_COLUMNS, toPublicRepoRow, publicPractices, publicStandards } from '@/lib/repo-posture';

describe('toPublicRepoRow', () => {
    it('returns only id, name, stars without mutating input', () => {
        const input = {
            id: 1,
            name: 'test',
            stars: 42,
            has_security_policy: true,
            has_security_advisories: false,
            private_vuln_reporting_enabled: true,
            dependabot_alerts_enabled: false,
            dependabot_alert_count: 0,
            code_scanning_enabled: true,
            code_scanning_alert_count: 0,
            secret_scanning_enabled: false,
            secret_scanning_alert_count: 0,
            security_last_checked: '2023-01-01',
            vuln_alert_count: 0,
            vuln_critical_count: 0,
            vuln_high_count: 0,
            vuln_last_checked: '2023-01-01',
        };
        const result = toPublicRepoRow(input);
        expect(result).toEqual({ id: 1, name: 'test', stars: 42 });
        expect(result.has_security_policy).toBeUndefined();
    });
});

describe('publicPractices', () => {
    it('filters to first three practice types in order', () => {
        const rows = [
            { practice_type: 'testing_framework' },
            { practice_type: 'ci_cd' },
            { practice_type: 'journeys' },
            { practice_type: 'dependency_scanning' },
            { practice_type: 'brand_new_type' },
            {},
        ];
        const result = publicPractices(rows);
        expect(result.map((r) => r.practice_type)).toEqual(['testing_framework', 'ci_cd', 'journeys']);
    });

    it('returns empty array for empty input', () => {
        expect(publicPractices([])).toEqual([]);
    });
});

describe('publicStandards', () => {
    it('filters to license and codeowners in order', () => {
        const rows = [
            { standard_type: 'license' },
            { standard_type: 'codeowners' },
            { standard_type: 'security_policy' },
            { standard_type: 'brand_new_type' },
            {},
        ];
        const result = publicStandards(rows);
        expect(result.map((r) => r.standard_type)).toEqual(['license', 'codeowners']);
    });

    it('returns empty array for empty input', () => {
        expect(publicStandards([])).toEqual([]);
    });
});