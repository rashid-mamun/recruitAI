import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { ButtonLink } from '@/ui';

export const Brand = () => (
    <Link to="/" className="brand" aria-label="RecruitAI home">
        <img src="/favicon.svg" alt="" width={28} height={28} />
        RecruitAI
    </Link>
);

/** Header and footer of the website, around pages anyone can open. */
export function PublicShell({ children }: { children: ReactNode }) {
    const { user } = useAuth();
    return (
        <div className="site">
            <header className="site__head">
                <Brand />
                <nav aria-label="Main" className="row">
                    <ButtonLink to="/contact" variant="quiet">
                        Contact
                    </ButtonLink>
                    <ButtonLink to={user ? '/today' : '/login'} variant="secondary">
                        {user ? 'Open app' : 'Sign in'}
                    </ButtonLink>
                </nav>
            </header>
            <main>{children}</main>
            <footer className="site__foot">
                <span>RecruitAI</span>
                <nav aria-label="Footer" className="row row--wrap">
                    <Link to="/contact">Contact</Link>
                    <Link to="/privacy">Privacy</Link>
                    <Link to="/terms">Terms</Link>
                </nav>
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
