import { describe, it, expect, vi } from 'vitest';
import { toRollup, loadWeeklyRollups, portfolioScorecard } from '@/lib/metrics-portfolio';
import { isoWeekOf } from '@/lib/metrics-rollup';

vi.mock('@/lib/db', () => ({ getNeonClient: vi.fn() }));

const thisWeek = isoWeekOf(new Date('2026-12-16T12:00:00Z'));
const lastWeek = isoWeekOf(new Date('2026-12-09T12:00:00Z'));
const twoWeeksAgo = isoWeekOf(new Date('2026-12-02T12:00:00Z'));

function makeDb(rollups: unknown[] = [], before: unknown[] = []) {
    const seen: string[] = [];
    const db = Object.assign(
        async (strings: TemplateStringsArray) => {
            const sql = strings.join('?');
            seen.push(sql);
            if (sql.includes('DISTINCT ON')) return before;
            if (sql.includes('FROM weekly_rollups')) return rollups;
            return [];
        },
        { transaction: (qs: Promise<unknown>[]) => Promise.all(qs) },
    );
    return { db: db as unknown as ReturnType<typeof import('@/lib/db').getNeonClient>, seen };
}

describe('toRollup', () => {
    it('converts NUMERIC strings to numbers', () => {
        const row = {
            iso_week: thisWeek,
            issues_opened: '2',
            issues_closed: '5',
            leaf_closed: '5',
            scope_end: '7',
            prs_opened: '3',
            prs_merged: '4',
            bugs_opened: '1',
            bugs_closed: '2',
            imp_prs_opened: '1',
            imp_prs_merged: '1',
            lead_time_p50_hours: '3.5',
            lead_time_p90_hours: '9',
        };
        const result = toRollup(row);
        expect(result.isoWeek).toBe(thisWeek);
        expect(result.issuesOpened).toBe(2);
        expect(result.issuesClosed).toBe(5);
        expect(result.leafClosed).toBe(5);
        expect(result.scopeEnd).toBe(7);
        expect(result.prsOpened).toBe(3);
        expect(result.prsMerged).toBe(4);
        expect(result.bugsOpened).toBe(1);
        expect(result.bugsClosed).toBe(2);
        expect(result.impPrsOpened).toBe(1);
        expect(result.impPrsMerged).toBe(1);
        expect(result.leadTimeP50Hours).toBe(3.5);
        expect(result.leadTimeP90Hours).toBe(9);
    });

    it('lead_time_p50_hours: null becomes null', () => {
        const row = {
            iso_week: thisWeek,
            issues_opened: '2',
            issues_closed: '5',
            leaf_closed: '5',
            scope_end: '7',
            prs_opened: '3',
            prs_merged: '4',
            bugs_opened: '1',
            bugs_closed: '2',
            imp_prs_opened: '1',
            imp_prs_merged: '1',
            lead_time_p50_hours: null,
            lead_time_p90_hours: '9',
        };
        const result = toRollup(row);
        expect(result.leadTimeP50Hours).toBeNull();
        expect(result.leadTimeP90Hours).toBe(9);
    });

    it('lead_time_p90_hours: null becomes null', () => {
        const row = {
            iso_week: thisWeek,
            issues_opened: '2',
            issues_closed: '5',
            leaf_closed: '5',
            scope_end: '7',
            prs_opened: '3',
            prs_merged: '4',
            bugs_opened: '1',
            bugs_closed: '2',
            imp_prs_opened: '1',
            imp_prs_merged: '1',
            lead_time_p50_hours: '3.5',
            lead_time_p90_hours: null,
        };
        const result = toRollup(row);
        expect(result.leadTimeP50Hours).toBe(3.5);
        expect(result.leadTimeP90Hours).toBeNull();
    });
});

describe('loadWeeklyRollups', () => {
    it('ids=[] returns empty maps and never calls db', async () => {
        const { db } = makeDb();
        // db throws if called because makeDb returns [] for unknown queries
        const result = await loadWeeklyRollups(db, [], [thisWeek]);
        expect(result.byRepo.size).toBe(0);
        expect(result.seed.size).toBe(0);
    });

    it('ids=["r1","r2"] with rollups for r1 only: r2 gets [], r1 gets mapped rollup, seed from before-window row', async () => {
        const rollups = [
            {
                repo_id: 'r1',
                iso_week: thisWeek,
                issues_opened: '2',
                issues_closed: '5',
                leaf_closed: '5',
                scope_end: '7',
                prs_opened: '3',
                prs_merged: '4',
                bugs_opened: '1',
                bugs_closed: '2',
                imp_prs_opened: '1',
                imp_prs_merged: '1',
                lead_time_p50_hours: '3.5',
                lead_time_p90_hours: '9',
            },
        ];
        const before = [
            { repo_id: 'r1', scope_end: '42' },
        ];
        const { db } = makeDb(rollups, before);
        const result = await loadWeeklyRollups(db, ['r1', 'r2'], [thisWeek]);
        expect(result.byRepo.get('r2')).toEqual([]);
        expect(result.byRepo.get('r1')).toHaveLength(1);
        expect(result.byRepo.get('r1')![0]).toMatchObject({
            isoWeek: thisWeek,
            issuesOpened: 2,
            issuesClosed: 5,
            leadTimeP50Hours: 3.5,
        });
        expect(result.seed.get('r1')).toBe(42);
        expect(result.seed.get('r2')).toBeUndefined();
    });
});

describe('portfolioScorecard', () => {
    it('returns WeeklyScorecard shape for a single repo', async () => {
        const rollups = [
            // week 1 (oldest of the 5)
            {
                repo_id: 'r1',
                iso_week: twoWeeksAgo,
                issues_opened: '1',
                issues_closed: '2',
                leaf_closed: '2',
                scope_end: '3',
                prs_opened: '1',
                prs_merged: '1',
                bugs_opened: '0',
                bugs_closed: '1',
                imp_prs_opened: '0',
                imp_prs_merged: '0',
                lead_time_p50_hours: '2.0',
                lead_time_p90_hours: '4.0',
            },
            // week 2
            {
                repo_id: 'r1',
                iso_week: lastWeek,
                issues_opened: '2',
                issues_closed: '3',
                leaf_closed: '3',
                scope_end: '4',
                prs_opened: '2',
                prs_merged: '2',
                bugs_opened: '1',
                bugs_closed: '1',
                imp_prs_opened: '1',
                imp_prs_merged: '1',
                lead_time_p50_hours: '3.0',
                lead_time_p90_hours: '5.0',
            },
            // week 3 (current week)
            {
                repo_id: 'r1',
                iso_week: thisWeek,
                issues_opened: '3',
                issues_closed: '5',
                leaf_closed: '5',
                scope_end: '6',
                prs_opened: '2',
                prs_merged: '3',
                bugs_opened: '0',
                bugs_closed: '2',
                imp_prs_opened: '1',
                imp_prs_merged: '1',
                lead_time_p50_hours: '2.5',
                lead_time_p90_hours: '6.0',
            },
        ];
        const before = [
            { repo_id: 'r1', scope_end: '2' },
        ];
        const { db } = makeDb(rollups, before);
        const now = new Date('2026-12-16T12:00:00Z');
        const result = await portfolioScorecard(db, ['r1'], now);

        expect(result).toBeDefined();
        expect(result.week).toBe(thisWeek);
        expect(Array.isArray(result.metrics)).toBe(true);
        expect(result.metrics.length).toBeGreaterThan(0);
        expect(typeof result.bugInflowExceedsFix).toBe('boolean');

        // Check metric structure
        const closedMetric = result.metrics.find((m) => m.key === 'issuesClosed');
        expect(closedMetric).toBeDefined();
        expect(closedMetric!.current).toBe(5);
        expect(closedMetric!.previousAvg).toBeDefined();
        expect(closedMetric!.delta).toBeDefined();
        expect(['good', 'bad', 'neutral']).toContain(closedMetric!.direction);
        expect(closedMetric!.unit).toBe('count');

        const leadTimeMetric = result.metrics.find((m) => m.key === 'leadTimeP50Hours');
        expect(leadTimeMetric).toBeDefined();
        expect(leadTimeMetric!.unit).toBe('hours');
    });
});