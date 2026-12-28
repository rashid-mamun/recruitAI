import { useEffect, useState, type ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { Button } from './Button';

export function Empty({
    title,
    children,
    action,
    compact,
}: {
    title: string;
    children?: ReactNode;
    action?: ReactNode;
    compact?: boolean;
}) {
    return (
        <div className={`state ${compact ? 'state--compact' : ''}`}>
            <p className="state__title">{title}</p>
            {children && <p>{children}</p>}
            {action && <div className="state__actions">{action}</div>}
        </div>
    );
}

export function Loading({
    rows = 5,
    onRetry = () => window.location.reload(),
}: {
    rows?: number;
    onRetry?: () => void;
}) {
    const [wait, setWait] = useState<'short' | 'slow' | 'stuck'>('short');
    useEffect(() => {
        const slow = setTimeout(() => setWait('slow'), 5_000);
        const stuck = setTimeout(() => setWait('stuck'), 75_000);
        return () => {
            clearTimeout(slow);
            clearTimeout(stuck);
        };
    }, []);
    if (wait === 'stuck') {
        return (
            <Empty
                title="This is taking longer than usual"
                action={<Button onClick={onRetry}>Try again</Button>}
            >
                Check your connection, then try again.
            </Empty>
        );
    }
    return (
        <div className="panel__body stack" role="status" aria-label="Loading">
            {wait === 'slow' && (
                <p className="muted">
                    The server is starting up. This can take a minute, and is quick after that.
                </p>
            )}
            {Array.from({ length: rows }, (_, index) => (
                <div
                    key={index}
                    className="skeleton"
                    style={{ width: `${[92, 74, 84, 62][index % 4]}%` }}
                />
            ))}
        </div>
    );
}

/** Shows the loading, failed or ready state of a query, so no page forgets one of them. */
export function Loaded<T>({
    query,
    rows = 5,
    children,
}: {
    query: Pick<UseQueryResult<T>, 'data' | 'error' | 'refetch'>;
    rows?: number;
    children: (data: T) => ReactNode;
}) {
    if (query.data !== undefined) return <>{children(query.data)}</>;
    const retry = () => void query.refetch();
    if (query.error) {
        return (
            <div role="alert">
                <Empty
                    title="This did not load"
                    action={<Button onClick={retry}>Try again</Button>}
                >
                    {query.error.message}
                </Empty>
            </div>
        );
    }
    return <Loading rows={rows} onRetry={retry} />;
}
