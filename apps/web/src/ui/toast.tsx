import { useSyncExternalStore } from 'react';
import { X } from 'lucide-react';

interface Toast {
    id: number;
    kind: 'success' | 'error' | 'busy';
    message: string;
    action?: { label: string; run: () => void };
}

let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function publish(next: Toast[]) {
    toasts = next;
    listeners.forEach((listener) => listener());
}

function dismiss(id: number) {
    publish(toasts.filter((item) => item.id !== id));
}

function show(kind: Toast['kind'], message: string, action?: Toast['action']) {
    const id = nextId++;
    // The same message twice says nothing new.
    const rest = toasts.filter((item) => item.message !== message);
    publish([...rest, { id, kind, message, action }].slice(-3));
    if (kind !== 'busy') setTimeout(() => dismiss(id), action ? 10_000 : 6_000);
    return () => dismiss(id);
}

/** Short messages at the bottom of the screen. `busy` stays until the returned function is called. */
export const toast = {
    success: (message: string, action?: Toast['action']) => show('success', message, action),
    error: (message: string, action?: Toast['action']) => show('error', message, action),
    busy: (message: string) => show('busy', message),
};

export function Toaster() {
    const items = useSyncExternalStore(
        (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        () => toasts,
    );
    return (
        <div className="toasts" role="status" aria-live="polite">
            {items.map((item) => (
                <div key={item.id} className={`toast toast--${item.kind}`}>
                    {item.kind === 'busy' && <span className="spinner" aria-hidden />}
                    <p>{item.message}</p>
                    {item.action && (
                        <button
                            type="button"
                            className="btn btn--sm btn--quiet"
                            onClick={() => {
                                item.action!.run();
                                dismiss(item.id);
                            }}
                        >
                            {item.action.label}
                        </button>
                    )}
                    {item.kind !== 'busy' && (
                        <button
                            type="button"
                            className="btn btn--sm btn--icon btn--quiet"
                            aria-label="Close message"
                            onClick={() => dismiss(item.id)}
                        >
                            <X size={16} />
                        </button>
                    )}
                </div>
            ))}
        </div>
    );
}
