'use client';

import { useSyncExternalStore } from 'react';
import { Moon, Sun } from 'lucide-react';
import { currentTheme, setTheme, type Theme } from '@/lib/theme';

// The <html data-theme> attribute is the source of truth (see THEME_SCRIPT).
function subscribe(onChange: () => void) {
    const observer = new MutationObserver(onChange);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
}

const serverTheme = (): Theme => 'dark';

export function ThemeToggle({ className = '' }: { className?: string }) {
    const theme = useSyncExternalStore(subscribe, currentTheme, serverTheme);
    const next: Theme = theme === 'light' ? 'dark' : 'light';
    const label = `Switch to ${next} theme`;
    const Icon = next === 'light' ? Sun : Moon;

    return (
        <button
            type="button"
            onClick={() => setTheme(next)}
            aria-label={label}
            title={label}
            className={`inline-flex shrink-0 items-center justify-center rounded-lg p-2 text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 transition-colors ${className}`}
        >
            <Icon className="h-4 w-4" aria-hidden />
        </button>
    );
}
