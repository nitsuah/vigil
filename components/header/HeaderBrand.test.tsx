import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { HeaderBrand } from './HeaderBrand';

afterEach(cleanup);

describe('HeaderBrand', () => {
  it('links home for signed-out visitors and has no sync button', () => {
    render(<HeaderBrand signedIn={false} />);
    expect(screen.getByLabelText('Vigil home')).toBeTruthy();
    expect(screen.queryByTitle('Sync all repositories')).toBeNull();
  });

  it('calls onSync from the logo button when signed in', () => {
    const onSync = vi.fn();
    render(<HeaderBrand signedIn onSync={onSync} />);
    fireEvent.click(screen.getByTitle('Sync all repositories'));
    expect(onSync).toHaveBeenCalledTimes(1);
  });

  it('disables the sync button while syncing', () => {
    render(<HeaderBrand signedIn syncing onSync={() => {}} />);
    expect((screen.getByTitle('Sync all repositories') as HTMLButtonElement).disabled).toBe(true);
  });
});
