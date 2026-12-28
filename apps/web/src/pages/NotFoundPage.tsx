import { AuthLayout } from '@/app/PublicShell';
import { useAuth } from '@/contexts/AuthContext';
import { ButtonLink, usePageTitle } from '@/ui';

export default function NotFoundPage() {
    const { user } = useAuth();
    usePageTitle('Page not found');
    return (
        <AuthLayout title="This page does not exist">
            <p>The address may be mistyped, or the page was moved.</p>
            <ButtonLink to={user ? '/today' : '/'} variant="primary" size="lg" block>
                {user ? 'Go to Today' : 'Go to the home page'}
            </ButtonLink>
        </AuthLayout>
    );
}
