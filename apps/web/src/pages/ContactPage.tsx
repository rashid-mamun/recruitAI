import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { PublicShell } from '@/app/PublicShell';
import { useAuth } from '@/contexts/AuthContext';
import { sendPublicRequest } from '@/services/api';
import { Button, Field, Input, Note, Textarea, Toggles, usePageTitle } from '@/ui';

type Kind = Parameters<typeof sendPublicRequest>[0];

export default function ContactPage() {
    const { user } = useAuth();
    const [kind, setKind] = useState<Kind>(user ? 'contact' : 'demo-requests');
    const [form, setForm] = useState({
        name: user?.name ?? '',
        email: user?.email ?? '',
        company: user?.organization?.name ?? '',
        message: '',
    });
    const [checked, setChecked] = useState(false);
    usePageTitle('Contact');
    const send = useMutation({
        mutationFn: () => sendPublicRequest(kind, form),
        meta: { quiet: true },
    });
    const errors = {
        name: form.name.trim().length < 2 ? 'Write your name.' : null,
        email: /^\S+@\S+\.\S+$/.test(form.email.trim()) ? null : 'Write a full email address.',
        message: form.message.trim().length < 10 ? 'Tell us a little more.' : null,
    };
    const shown = (key: keyof typeof errors) => (checked ? errors[key] : null);
    const text = (key: keyof typeof form) => ({
        value: form[key],
        onChange: (event: { target: { value: string } }) =>
            setForm({ ...form, [key]: event.target.value }),
    });
    const submit = (event: FormEvent) => {
        event.preventDefault();
        setChecked(true);
        if (!Object.values(errors).some(Boolean)) send.mutate();
    };

    return (
        <PublicShell>
            <div className="contact">
                <div className="stack">
                    <h1>Talk to us</h1>
                    <p className="lead">
                        Tell us how you hire today, or ask a question about your workspace.
                    </p>
                    <section className="stack stack--8">
                        <h2>What happens next</h2>
                        <ol className="steps-text">
                            <li>We read your message.</li>
                            <li>We reply to the email address you give here.</li>
                            <li>For a demo, we agree a time and show it with your kind of role.</li>
                        </ol>
                    </section>
                </div>
                <div className="panel panel__body">
                    {send.isSuccess ? (
                        <Note tone="good">
                            <p className="strong">We have your message.</p>
                            <p>We will reply to {form.email}.</p>
                        </Note>
                    ) : (
                        <form className="stack" onSubmit={submit} noValidate>
                            <Toggles
                                label="What is it about"
                                value={kind}
                                onChange={setKind}
                                options={[
                                    ['demo-requests', 'I want a demo'],
                                    ['contact', 'I have a question'],
                                ]}
                            />
                            <div className="grid-2">
                                <Field label="Your name" error={shown('name')}>
                                    <Input autoComplete="name" {...text('name')} />
                                </Field>
                                <Field label="Email" error={shown('email')}>
                                    <Input type="email" autoComplete="email" {...text('email')} />
                                </Field>
                            </div>
                            <Field label="Company" optional>
                                <Input autoComplete="organization" {...text('company')} />
                            </Field>
                            <Field label="Message" error={shown('message')}>
                                <Textarea rows={6} {...text('message')} />
                            </Field>
                            {send.error && <Note tone="danger">{send.error.message}</Note>}
                            <Button type="submit" variant="primary" size="lg" busy={send.isPending}>
                                Send
                            </Button>
                        </form>
                    )}
                </div>
            </div>
        </PublicShell>
    );
}
