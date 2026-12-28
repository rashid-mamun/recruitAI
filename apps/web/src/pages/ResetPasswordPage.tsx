import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AuthLayout } from '@/app/PublicShell';
import { NewPasswordField, passwordIsGood } from '@/features/PasswordField';
import { confirmPasswordReset, logout } from '@/services/auth';
import { Button, ButtonLink, Note, usePageTitle } from '@/ui';

export default function ResetPasswordPage() {
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const token = params.get('token') ?? '';
    const [password, setPassword] = useState('');
    const [checked, setChecked] = useState(false);
    usePageTitle('Choose a new password');
    const save = useMutation({
        mutationFn: async () => {
            await confirmPasswordReset(token, password);
            // The old session ends with the old password.
            await logout(false);
        },
        meta: { quiet: true },
        onSuccess: () => navigate('/login?reset=1', { replace: true }),
    });
    const submit = (event: FormEvent) => {
        event.preventDefault();
        setChecked(true);
        if (passwordIsGood(password)) save.mutate();
    };
    if (!token) {
        return (
            <AuthLayout title="This link is not complete">
                <p>Open the link from the email again, or ask for a new one.</p>
                <ButtonLink to="/forgot-password">Get a new link</ButtonLink>
            </AuthLayout>
        );
    }
    return (
        <AuthLayout title="Choose a new password">
            {save.error && <Note tone="danger">{save.error.message}</Note>}
            <form className="stack" onSubmit={submit} noValidate>
                <NewPasswordField
                    value={password}
                    onChange={setPassword}
                    error={
                        checked && !passwordIsGood(password)
                            ? 'This password does not follow all the rules yet.'
                            : null
                    }
                />
                <Button type="submit" variant="primary" size="lg" block busy={save.isPending}>
                    Save password
                </Button>
            </form>
        </AuthLayout>
    );
}
