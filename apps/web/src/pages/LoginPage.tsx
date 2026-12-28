import { useState, type FormEvent } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { AuthLayout } from '@/app/PublicShell';
import { useAuth } from '@/contexts/AuthContext';
import { GoogleSignIn } from '@/features/GoogleSignIn';
import { NewPasswordField, passwordIsGood } from '@/features/PasswordField';
import { login, register } from '@/services/auth';
import { Button, Field, Input, Note, usePageTitle } from '@/ui';

/** Only addresses inside this site, so a link cannot send people elsewhere after signing in. */
export function safeNext(next: string | null): string {
    return next && /^\/(?![/\\])/.test(next) ? next : '/today';
}

export default function LoginPage() {
    const { user, signIn } = useAuth();
    const [params, setParams] = useSearchParams();
    const creating = params.has('new');
    const next = safeNext(params.get('next'));
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [checked, setChecked] = useState(false);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const title = creating ? 'Create your account' : 'Sign in';
    usePageTitle(title);

    if (user && !busy) return <Navigate to={next} replace />;

    const enter = async (request: Promise<void>) => {
        setError('');
        setBusy(true);
        try {
            await signIn(request, next);
        } catch (reason) {
            setError((reason as Error).message);
            setBusy(false);
        }
    };
    const emailOk = /^\S+@\S+\.\S+$/.test(email.trim());
    const ready = creating
        ? name.trim().length >= 2 && emailOk && passwordIsGood(password)
        : emailOk && password;
    const submit = (event: FormEvent) => {
        event.preventDefault();
        setChecked(true);
        if (!ready) return;
        void enter(
            creating
                ? register({ name: name.trim(), email: email.trim(), password })
                : login(email.trim(), password),
        );
    };
    const swap = () => {
        const changed = new URLSearchParams(params);
        if (creating) changed.delete('new');
        else changed.set('new', '1');
        setParams(changed, { replace: true });
        setError('');
        setChecked(false);
    };

    return (
        <AuthLayout title={title}>
            {params.has('reset') && (
                <Note tone="good">Your password is changed. Sign in with the new one.</Note>
            )}
            {error && <Note tone="danger">{error}</Note>}
            <form className="stack" onSubmit={submit} noValidate>
                {creating && (
                    <Field
                        label="Your name"
                        error={checked && name.trim().length < 2 ? 'Write your name.' : null}
                    >
                        <Input
                            autoComplete="name"
                            value={name}
                            onChange={(event) => setName(event.target.value)}
                        />
                    </Field>
                )}
                <Field
                    label={creating ? 'Work email' : 'Email'}
                    error={checked && !emailOk ? 'Write a full email address.' : null}
                >
                    <Input
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                    />
                </Field>
                {creating ? (
                    <NewPasswordField
                        value={password}
                        onChange={setPassword}
                        error={
                            checked && !passwordIsGood(password)
                                ? 'This password does not follow all the rules yet.'
                                : null
                        }
                    />
                ) : (
                    <Field
                        label="Password"
                        error={checked && !password ? 'Write your password.' : null}
                    >
                        <Input
                            type="password"
                            autoComplete="current-password"
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                        />
                    </Field>
                )}
                <Button type="submit" variant="primary" size="lg" block busy={busy}>
                    {creating ? 'Create account' : 'Sign in'}
                </Button>
            </form>
            {!creating && <Link to="/forgot-password">Forgot your password?</Link>}
            <GoogleSignIn onSignIn={(request) => void enter(request)} onError={setError} />
            {creating && (
                <p className="caption">
                    By creating an account you accept the <Link to="/terms">terms</Link> and{' '}
                    <Link to="/privacy">privacy policy</Link>.
                </p>
            )}
            <p className="auth__swap">
                {creating ? 'Already have an account?' : 'New to RecruitAI?'}{' '}
                <button type="button" className="link-btn" onClick={swap}>
                    {creating ? 'Sign in' : 'Create an account'}
                </button>
            </p>
        </AuthLayout>
    );
}
