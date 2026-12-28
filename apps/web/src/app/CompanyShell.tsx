import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CompanyLogo } from '@/features/CompanyLogo';
import { ApiError } from '@/services/api';
import { Button, Empty, Loading } from '@/ui';
import type { Brand } from '@/types';
import { brandStyle } from '@/utils/brand';

/** Pages a candidate opens. The company comes first, not RecruitAI. */
export function CompanyShell({
    company,
    brand,
    home,
    narrow,
    top,
    children,
}: {
    company?: string;
    brand?: Brand | null;
    /** The company's careers page. */
    home?: string;
    narrow?: boolean;
    /** Goes under the name, in the colour of the company. */
    top?: ReactNode;
    children: ReactNode;
}) {
    const name = company && (
        <>
            <CompanyLogo name={company} logo={brand?.logo} />
            {company}
        </>
    );
    return (
        <div
            className={`site site--company ${narrow ? 'site--narrow' : ''}`}
            style={brand ? brandStyle(brand.colour) : undefined}
        >
            <header className="company-top">
                <div className="site__head">
                    {home && name ? (
                        <Link to={home} className="brand">
                            {name}
                        </Link>
                    ) : (
                        <span className="brand">{name}</span>
                    )}
                </div>
                {top}
            </header>
            <main>{children}</main>
            <footer className="site__foot">
                <span>
                    {company && `${company}. `}Hiring with <Link to="/home">RecruitAI</Link>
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
