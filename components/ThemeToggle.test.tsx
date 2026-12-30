/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ThemeToggle } from './ThemeToggle';
import { THEME_KEY, THEME_SCRIPT } from '@/lib/theme';

function systemPrefers(light: boolean) {
    vi.stubGlobal('matchMedia', () => ({ matches: light, addEventListener: () => {} }));
}
const load = () => new Function(THEME_SCRIPT)();

describe('theme', () => {
    beforeEach(() => {
        localStorage.clear();
        delete document.documentElement.dataset.theme;
    });
    afterEach(() => {
        cleanup();
        vi.unstubAllGlobals();
    });

    it('follows the system on a first visit', () => {
        systemPrefers(true);
        load();
        expect(document.documentElement.dataset.theme).toBe('light');
        systemPrefers(false);
        load();
        expect(document.documentElement.dataset.theme).toBe('dark');
    });

    it('prefers the saved choice over the system', () => {
        localStorage.setItem(THEME_KEY, 'dark');
        systemPrefers(true);
        load();
        expect(document.documentElement.dataset.theme).toBe('dark');
    });

    it('toggles the root attribute and saves the choice', async () => {
        systemPrefers(false);
        load();
        render(<ThemeToggle />);
        fireEvent.click(screen.getByRole('button', { name: 'Switch to light theme' }));
        expect(document.documentElement.dataset.theme).toBe('light');
        expect(localStorage.getItem(THEME_KEY)).toBe('light');
        fireEvent.click(await screen.findByRole('button', { name: 'Switch to dark theme' }));
        expect(document.documentElement.dataset.theme).toBe('dark');
        expect(localStorage.getItem(THEME_KEY)).toBe('dark');
    });
});
