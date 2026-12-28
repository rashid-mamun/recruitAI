import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AuthLayout } from '@/app/PublicShell';
import { requestPasswordReset } from '@/services/auth';
import { Button, Field, Input, Note, usePageTitle } from '@/ui';

export default function ForgotPasswordPage() {
    const [email, setEmail] = useState('');
    const request = useMutation({
        mutationFn: () => requestPasswordReset(email.trim()),
        meta: { quiet: true },
    });
    usePageTitle('Reset your password');
    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (email.includes('@')) request.mutate();
    };
    if (request.isSuccess) {
        return (
            <AuthLayout title="Check your email">
                <p>
                    If {email.trim()} has an account, a link to choose a new password is on its way.
                    Look in spam too.
                </p>
                <Link className="tap" to="/login">
                    Back to sign in
                </Link>
            </AuthLayout>
        );
    }
    return (
        <AuthLayout title="Reset your password">
            {request.error && <Note tone="danger">{request.error.message}</Note>}
            <form className="stack" onSubmit={submit}>
                <Field label="Email" hint="We send a link to choose a new password.">
                    <Input
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                    />
                </Field>
                <Button type="submit" variant="primary" size="lg" block busy={request.isPending}>
                    Send link
                </Button>
            </form>
            <Link className="tap" to="/login">
                Back to sign in
            </Link>
        </AuthLayout>
    );
}
