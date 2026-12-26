import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { PrBadges } from './PrBadges';
import type { Repo } from '@/types/repo';

const repo = {
  id: '1',
  name: 'my-repo',
  url: 'https://github.com/acme/my-repo',
} as Repo;

afterEach(cleanup);

describe('PrBadges', () => {
  it('renders nothing without open or stale PRs', () => {
    const { container } = render(<PrBadges repo={repo} />);
    expect(container.innerHTML).toBe('');
  });

  it('shows ready and blocked counts for open PRs', () => {
    render(<PrBadges repo={{ ...repo, open_prs: 3, prs_ready_count: 2, prs_blocked_count: 1 }} />);
    const link = screen.getByTitle('3 open PRs (2 ready to merge, 1 blocked)');
    expect(link.getAttribute('href')).toBe('https://github.com/acme/my-repo/pulls');
    expect(link.textContent).toBe('1');
  });

  it('links the stale-review badge to the first stale PR', () => {
    render(<PrBadges repo={{ ...repo, stale_review_count: 2, stale_review_pr_numbers: [7, 9] }} />);
    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toBe('https://github.com/acme/my-repo/pull/7');
    expect(link.getAttribute('title')).toContain('#7, #9');
  });

  it('falls back to the PR list when no stale PR numbers were synced', () => {
    render(<PrBadges repo={{ ...repo, stale_review_count: 1 }} />);
    expect(screen.getByRole('link').getAttribute('href')).toBe('https://github.com/acme/my-repo/pulls');
  });

  it('hides both badges for hidden repos', () => {
    const { container } = render(<PrBadges repo={{ ...repo, is_hidden: true, open_prs: 3, stale_review_count: 1 }} />);
    expect(container.innerHTML).toBe('');
  });
});
