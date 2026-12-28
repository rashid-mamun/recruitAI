import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Copy, Mail, Sparkles } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useTask } from '@/hooks/useTask';
import {
    draftOutreach,
    getCandidateMessages,
    getEmailDeliveries,
    getEmailTemplates,
    getIntegrations,
    getJob,
    logReply,
    markMessageSent,
    sendCandidateEmail,
} from '@/services/api';
import {
    AiLabel,
    Button,
    Dialog,
    Empty,
    Field,
    Input,
    Loaded,
    Note,
    Panel,
    Pill,
    Select,
    Textarea,
    toast,
    type Tone,
} from '@/ui';
import { dateTime } from '@/utils/dates';
import { copyText } from '@/utils/files';
import type { Candidate, EmailDelivery, Message } from '@/types';

const INTENTS = {
    interested: 'Interested',
    not_interested: 'Not interested',
    maybe: 'Not sure yet',
};

const DELIVERY: Record<EmailDelivery['status'], { label: string; tone?: Tone }> = {
    preview: { label: 'Not sent: email is not set up', tone: 'warn' },
    sent: { label: 'Sent', tone: 'good' },
    delivered: { label: 'Delivered', tone: 'good' },
    replied: { label: 'Replied', tone: 'good' },
    failed: { label: 'Not sent: delivery failed', tone: 'danger' },
};

/** Everything said to and by a candidate, in order. */
export function Conversation({ person }: { person: Candidate }) {
    const { canEdit } = useAuth();
    const [writing, setWriting] = useState<{ subject: string; body: string; draftId?: string }>();
    const [replying, setReplying] = useState(false);
    const messages = useQuery({
        queryKey: ['messages', person._id],
        queryFn: () => getCandidateMessages(person._id),
    });
    const emails = useQuery({
        queryKey: ['emails', person._id],
        queryFn: () => getEmailDeliveries(person._id),
    });
    const task = useTask(() => toast.success('The draft is ready to check.'));
    const draft = useMutation({
        mutationFn: () => draftOutreach(person._id, person.jobId),
        onSuccess: ({ taskId }) => task.start(taskId),
    });
    const items = useMemo(
        () =>
            [
                ...(messages.data ?? []).map((message) => ({
                    at: message.createdAt,
                    id: message._id,
                    message,
                })),
                ...(emails.data ?? []).map((email) => ({
                    at: email.createdAt,
                    id: email._id,
                    email,
                })),
            ].sort((a, b) => a.at.localeCompare(b.at)),
        [messages.data, emails.data],
    );
    const withdrawn = person.consentStatus === 'withdrawn';

    return (
        <Panel
            title="Conversation"
            flush
            actions={
                canEdit && (
                    <>
                        <Button
                            size="sm"
                            icon={<Sparkles size={14} />}
                            busy={draft.isPending || task.running}
                            disabled={withdrawn}
                            onClick={() => draft.mutate()}
                        >
                            Draft with AI
                        </Button>
                        <Button
                            size="sm"
                            icon={<Mail size={14} />}
                            disabled={withdrawn || !person.email}
                            title={person.email ? undefined : 'Add an email address first'}
                            onClick={() => setWriting({ subject: '', body: '' })}
                        >
                            Write email
                        </Button>
                        <Button size="sm" onClick={() => setReplying(true)}>
                            Log a reply
                        </Button>
                    </>
                )
            }
        >
            {withdrawn && (
                <div className="panel__body">
                    <Note tone="warn">
                        {person.name} withdrew consent, so they cannot be contacted.
                    </Note>
                </div>
            )}
            <Loaded query={messages}>
                {() =>
                    items.length === 0 ? (
                        <Empty title="Nothing sent yet">
                            Draft a first message with AI and check it, or write your own email.
                        </Empty>
                    ) : (
                        <ol className="thread">
                            {items.map((item) =>
                                'email' in item ? (
                                    <EmailEntry key={item.id} email={item.email} />
                                ) : (
                                    <MessageEntry
                                        key={item.id}
                                        message={item.message}
                                        person={person}
                                        onEmail={(body) =>
                                            setWriting({
                                                subject: '',
                                                body,
                                                draftId: item.message._id,
                                            })
                                        }
                                    />
                                ),
                            )}
                        </ol>
                    )
                }
            </Loaded>
            {writing && (
                <EmailDialog
                    person={person}
                    start={writing}
                    onClose={() => setWriting(undefined)}
                />
            )}
            {replying && <ReplyDialog person={person} onClose={() => setReplying(false)} />}
        </Panel>
    );
}

const REJECTION = {
    subject: 'Your application for {{jobTitle}}',
    body: 'Hello {{candidateName}},\n\nThank you for your interest in {{jobTitle}} and for the time you gave us. We have decided to go on with other candidates.\n\nWe wish you all the best, and hope you will apply again when another role fits.\n\nKind regards,\n{{companyName}}',
};

const fillIn = (text: string, name: string, job = '', company = '') =>
    text
        .replace(/{{\s*candidateName\s*}}/g, name)
        .replace(/{{\s*jobTitle\s*}}/g, job)
        .replace(/{{\s*companyName\s*}}/g, company);

/** A rejected person who was not told yet is easy to forget. */
export function RejectionReminder({ person }: { person: Candidate }) {
    const { user } = useAuth();
    const [writing, setWriting] = useState(false);
    const job = useQuery({ queryKey: ['job', person.jobId], queryFn: () => getJob(person.jobId) });
    const templates = useQuery({ queryKey: ['email-templates'], queryFn: getEmailTemplates });
    const emails = useQuery({
        queryKey: ['emails', person._id],
        queryFn: () => getEmailDeliveries(person._id),
    });
    if (!person.email || person.consentStatus === 'withdrawn') return null;
    if (!person.stageSince || !emails.data || !job.data || templates.isPending) return null;
    const told = emails.data.some(
        (email) =>
            ['sent', 'delivered', 'replied'].includes(email.status) &&
            email.createdAt > person.stageSince!,
    );
    if (told && !writing) return null;
    const text = templates.data?.find((item) => item.kind === 'rejection') ?? REJECTION;
    const fill = (value: string) =>
        fillIn(value, person.name, job.data.title, user?.organization?.name);
    return (
        <div className="gap-below">
            <Note>
                <div className="row row--between row--wrap">
                    <span>{person.name} has not been told about the decision yet.</span>
                    <Button size="sm" icon={<Mail size={14} />} onClick={() => setWriting(true)}>
                        Write email
                    </Button>
                </div>
            </Note>
            {writing && (
                <EmailDialog
                    person={person}
                    start={{ subject: fill(text.subject), body: fill(text.body) }}
                    onClose={() => setWriting(false)}
                />
            )}
        </div>
    );
}

function EmailEntry({ email }: { email: EmailDelivery }) {
    const status = DELIVERY[email.status];
    return (
        <li className="thread__item">
            <div className="row row--between row--wrap">
                <span className="strong">{email.subject}</span>
                <Pill tone={status.tone}>{status.label}</Pill>
            </div>
            <p className="prewrap">{email.body}</p>
            <p className="caption">
                {email.sentBy === 'automatic' ? 'Automatic email' : 'Email'} to {email.to},{' '}
                {dateTime(email.createdAt)}
            </p>
        </li>
    );
}

function MessageEntry({
    message,
    person,
    onEmail,
}: {
    message: Message;
    person: Candidate;
    onEmail: (body: string) => void;
}) {
    const { canEdit } = useAuth();
    const sent = useMutation({
        mutationFn: () => markMessageSent(person._id, message._id),
        onSuccess: () => toast.success('Marked as sent.'),
    });
    if (message.role === 'candidate') {
        return (
            <li className="thread__item thread__item--them">
                <div className="row row--between row--wrap">
                    <span className="strong">{person.name}</span>
                    {message.intent && <Pill>{INTENTS[message.intent]}</Pill>}
                </div>
                <p className="prewrap">{message.content}</p>
                <p className="caption">Logged {dateTime(message.createdAt)}</p>
            </li>
        );
    }
    const isDraft = message.status === 'pending';
    return (
        <li className={`thread__item ${isDraft ? 'thread__item--draft' : ''}`}>
            <div className="row row--between row--wrap">
                <span className="strong">{isDraft ? 'Draft, not sent' : 'Message sent'}</span>
                {message.source === 'fallback' ? <Pill>From a template</Pill> : <AiLabel />}
            </div>
            <p className="prewrap">{message.content}</p>
            {isDraft && canEdit ? (
                <div className="row row--wrap">
                    {person.email && (
                        <Button
                            size="sm"
                            variant="primary"
                            icon={<Mail size={14} />}
                            onClick={() => onEmail(message.content)}
                        >
                            Check and email
                        </Button>
                    )}
                    <Button
                        size="sm"
                        icon={<Copy size={14} />}
                        onClick={async () =>
                            (await copyText(message.content))
                                ? toast.success('Copied.')
                                : toast.error('Could not copy. Select the text instead.')
                        }
                    >
                        Copy
                    </Button>
                    <Button
                        size="sm"
                        variant="quiet"
                        busy={sent.isPending}
                        onClick={() => sent.mutate()}
                    >
                        I sent it myself
                    </Button>
                </div>
            ) : (
                <p className="caption">{dateTime(message.sentAt ?? message.createdAt)}</p>
            )}
        </li>
    );
}

function EmailDialog({
    person,
    start,
    onClose,
}: {
    person: Candidate;
    start: { subject: string; body: string; draftId?: string };
    onClose: () => void;
}) {
    const { user } = useAuth();
    const job = useQuery({ queryKey: ['job', person.jobId], queryFn: () => getJob(person.jobId) });
    const templates = useQuery({ queryKey: ['email-templates'], queryFn: getEmailTemplates });
    const integrations = useQuery({ queryKey: ['integrations'], queryFn: getIntegrations });
    const [subject, setSubject] = useState<string | null>(start.subject || null);
    const [body, setBody] = useState(start.body);
    const [checked, setChecked] = useState(false);
    const subjectText =
        subject ?? (start.body ? `${job.data?.title ?? ''} at ${user?.organization?.name}` : '');
    const ready = subjectText.trim() && body.trim();

    const fill = (text: string) =>
        fillIn(text, person.name, job.data?.title, user?.organization?.name);
    const send = useMutation({
        mutationFn: async () => {
            const delivery = await sendCandidateEmail(person._id, {
                subject: subjectText.trim(),
                body: body.trim(),
            });
            if (delivery.status === 'failed') {
                throw new Error('The email server did not accept this message. Nothing was sent.');
            }
            // The draft is done with once its email has really gone out.
            if (delivery.status === 'sent' && start.draftId) {
                await markMessageSent(person._id, start.draftId);
            }
            return delivery;
        },
        meta: { quiet: true },
        onSuccess: () => {
            toast.success(`Email sent to ${person.name}.`);
            onClose();
        },
    });
    const submit = (event: FormEvent) => {
        event.preventDefault();
        setChecked(true);
        if (ready) send.mutate();
    };
    const off = integrations.data?.email === false;

    return (
        <Dialog
            title={`Email ${person.name}`}
            description={person.email ?? undefined}
            look="wide"
            onClose={onClose}
        >
            <form onSubmit={submit} noValidate>
                <div className="dialog__body stack">
                    {off && (
                        <Note tone="warn">
                            Email is not set up on this server, so nothing can be sent from here.
                            Copy the text and send it from your own mailbox.
                        </Note>
                    )}
                    {templates.data && templates.data.length > 0 && (
                        <Field label="Template" optional>
                            <Select
                                value=""
                                onChange={(event) => {
                                    const template = templates.data.find(
                                        (item) => item._id === event.target.value,
                                    );
                                    if (!template) return;
                                    setSubject(fill(template.subject));
                                    setBody(fill(template.body));
                                }}
                                options={[
                                    ['', 'Choose…'],
                                    ...templates.data.map((item) => [item._id, item.name] as const),
                                ]}
                            />
                        </Field>
                    )}
                    <Field
                        label="Subject"
                        error={checked && !subjectText.trim() ? 'Write a subject.' : null}
                    >
                        <Input
                            value={subjectText}
                            onChange={(event) => setSubject(event.target.value)}
                        />
                    </Field>
                    <Field
                        label="Message"
                        hint={`Replies go to ${user?.email}.`}
                        error={checked && !body.trim() ? 'Write a message.' : null}
                    >
                        <Textarea
                            rows={10}
                            value={body}
                            onChange={(event) => setBody(event.target.value)}
                        />
                    </Field>
                    {send.error && <Note tone="danger">{send.error.message}</Note>}
                </div>
                <div className="dialog__foot">
                    <Button onClick={onClose}>Cancel</Button>
                    <Button type="submit" variant="primary" busy={send.isPending} disabled={off}>
                        Send email
                    </Button>
                </div>
            </form>
        </Dialog>
    );
}

export function ReplyDialog({ person, onClose }: { person: Candidate; onClose: () => void }) {
    const [text, setText] = useState('');
    const log = useMutation({
        mutationFn: () => logReply(person._id, text.trim()),
        onSuccess: ({ intent }) => {
            toast.success(
                `Reply logged as “${INTENTS[intent]}”. Change the stage if that is wrong.`,
            );
            onClose();
        },
    });
    return (
        <Dialog
            title={`Log a reply from ${person.name}`}
            description="Paste what they wrote. The stage changes to match."
            onClose={onClose}
        >
            <form
                onSubmit={(event) => {
                    event.preventDefault();
                    if (text.trim()) log.mutate();
                }}
            >
                <div className="dialog__body">
                    <Field label="Their message">
                        <Textarea
                            rows={6}
                            value={text}
                            onChange={(event) => setText(event.target.value)}
                        />
                    </Field>
                </div>
                <div className="dialog__foot">
                    <Button onClick={onClose}>Cancel</Button>
                    <Button
                        type="submit"
                        variant="primary"
                        busy={log.isPending}
                        disabled={!text.trim()}
                    >
                        Log reply
                    </Button>
                </div>
            </form>
        </Dialog>
    );
}
