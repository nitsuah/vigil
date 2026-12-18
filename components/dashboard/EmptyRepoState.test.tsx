import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { EmptyRepoState } from './EmptyRepoState';

describe('EmptyRepoState', () => {
  const onSync = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders "No repositories match the current filters" when hasRepos is true', () => {
    render(<EmptyRepoState hasRepos={true} isSignedIn={true} syncRunning={false} onSync={onSync} />);
    expect(screen.getByText('No repositories found')).toBeTruthy();
    expect(screen.getByText('No repositories match the current filters.')).toBeTruthy();
  });

  it('renders "Sync to fetch your GitHub repositories" when hasRepos is false and isSignedIn is true', () => {
    render(<EmptyRepoState hasRepos={false} isSignedIn={true} syncRunning={false} onSync={onSync} />);
    expect(screen.getByText('No repositories found')).toBeTruthy();
    expect(screen.getByText('Sync to fetch your GitHub repositories.')).toBeTruthy();
  });

  it('renders "Sign in with GitHub to track your own repositories" when isSignedIn is false', () => {
    render(<EmptyRepoState hasRepos={false} isSignedIn={false} syncRunning={false} onSync={onSync} />);
    expect(screen.getByText('No repositories found')).toBeTruthy();
    expect(screen.getByText('Sign in with GitHub to track your own repositories.')).toBeTruthy();
  });

  it('calls onSync when Sync button is clicked', () => {
    render(<EmptyRepoState hasRepos={false} isSignedIn={true} syncRunning={false} onSync={onSync} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sync repositories' }));
    expect(onSync).toHaveBeenCalledTimes(1);
  });

  it('disables Sync button and shows "Syncing..." when syncRunning is true', () => {
    render(<EmptyRepoState hasRepos={false} isSignedIn={true} syncRunning={true} onSync={onSync} />);
    const button = screen.getByRole('button', { name: 'Syncing...' });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(button.textContent).toContain('Syncing...');
  });

  it('renders Sign in link when not signed in', () => {
    render(<EmptyRepoState hasRepos={false} isSignedIn={false} syncRunning={false} onSync={onSync} />);
    const link = screen.getByRole('link', { name: 'Sign in with GitHub' });
    expect(link.getAttribute('href')).toBe('/login');
  });
});