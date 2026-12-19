import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { DocStatusDisplay } from './DocStatusDisplay';
import type { Repo, RepoDetails } from '@/types/repo';

vi.mock('@/components/dashboard/repo-row/DocStatusList', () => ({
  DocStatusList: () => <span data-testid="doc-status-list" />,
}));

vi.mock('@/lib/doc-health', () => ({
  calculateDocHealth: vi.fn(() => ({ score: 80 })),
}));

vi.mock('@/lib/repo-type', () => ({
  detectRepoType: vi.fn(() => ({ type: 'tool' as const })),
  RepoType: {},
}));

vi.mock('@/lib/dashboard-utils', () => ({
  formatTimeAgo: vi.fn(() => '2h ago'),
}));

vi.mock('@/lib/language-colors', () => ({
  getLanguageColor: vi.fn(() => 'text-blue-400'),
  getLanguageIcon: vi.fn(() => 'TS'),
}));

const baseRepo: Repo = {
  id: '1',
  name: 'my-repo',
  full_name: 'acme/my-repo',
  description: 'A test repo',
  language: 'TypeScript',
  stars: 5,
  forks: 0,
  branches_count: 1,
  url: 'https://github.com/acme/my-repo',
  homepage: null,
  topics: [],
  last_synced: new Date().toISOString(),
  health_score: 75,
  health_profile: 'production',
  repo_type: 'tool',
  security_last_checked: new Date().toISOString(),
  is_hidden: false,
};

const baseDetails: RepoDetails = {
  tasks: [],
  roadmapItems: [],
  docStatuses: [
    { doc_type: 'readme', exists: true, health_state: 'healthy' },
    { doc_type: 'roadmap', exists: false, health_state: 'missing' },
    { doc_type: 'tasks', exists: false, health_state: 'missing' },
    { doc_type: 'metrics', exists: false, health_state: 'missing' },
    { doc_type: 'features', exists: false, health_state: 'missing' },
  ],
  metrics: [],
  features: [],
  bestPractices: [],
  communityStandards: [],
};

function baseProps(
  overrides: Partial<Parameters<typeof DocStatusDisplay>[0]> = {}
): Parameters<typeof DocStatusDisplay>[0] {
  return {
    repo: baseRepo,
    details: baseDetails,
    isLoadingDetails: false,
    docHealth: { score: 80 },
    repoName: 'my-repo',
    lastSynced: new Date().toISOString(),
    fixingDoc: false,
    syncingRepo: null,
    isAuthenticated: true,
    expanded: false,
    onToggleExpanded: vi.fn(),
    onFixAllDocs: vi.fn(),
    onSyncSingleRepo: vi.fn(),
    ...overrides,
  };
}

afterEach(cleanup);

describe('DocStatusDisplay', () => {
  it('renders the DocStatusList when details are available and expanded', () => {
    render(<DocStatusDisplay {...baseProps({ expanded: true })} />);
    expect(screen.getByTestId('doc-status-list')).toBeTruthy();
  });

  it('shows loading placeholders when isLoadingDetails is true', () => {
    render(<DocStatusDisplay {...baseProps({ details: undefined, isLoadingDetails: true })} />);
    // The component renders 5 placeholder divs with aria-label "Loading doc status"
    expect(screen.getByLabelText('Loading doc status')).toBeTruthy();
  });

  it('shows last synced time when not authenticated and no details', () => {
    render(<DocStatusDisplay {...baseProps({ details: undefined, isAuthenticated: false })} />);
    expect(screen.getByText('2h ago')).toBeTruthy();
  });

  it('shows sync button when not authenticated, no details, and isAuthenticated=true', () => {
    render(<DocStatusDisplay {...baseProps({ details: undefined, isAuthenticated: true })} />);
    // Button has title "Click to sync and load docs" - query by title
    expect(screen.getByTitle('Click to sync and load docs')).toBeTruthy();
  });

  it('shows collapsed doc health icon when not expanded and has details', () => {
    render(<DocStatusDisplay {...baseProps({ expanded: false })} />);
    const button = screen.getByRole('button', { name: /docs healthy. click to expand doc status/i });
    expect(button).toBeTruthy();
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });
});