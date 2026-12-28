import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router-dom';
import { FileText } from 'lucide-react';
import { CompanyShell, CompanyState } from '@/app/CompanyShell';
import { applyForRole, getOpenRole } from '@/services/api';
import {
    Bullets,
    Button,
    Checkbox,
    Field,
    FileDrop,
    Input,
    Note,
    Textarea,
    usePageTitle,
} from '@/ui';
import { toUpload } from '@/utils/files';
import { JOB_TYPES } from '@/utils/jobs';
import type { OpenRole } from '@/types';

const MAX_RESUME = 5 * 1024 * 1024;

export default function ApplyPage() {
    const { slug = '', jobId = '' } = useParams();
    const role = useQuery({
        queryKey: ['careers', slug, jobId],
        queryFn: () => getOpenRole(slug, jobId),
        // Someone filling in the form must not lose it when they come back to this tab.
        staleTime: Infinity,
    });
    const home = `/careers/${slug}`;
    usePageTitle(role.data && `${role.data.title} at ${role.data.company}`);
    if (!role.data) {
        return (
            <CompanyShell>
                <CompanyState
                    error={role.error}
                    gone={{
                        title: 'This role is not open any more',
                        text: 'It may be filled or paused. Ask the company if you are not sure.',
                    }}
                    onRetry={() => void role.refetch()}
                />
            </CompanyShell>
        );
    }
    const { title, company, location, type, description, requirements, about } = role.data;
    return (
        <CompanyShell company={company} brand={role.data.brand} home={home}>
            <div className="apply">
                <article className="stack stack--24">
                    <header className="stack stack--8">
                        <h1>{title}</h1>
                        <p className="lead">
                            {location} · {JOB_TYPES[type]}
                        </p>
                        <a href="#apply" className="btn btn--primary btn--lg apply__jump">
                            Apply for this role
                        </a>
                    </header>
                    <section className="stack stack--8">
                        <h2>About the role</h2>
                        <p className="prewrap">{description}</p>
                    </section>
                    {requirements.length > 0 && (
                        <section className="stack stack--8">
                            <h2>What we look for</h2>
                            <Bullets items={requirements} />
                        </section>
                    )}
                    {about && (
                        <section className="stack stack--8">
                            <h2>About {company}</h2>
                            <p className="prewrap">{about}</p>
                        </section>
                    )}
                </article>
                <section id="apply" className="panel panel__body" aria-label="Apply">
                    <ApplyForm slug={slug} role={role.data} />
                </section>
            </div>
        </CompanyShell>
    );
}

function ApplyForm({ slug, role }: { slug: string; role: OpenRole }) {
    const [form, setForm] = useState({
        name: '',
        email: '',
        phone: '',
        linkedinUrl: '',
        portfolioUrl: '',
        message: '',
        website: '',
    });
    const [resume, setResume] = useState<File>();
    const [consent, setConsent] = useState(false);
    const [checked, setChecked] = useState(false);
    const box = useRef<HTMLFormElement>(null);
    const send = useMutation({
        mutationFn: async () =>
            applyForRole(slug, role._id, { ...form, consent, resume: await toUpload(resume!) }),
        meta: { quiet: true },
    });
    const errors = {
        name: form.name.trim().length < 2 ? 'Write your name.' : null,
        email: /^\S+@\S+\.\S+$/.test(form.email.trim()) ? null : 'Write a full email address.',
        resume: !resume
            ? 'Add your resume.'
            : resume.size > MAX_RESUME
              ? 'This file is larger than 5 MB.'
              : null,
        consent: consent ? null : 'Please agree, so we may read your application.',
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
        if (Object.values(errors).some(Boolean)) {
            // Wait until the messages are there, then go to the first one.
            requestAnimationFrame(() =>
                box.current
                    ?.querySelector('.field__error')
                    ?.scrollIntoView({ block: 'center', behavior: 'smooth' }),
            );
            return;
        }
        send.mutate();
    };

    if (send.isSuccess) {
        return (
            <Note tone="good">
                <p className="strong">Your application is in.</p>
                <p>
                    {role.company} has your resume and will write to {form.email.trim()}. You can
                    close this page.
                </p>
            </Note>
        );
    }
    return (
        <form ref={box} className="stack" onSubmit={submit} noValidate>
            <h2>Apply</h2>
            <Field label="Full name" error={shown('name')}>
                <Input autoComplete="name" maxLength={160} {...text('name')} />
            </Field>
            <Field label="Email" error={shown('email')}>
                <Input type="email" autoComplete="email" maxLength={180} {...text('email')} />
            </Field>
            <Field label="Phone" optional>
                <Input type="tel" autoComplete="tel" maxLength={50} {...text('phone')} />
            </Field>
            <div className="field">
                <span className="field__label">Resume</span>
                {resume && (
                    <p className="row">
                        <FileText size={16} aria-hidden />
                        <span className="truncate">{resume.name}</span>
                    </p>
                )}
                <FileDrop
                    accept=".pdf,.docx,.txt"
                    title={resume ? 'Choose another file' : 'Choose your resume'}
                    hint="PDF, Word or text, up to 5 MB."
                    onFile={setResume}
                />
                {shown('resume') && <p className="field__error">{errors.resume}</p>}
            </div>
            <Field label="LinkedIn" optional>
                <Input inputMode="url" placeholder="linkedin.com/in/…" {...text('linkedinUrl')} />
            </Field>
            <Field label="Portfolio or website" optional>
                <Input inputMode="url" {...text('portfolioUrl')} />
            </Field>
            <Field label="Why does this role suit you?" optional>
                <Textarea rows={5} maxLength={3000} {...text('message')} />
            </Field>
            {/* People never see this. Programs that fill in every box do. */}
            <div className="sr-only" aria-hidden="true">
                <label>
                    Leave this empty
                    <input tabIndex={-1} autoComplete="off" {...text('website')} />
                </label>
            </div>
            <div className="field">
                <Checkbox checked={consent} onChange={(event) => setConsent(event.target.checked)}>
                    {role.company} may keep and use these details to decide on my application and to
                    contact me about it.
                </Checkbox>
                {shown('consent') && <p className="field__error">{errors.consent}</p>}
            </div>
            {send.error && <Note tone="danger">{send.error.message}</Note>}
            <Button type="submit" variant="primary" size="lg" block busy={send.isPending}>
                Send application
            </Button>
        </form>
    );
}
