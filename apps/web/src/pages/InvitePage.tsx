import { useMemo, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AuthLayout } from '@/app/PublicShell';
import { useAuth } from '@/contexts/AuthContext';
import { NewPasswordField, passwordIsGood } from '@/features/PasswordField';
import { acceptInvite, previewInvite } from '@/services/api';
import { login, logout, register, switchWorkspace } from '@/services/auth';
import { Button, ButtonLink, Field, Input, Loaded, Note, usePageTitle } from '@/ui';
import type { InvitePreview } from '@/types';

const ROLE_TEXT: Record<InvitePreview['role'], string> = {
    owner: 'an owner',
    admin: 'an admin',
    recruiter: 'a recruiter',
    interviewer: 'an interviewer',
    viewer: 'a viewer',
};

export default function InvitePage() {
    // After the # the token never reaches a server log or another site.
    const token = useMemo(() => window.location.hash.slice(1), []);
    const [joining, setJoining] = useState(false);
    const invite = useQuery({
        queryKey: ['invite', token],
        queryFn: () => previewInvite(token),
        // Joining uses the link up, so asking about it again would say that it is broken.
        enabled: token.length > 20 && !joining,
    });
    usePageTitle('Join a workspace');

    if (invite.error || token.length <= 20) {
        return (
            <AuthLayout title="This invite does not work">
                <p>
                    It may be older than 7 days, already used, or replaced by a newer one. Ask the
                    person who invited you for a new link.
                </p>
                <ButtonLink to="/login">Go to sign in</ButtonLink>
            </AuthLayout>
        );
    }
    return (
        <AuthLayout
            title={invite.data ? `Join ${invite.data.workspaceName}` : 'Opening your invite'}
        >
            <Loaded query={invite} rows={3}>
                {(data) => <Join token={token} invite={data} onJoining={setJoining} />}
            </Loaded>
        </AuthLayout>
    );
}

function Join({
    token,
    invite,
    onJoining,
}: {
    token: string;
    invite: InvitePreview;
    onJoining: (joining: boolean) => void;
}) {
    const { user, signIn } = useAuth();
    const [name, setName] = useState('');
    const [password, setPassword] = useState('');
    const [checked, setChecked] = useState(false);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    const run = async (request: () => Promise<void>) => {
        setError('');
        setBusy(true);
        onJoining(true);
        try {
            await signIn(request());
        } catch (reason) {
            setError((reason as Error).message);
            setBusy(false);
            onJoining(false);
        }
    };
    const accept = async () => {
        const membership = await acceptInvite(token);
        await switchWorkspace(membership.organizationId);
    };
    const intro = (
        <p>
            You were invited as {ROLE_TEXT[invite.role]} with{' '}
            <span className="strong">{invite.email}</span>.
        </p>
    );

    if (user) {
        const same = user.email.toLowerCase() === invite.email.toLowerCase();
        return (
            <>
                {intro}
                {error && <Note tone="danger">{error}</Note>}
                {same ? (
                    <Button
                        variant="primary"
                        size="lg"
                        block
                        busy={busy}
                        onClick={() => void run(accept)}
                    >
                        Join workspace
                    </Button>
                ) : (
                    <>
                        <Note tone="warn">
                            You are signed in as {user.email}. Sign out, then open this link again.
                        </Note>
                        <Button
                            block
                            onClick={() => void logout(false).then(() => window.location.reload())}
                        >
                            Sign out
                        </Button>
                    </>
                )}
            </>
        );
    }

    const creating = !invite.hasAccount;
    const ready = creating ? name.trim().length >= 2 && passwordIsGood(password) : password;
    const submit = (event: FormEvent) => {
        event.preventDefault();
        setChecked(true);
        if (!ready) return;
        void run(async () => {
            if (creating) {
                await register({
                    name: name.trim(),
                    email: invite.email,
                    password,
                    inviteToken: token,
                });
            } else {
                await login(invite.email, password);
                await accept();
            }
        });
    };
    return (
        <>
            {intro}
            {error && <Note tone="danger">{error}</Note>}
            <form className="stack" onSubmit={submit} noValidate>
                {creating ? (
                    <>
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
                        <NewPasswordField
                            value={password}
                            onChange={setPassword}
                            error={
                                checked && !passwordIsGood(password)
                                    ? 'This password does not follow all the rules yet.'
                                    : null
                            }
                        />
                    </>
                ) : (
                    <Field
                        label="Your password"
                        hint="You already have an account with this email."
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
                    {creating ? 'Create account and join' : 'Sign in and join'}
                </Button>
            </form>
        </>
    );
}
