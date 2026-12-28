import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

/** Page state kept in the address, so a reload, a link and the back button all keep it. */
export function useQueryParams() {
    const [params, setParams] = useSearchParams();
    const set = useCallback(
        (changes: Record<string, string | null | undefined>) =>
            setParams(
                (current) => {
                    const next = new URLSearchParams(current);
                    for (const [key, value] of Object.entries(changes)) {
                        if (value) next.set(key, value);
                        else next.delete(key);
                    }
                    return next;
                },
                { replace: true },
            ),
        [setParams],
    );
    return [params, set] as const;
}

/** The open tab, from `?tab=`. */
export function useTab<T extends string>(allowed: readonly T[]) {
    const [params, set] = useQueryParams();
    const asked = params.get('tab') as T;
    const tab = allowed.includes(asked) ? asked : allowed[0];
    return [tab, (next: T) => set({ tab: next === allowed[0] ? null : next })] as const;
}
