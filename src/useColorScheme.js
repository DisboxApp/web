import { useCallback, useEffect, useState } from 'react';
import { getStoredTheme, setStoredTheme, THEME_KEY } from './lib/storage.js';

const DARK_QUERY = '(prefers-color-scheme: dark)';

/**
 * Two-state theme toggle: the theme follows the system setting until the user switches it.
 * Switching back to the system's scheme removes the stored value, so the app follows the
 * system again; a stored value is never removed because the system setting changed.
 */
export function useColorScheme() {
    const [stored, setStored] = useState(getStoredTheme);
    const [systemDark, setSystemDark] = useState(() => globalThis.matchMedia?.(DARK_QUERY).matches ?? true);

    useEffect(() => {
        const query = globalThis.matchMedia?.(DARK_QUERY);
        const onSystemChange = (event) => setSystemDark(event.matches);
        // The choice may change in another tab.
        const onStorage = (event) => {
            if (event.key === THEME_KEY || event.key === null) {
                setStored(getStoredTheme());
            }
        };
        query?.addEventListener('change', onSystemChange);
        window.addEventListener('storage', onStorage);
        return () => {
            query?.removeEventListener('change', onSystemChange);
            window.removeEventListener('storage', onStorage);
        };
    }, []);

    const system = systemDark ? 'dark' : 'light';
    const scheme = stored ?? system;

    const toggle = useCallback(() => {
        const target = scheme === 'dark' ? 'light' : 'dark';
        const next = target === system ? null : target;
        setStoredTheme(next);
        setStored(next);
    }, [scheme, system]);

    return { scheme, toggle };
}
