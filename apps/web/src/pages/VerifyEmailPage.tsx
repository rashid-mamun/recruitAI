import { useEffect } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AuthLayout } from '@/app/PublicShell';
import { useAuth } from '@/contexts/AuthContext';
import { useLinkKey } from '@/hooks/useLinkKey';
import { verifyEmail } from '@/services/auth';
import { ButtonLink, Loading, usePageTitle } from '@/ui';

export default function VerifyEmailPage() {
    const key = useLinkKey();
    const { user, reload } = useAuth();
    const signedIn = Boolean(user);
    const verify = useMutation({
        mutationFn: async () => {
            await verifyEmail(key);
            if (signedIn) await reload();
        },
        meta: { quiet: true },
    });
    const { mutate } = verify;
    useEffect(() => mutate(), [mutate]);
    usePageTitle('Confirm your email');

    if (verify.isSuccess) {
        return (
            <AuthLayout title="Your email is confirmed">
                <p>You can now invite your team, publish roles and write to candidates.</p>
                <ButtonLink to={user ? '/today' : '/login'} variant="primary" size="lg" block>
                    {user ? 'Continue' : 'Sign in'}
                </ButtonLink>
            </AuthLayout>
        );
    }
    if (verify.error) {
        return (
            <AuthLayout title="This did not work">
                <p>{verify.error.message}</p>
                <ButtonLink to={user ? '/today' : '/login'} size="lg" block>
                    {user ? 'Back to the app' : 'Sign in'}
                </ButtonLink>
            </AuthLayout>
        );
    }
    return (
        <AuthLayout title="Confirming your email">
            <Loading rows={2} onRetry={() => mutate()} />
        </AuthLayout>
    );
}
