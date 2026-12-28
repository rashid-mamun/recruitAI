import { useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Mail, Pencil, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
    createOffer,
    deleteOffer,
    getIntegrations,
    getJob,
    getOffers,
    sendOffer,
    updateOffer,
    withdrawOffer,
} from '@/services/api';
import {
    Button,
    Dialog,
    Empty,
    Field,
    Input,
    Loaded,
    Note,
    Panel,
    Pill,
    Textarea,
    toast,
    useConfirm,
    type Tone,
} from '@/ui';
import { calendarDay, dateTime, endOfDay, shortDate, toDay } from '@/utils/dates';
import { CopyLink } from './CopyLink';
import type { Candidate, Offer } from '@/types';

const STATUS: Record<Offer['status'], { label: string; tone?: Tone }> = {
    draft: { label: 'Draft, not sent' },
    open: { label: 'Waiting for an answer', tone: 'info' },
    accepted: { label: 'Accepted', tone: 'good' },
    declined: { label: 'Declined', tone: 'danger' },
    withdrawn: { label: 'Withdrawn' },
};

export function Offers({ person }: { person: Candidate }) {
    const [editing, setEditing] = useState<Offer | 'new'>();
    const offers = useQuery({
        queryKey: ['offers', person._id],
        queryFn: () => getOffers(person._id),
    });
    const waiting = offers.data?.some(
        (offer) => ['draft', 'open'].includes(offer.status) && !offer.expired,
    );
    const add = (
        <Button size="sm" icon={<Plus size={14} />} onClick={() => setEditing('new')}>
            New offer
        </Button>
    );
    return (
        <div className="stack">
            <Loaded query={offers} rows={3}>
                {(items) =>
                    items.length === 0 ? (
                        <Panel title="Offer">
                            <Empty title="No offer yet" action={add}>
                                Write the terms here. The candidate reads them on a private page and
                                accepts or declines.
                            </Empty>
                        </Panel>
                    ) : (
                        <>
                            {!waiting && <div className="form-actions">{add}</div>}
                            {items.map((offer) => (
                                <OfferPanel
                                    key={offer._id}
                                    offer={offer}
                                    person={person}
                                    onEdit={() => setEditing(offer)}
                                />
                            ))}
                        </>
                    )
                }
            </Loaded>
            {editing && (
                <OfferForm
                    person={person}
                    offer={editing === 'new' ? undefined : editing}
                    onClose={() => setEditing(undefined)}
                />
            )}
        </div>
    );
}

function OfferPanel({
    offer,
    person,
    onEdit,
}: {
    offer: Offer;
    person: Candidate;
    onEdit: () => void;
}) {
    const confirm = useConfirm();
    const integrations = useQuery({ queryKey: ['integrations'], queryFn: getIntegrations });
    const send = useMutation({
        mutationFn: (email: boolean) => sendOffer(offer._id, email),
        onSuccess: (_sent, email) =>
            toast.success(email ? `Offer sent to ${person.email}.` : 'The link is ready to share.'),
    });
    const withdraw = useMutation({
        mutationFn: () => withdrawOffer(offer._id),
        onSuccess: () => toast.success('Offer withdrawn.'),
    });
    const remove = useMutation({
        mutationFn: () => deleteOffer(offer._id),
        onSuccess: () => toast.success('Draft deleted.'),
    });
    const status = offer.expired
        ? { label: 'No answer in time', tone: 'warn' as const }
        : STATUS[offer.status];
    const draft = offer.status === 'draft';
    const open = offer.status === 'open' && !offer.expired;
    const canEmail = Boolean(person.email && integrations.data?.email);
    const facts = [
        ['Salary', offer.salary],
        ['Start', offer.startDate && calendarDay(offer.startDate)],
        ['Answer by', offer.expiresAt && shortDate(offer.expiresAt)],
        ['Sent', offer.sentAt && dateTime(offer.sentAt)],
        ['Answered', offer.respondedAt && dateTime(offer.respondedAt)],
        ['Accepted as', offer.respondedName],
        ['Reason', offer.note],
    ];
    const emailOffer = async () => {
        const yes = await confirm({
            title: `Send this offer to ${person.name}?`,
            text: `It goes to ${person.email}. You cannot change it after that, only withdraw it.`,
            action: 'Send offer',
        });
        if (yes) send.mutate(true);
    };
    return (
        <Panel title={offer.title} actions={<Pill tone={status.tone}>{status.label}</Pill>}>
            <div className="stack">
                <dl className="facts">
                    {facts.map(
                        ([label, value]) =>
                            value && (
                                <div key={label} className="facts__pair">
                                    <dt>{label}</dt>
                                    <dd>{value}</dd>
                                </div>
                            ),
                    )}
                </dl>
                <details>
                    <summary>Offer letter</summary>
                    <p className="prewrap gap-above">{offer.letter}</p>
                </details>
                {open && offer.url && (
                    <CopyLink
                        label="Private link for the candidate"
                        hint="Anyone with this link can read and answer the offer."
                        url={offer.url}
                    />
                )}
                {(draft || open) && (
                    <div className="row row--wrap">
                        {canEmail && (
                            <Button
                                variant={draft ? 'primary' : 'secondary'}
                                icon={<Mail size={16} />}
                                busy={send.isPending && send.variables}
                                onClick={() => (draft ? void emailOffer() : send.mutate(true))}
                            >
                                {offer.emailed ? 'Send again' : 'Send by email'}
                            </Button>
                        )}
                        {draft && (
                            <>
                                <Button
                                    variant={canEmail ? 'secondary' : 'primary'}
                                    busy={send.isPending && !send.variables}
                                    onClick={() => send.mutate(false)}
                                >
                                    Get a link to share
                                </Button>
                                <Button icon={<Pencil size={16} />} onClick={onEdit}>
                                    Edit
                                </Button>
                                <Button
                                    variant="quiet"
                                    icon={<Trash2 size={16} />}
                                    busy={remove.isPending}
                                    onClick={() => remove.mutate()}
                                >
                                    Delete draft
                                </Button>
                            </>
                        )}
                        {open && (
                            <Button
                                variant="quiet"
                                busy={withdraw.isPending}
                                onClick={async () => {
                                    const yes = await confirm({
                                        title: 'Withdraw this offer?',
                                        text: 'The candidate can no longer read or accept it. They are not told by email.',
                                        action: 'Withdraw',
                                    });
                                    if (yes) withdraw.mutate();
                                }}
                            >
                                Withdraw
                            </Button>
                        )}
                    </div>
                )}
            </div>
        </Panel>
    );
}

function OfferForm({
    person,
    offer,
    onClose,
}: {
    person: Candidate;
    offer?: Offer;
    onClose: () => void;
}) {
    const { user } = useAuth();
    const job = useQuery({ queryKey: ['job', person.jobId], queryFn: () => getJob(person.jobId) });
    const jobTitle = job.data?.title ?? '';
    const company = user?.organization?.name ?? '';
    const [form, setForm] = useState({
        salary: offer?.salary ?? '',
        startDate: offer?.startDate?.slice(0, 10) ?? '',
        expiresAt: offer?.expiresAt ? toDay(offer.expiresAt) : '',
    });
    // The suggested texts need the role, which may still be loading.
    const [title, setTitle] = useState<string | null>(offer?.title ?? null);
    const [letter, setLetter] = useState<string | null>(offer?.letter ?? null);
    const [checked, setChecked] = useState(false);
    const titleText = title ?? jobTitle;
    const letterText =
        letter ??
        `Dear ${person.name},\n\nWe are pleased to offer you the position of ${titleText} at ${company}.\n\nWe enjoyed our conversations and believe you will do great work with us. The terms of this offer are listed above this letter.\n\nIf you have any questions, please ask us before you answer.\n\nKind regards,\n${user?.name}\n${company}`;
    const today = toDay(new Date());
    const errors = {
        title: titleText.trim().length < 2 ? 'Write the job title.' : null,
        letter: letterText.trim().length < 20 ? 'Write the offer letter.' : null,
        expiresAt: form.expiresAt && form.expiresAt < today ? 'Choose today or a later day.' : null,
    };
    const shown = (key: keyof typeof errors) => (checked ? errors[key] : null);
    const save = useMutation({
        mutationFn: () => {
            const dto = {
                title: titleText.trim(),
                letter: letterText.trim(),
                salary: form.salary.trim(),
                startDate: form.startDate || null,
                expiresAt: form.expiresAt ? endOfDay(form.expiresAt).toISOString() : null,
            };
            return offer ? updateOffer(offer._id, dto) : createOffer(person._id, dto);
        },
        meta: { quiet: true },
        onSuccess: () => {
            toast.success('Draft saved. Check it, then send it.');
            onClose();
        },
    });
    const submit = (event: FormEvent) => {
        event.preventDefault();
        setChecked(true);
        if (!Object.values(errors).some(Boolean)) save.mutate();
    };
    return (
        <Dialog
            title={offer ? 'Edit offer' : 'New offer'}
            description={person.name}
            look="wide"
            onClose={onClose}
        >
            <form onSubmit={submit} noValidate>
                <div className="dialog__body stack">
                    <div className="grid-2">
                        <Field label="Job title" error={shown('title')}>
                            <Input
                                value={titleText}
                                onChange={(event) => setTitle(event.target.value)}
                            />
                        </Field>
                        <Field label="Salary" optional>
                            <Input
                                value={form.salary}
                                placeholder="BDT 80,000 a month"
                                onChange={(event) =>
                                    setForm({ ...form, salary: event.target.value })
                                }
                            />
                        </Field>
                        <Field label="Start date" optional>
                            <Input
                                type="date"
                                value={form.startDate}
                                onChange={(event) =>
                                    setForm({ ...form, startDate: event.target.value })
                                }
                            />
                        </Field>
                        <Field label="Last day to answer" optional error={shown('expiresAt')}>
                            <Input
                                type="date"
                                min={today}
                                value={form.expiresAt}
                                onChange={(event) =>
                                    setForm({ ...form, expiresAt: event.target.value })
                                }
                            />
                        </Field>
                    </div>
                    <Field label="Offer letter" error={shown('letter')}>
                        <Textarea
                            rows={12}
                            value={letterText}
                            onChange={(event) => setLetter(event.target.value)}
                        />
                    </Field>
                    <Note>
                        This is a simple yes or no with the person’s typed name. It does not replace
                        a signed contract.
                    </Note>
                    {save.error && <Note tone="danger">{save.error.message}</Note>}
                </div>
                <div className="dialog__foot">
                    <Button onClick={onClose}>Cancel</Button>
                    <Button type="submit" variant="primary" busy={save.isPending}>
                        Save draft
                    </Button>
                </div>
            </form>
        </Dialog>
    );
}
