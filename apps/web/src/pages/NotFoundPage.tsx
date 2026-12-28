import { useAuth } from '@/contexts/AuthContext';
import { ButtonLink, usePageTitle } from '@/ui';

export default function NotFoundPage() {
    const { user } = useAuth();
    usePageTitle('Page not found');
    return (
        <main className="full-page">
            <div className="state">
                <h1>This page does not exist</h1>
                <p>The address may be mistyped, or the page was moved.</p>
                <div className="state__actions">
                    <ButtonLink to={user ? '/today' : '/'} variant="primary">
                        {user ? 'Go to Today' : 'Go to the home page'}
                    </ButtonLink>
                </div>
            </div>
        </main>
    );
}
