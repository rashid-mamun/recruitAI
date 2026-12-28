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
    const [slow, setSlow] = useState(false);
    useEffect(() => {
        const timer = setTimeout(() => setSlow(true), 10_000);
        return () => clearTimeout(timer);
    }, []);
    if (slow) {
        return (
            <Empty
                title="This is taking longer than usual"
                action={<Button onClick={onRetry}>Try again</Button>}
            >
                The server may be waking up. You can wait or try again.
            </Empty>
        );
    }
    return (
        <div className="panel__body stack" role="status" aria-label="Loading">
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
