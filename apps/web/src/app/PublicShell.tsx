import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { ButtonLink } from '@/ui';

export const Brand = () => (
    <Link to="/" className="brand" aria-label="RecruitAI home">
        <svg width="30" height="30" viewBox="0 0 28 28" aria-hidden>
            <rect width="28" height="28" rx="6" fill="#ffffff" />
            <path
                d="M7 9h14M7 14h8M7 19h5M16 18l2.5 2.5L22 16"
                stroke="#0c3b2d"
                strokeWidth="2.2"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
        </svg>
        RecruitAI
    </Link>
);

/** Header and footer of the website, around pages anyone can open. */
export function PublicShell({
    top,
    bottom,
    children,
}: {
    /** Goes under the header and above the footer links, on the same green. */
    top?: ReactNode;
    bottom?: ReactNode;
    children: ReactNode;
}) {
    const { user } = useAuth();
    return (
        <div className="site">
            <header className="on-deep">
                <div className="site__head">
                    <Brand />
                    <nav aria-label="Main" className="row">
                        <ButtonLink to="/contact" variant="quiet">
                            Contact
                        </ButtonLink>
                        <ButtonLink to={user ? '/today' : '/login'}>
                            {user ? 'Open app' : 'Sign in'}
                        </ButtonLink>
                    </nav>
                </div>
                {top}
            </header>
            <main>{children}</main>
            <footer className="on-deep">
                {bottom}
                <div className="site__foot">
                    <span>RecruitAI</span>
                    <nav aria-label="Footer" className="row row--wrap">
                        <Link to="/contact">Contact</Link>
                        <Link to="/privacy">Privacy</Link>
                        <Link to="/terms">Terms</Link>
                    </nav>
                </div>
            </footer>
        </div>
    );
}

/** One small form in the middle, for signing in and what goes with it. */
export function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
    return (
        <main className="auth">
            <Brand />
            <section className="panel auth__box stack">
                <h1>{title}</h1>
                {children}
            </section>
        </main>
    );
}
