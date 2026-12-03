import { describe, it, expect, vi, beforeEach } from 'vitest';
import { formatTimeAgo, getCommitFreshnessColor, getDocHealthColor, getTypeColor, getHealthGrade } from '@/lib/dashboard-utils';

vi.mock('@/lib/health-grade', () => ({
  healthGrade: vi.fn(),
}));

import { healthGrade } from '@/lib/health-grade';

describe('dashboard-utils', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('formatTimeAgo', () => {
    it('returns Never for null input', () => {
      expect(formatTimeAgo(null)).toBe('Never');
    });

    it('returns < 1h ago when diff is less than 1 hour', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2024-01-15T11:00:00Z'));
      expect(formatTimeAgo('2024-01-15T10:30:00Z')).toBe('< 1h ago');
      vi.useRealTimers();
    });
  });

  describe('getCommitFreshnessColor', () => {
    it('returns text-slate-500 for null input', () => {
      expect(getCommitFreshnessColor(null)).toBe('text-slate-500');
    });

    it('returns text-green-400 for commits within 7 days', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2024-01-15T00:00:00Z'));
      expect(getCommitFreshnessColor('2024-01-10T00:00:00Z')).toBe('text-green-400');
      vi.useRealTimers();
    });
  });

  describe('getDocHealthColor', () => {
    it('returns text-green-400 for score >= 80', () => {
      expect(getDocHealthColor(80)).toBe('text-green-400');
    });

    it('returns text-red-400 for score < 40', () => {
      expect(getDocHealthColor(39)).toBe('text-red-400');
    });
  });

  describe('getTypeColor', () => {
    it('returns fallback color for unknown type', () => {
      expect(getTypeColor('unknown-type')).toBe('bg-slate-500/20 text-slate-400 border-slate-500/30');
    });
  });

  describe('getHealthGrade', () => {
    it('returns grade A+ with text-green-400 when healthGrade returns A+', () => {
      vi.mocked(healthGrade).mockReturnValue('A+');
      expect(getHealthGrade(95)).toEqual({ grade: 'A+', color: 'text-green-400' });
    });
  });
});
