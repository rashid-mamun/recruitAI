import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '@/services/api';
import { Avatar, Button, Empty, Loading } from '@/ui';

/** Pages a candidate opens. The company comes first, not RecruitAI. */
export function CompanyShell({
    company,
    home,
    narrow,
    children,
}: {
    company?: string;
    /** The company's careers page. */
    home?: string;
    narrow?: boolean;
    children: ReactNode;
}) {
    const name = company && (
        <>
            <Avatar name={company} />
            {company}
        </>
    );
    return (
        <div className={`site site--company ${narrow ? 'site--narrow' : ''}`}>
            <header className="site__head">
                {home && name ? (
                    <Link to={home} className="brand">
                        {name}
                    </Link>
                ) : (
                    <span className="brand">{name}</span>
                )}
            </header>
            <main>{children}</main>
            <footer className="site__foot">
                <span>
                    Hiring with <Link to="/home">RecruitAI</Link>
                </span>
                <Link to="/privacy">Privacy</Link>
            </footer>
        </div>
    );
}

/** Loading and failed states for these pages. A missing page needs other words than a lost connection. */
export function CompanyState({
    error,
    gone,
    onRetry,
}: {
    error: Error | null;
    gone: { title: string; text: string };
    onRetry: () => void;
}) {
    if (!error) return <Loading rows={4} onRetry={onRetry} />;
    const missing = error instanceof ApiError && [400, 404].includes(error.status ?? 0);
    return missing ? (
        <div className="stack stack--8">
            <h1>{gone.title}</h1>
            <p className="lead">{gone.text}</p>
        </div>
    ) : (
        <Empty title="This did not load" action={<Button onClick={onRetry}>Try again</Button>}>
            {error.message}
        </Empty>
    );
}
