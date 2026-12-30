import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { AISummarySection } from './AISummarySection';

afterEach(cleanup);

describe('AISummarySection', () => {
  it('shows when the summary was generated', () => {
    render(<AISummarySection aiSummary="A tool." generatedAt="2026-11-20T10:00:00Z" />);
    expect(screen.getByText('Generated 2026-11-20')).toBeTruthy();
  });

  it('shows no summary when a stored one has no whole sentence', () => {
    render(<AISummarySection aiSummary="A portfolio site built with Next.js and," />);
    expect(screen.getByText('No AI summary generated yet.')).toBeTruthy();
  });

  it('does not display a legacy summary with an unfinished trailing clause', () => {
    render(<AISummarySection aiSummary="A portfolio site. It is built with Next.js," />);
    expect(screen.getByText('No AI summary generated yet.')).toBeTruthy();
    expect(screen.queryByText('A portfolio site.')).toBeNull();
  });

  it('hides an undated summary from visitors and flags it for signed-in users', () => {
    const { unmount } = render(<AISummarySection aiSummary="Overseer is a dashboard." isAuthenticated={false} />);
    expect(screen.queryByText('Overseer is a dashboard.')).toBeNull();
    unmount();
    render(<AISummarySection aiSummary="Overseer is a dashboard." />);
    expect(screen.getByText('Overseer is a dashboard.')).toBeTruthy();
    expect(screen.getByText(/May be out of date/)).toBeTruthy();
  });

  it('flags a summary older than 180 days, not a recent one', () => {
    const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    const { unmount } = render(<AISummarySection aiSummary="A tool." generatedAt={daysAgo(30)} />);
    expect(screen.queryByText(/May be out of date/)).toBeNull();
    unmount();
    render(<AISummarySection aiSummary="A tool." generatedAt={daysAgo(200)} />);
    expect(screen.getByText(/May be out of date/)).toBeTruthy();
  });

  it('regenerates a stale or cut-off summary once, on its own, for a signed-in user', () => {
    const generate = vi.fn();
    const props = { repoName: 'stale-repo', onGenerateSummary: generate };
    const { unmount } = render(<AISummarySection {...props} aiSummary="A tool." />);
    unmount();
    render(<AISummarySection {...props} aiSummary="A tool." />);
    expect(generate.mock.calls).toEqual([[true]]);
    cleanup();
    render(<AISummarySection repoName="cut-repo" onGenerateSummary={generate} aiSummary="A tool with," generatedAt={new Date().toISOString()} />);
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it('does not regenerate for visitors, fresh summaries, or repos with none', () => {
    const generate = vi.fn();
    render(<AISummarySection repoName="visitor-repo" onGenerateSummary={generate} isAuthenticated={false} aiSummary="A tool." />);
    render(<AISummarySection repoName="fresh-repo" onGenerateSummary={generate} aiSummary="A tool." generatedAt={new Date().toISOString()} />);
    render(<AISummarySection repoName="empty-repo" onGenerateSummary={generate} />);
    expect(generate).not.toHaveBeenCalled();
  });
});
