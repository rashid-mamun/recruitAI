import { useAuth } from '@/contexts/AuthContext';
import { ButtonLink, Empty, usePageTitle } from '@/ui';

export default function NotFoundPage() {
    const { user } = useAuth();
    usePageTitle('Page not found');
    return (
        <div className="full-page">
            <Empty
                title="This page does not exist"
                action={
                    <ButtonLink to={user ? '/today' : '/'} variant="primary">
                        {user ? 'Go to Today' : 'Go to the home page'}
                    </ButtonLink>
                }
            >
                The address may be mistyped, or the page was moved.
            </Empty>
        </div>
    );
}
