/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ThemeToggle } from './ThemeToggle';
import { setTheme, THEME_KEY, THEME_SCRIPT } from '@/lib/theme';

function systemPrefers(light: boolean) {
    vi.stubGlobal('matchMedia', () => ({ matches: light, addEventListener: () => {} }));
}
const load = () => new Function(THEME_SCRIPT)();

describe('theme', () => {
    beforeEach(() => {
        localStorage.clear();
        delete document.documentElement.dataset.theme;
        delete document.documentElement.dataset.themeChoice;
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

    it('keeps the choice through a system change when storage refuses it', () => {
        const listeners: Array<() => void> = [];
        const system = { matches: false, addEventListener: (_: string, fn: () => void) => listeners.push(fn) };
        vi.stubGlobal('matchMedia', () => system);
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('blocked');
        });
        load();
        setTheme('light');
        listeners.forEach((fn) => fn());
        expect(document.documentElement.dataset.theme).toBe('light');
        vi.restoreAllMocks();
    });
});
