import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { DashboardTableHead } from './DashboardTableHead';

const defaultProps = {
  sortField: 'name' as const,
  sortDirection: 'asc' as const,
  onSort: vi.fn(),
};

describe('DashboardTableHead', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders inside a table with all header cells', () => {
    render(
      <table>
        <DashboardTableHead {...defaultProps} />
        <tbody><tr><td>test</td></tr></tbody>
      </table>
    );
    expect(screen.getByRole('columnheader', { name: 'Description' })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Health' })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Docs' })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Actions' })).toBeTruthy();
    // Repository and Tier are combined in one th due to flex layout
    expect(screen.getByRole('columnheader', { name: 'Repository↑ Tier' })).toBeTruthy();
  });

  it('shows sort indicator for name field when sorted by name', () => {
    render(
      <table>
        <DashboardTableHead {...defaultProps} sortField="name" sortDirection="asc" />
        <tbody><tr><td>test</td></tr></tbody>
      </table>
    );
    const nameHeader = screen.getByRole('columnheader', { name: 'Repository↑ Tier' });
    expect(nameHeader.textContent).toContain('↑');
  });

  it('calls onSort with "name" when Repository header is clicked', () => {
    render(
      <table>
        <DashboardTableHead {...defaultProps} />
        <tbody><tr><td>test</td></tr></tbody>
      </table>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Repository↑' }));
    expect(defaultProps.onSort).toHaveBeenCalledWith('name');
  });

  it('calls onSort with "tier" when Tier header is clicked', () => {
    render(
      <table>
        <DashboardTableHead {...defaultProps} />
        <tbody><tr><td>test</td></tr></tbody>
      </table>
    );
    fireEvent.click(screen.getByRole('button', { name: 'Tier' }));
    expect(defaultProps.onSort).toHaveBeenCalledWith('tier');
  });

  it('calls onSort with "health" when Health header is clicked', () => {
    render(
      <table>
        <DashboardTableHead {...defaultProps} />
        <tbody><tr><td>test</td></tr></tbody>
      </table>
    );
    // Get the first Health button
    const healthButtons = screen.getAllByRole('button', { name: 'Health' });
    fireEvent.click(healthButtons[0]);
    expect(defaultProps.onSort).toHaveBeenCalledWith('health');
  });

  it('sets aria-sort on name header when sortField is name', () => {
    render(
      <table>
        <DashboardTableHead {...defaultProps} sortField="name" sortDirection="asc" />
        <tbody><tr><td>test</td></tr></tbody>
      </table>
    );
    const nameTh = screen.getByRole('columnheader', { name: 'Repository↑ Tier' }).closest('th');
    expect(nameTh?.getAttribute('aria-sort')).toBe('ascending');
  });
});
