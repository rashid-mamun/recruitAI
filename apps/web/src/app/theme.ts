import { useSyncExternalStore } from 'react';

export type ThemeChoice = 'system' | 'light' | 'dark';

const KEY = 'recruitai-theme';
const EVENT = 'recruitai-theme';
const system = window.matchMedia('(prefers-color-scheme: dark)');

function choice(): ThemeChoice {
    const saved = localStorage.getItem(KEY);
    return saved === 'light' || saved === 'dark' ? saved : 'system';
}

// index.html runs the same rule before the first paint, so the page never flashes.
function apply() {
    const picked = choice();
    const dark = picked === 'dark' || (picked === 'system' && system.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    window.dispatchEvent(new Event(EVENT));
}

export function setTheme(next: ThemeChoice) {
    if (next === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, next);
    apply();
}

export function startTheme() {
    apply();
    system.addEventListener('change', apply);
}

export function useTheme(): ThemeChoice {
    return useSyncExternalStore((listener) => {
        window.addEventListener(EVENT, listener);
        return () => window.removeEventListener(EVENT, listener);
    }, choice);
}
