import { useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
    createComment,
    createReview,
    getComments,
    getMembers,
    getReviews,
    updateReview,
} from '@/services/api';
import {
    Avatar,
    Button,
    Checkbox,
    Dialog,
    Empty,
    Field,
    Input,
    Loaded,
    Panel,
    Pill,
    Select,
    Textarea,
    toast,
} from '@/ui';
import { shortDate, timeAgo } from '@/utils/dates';
import type { CollaborationResourceType, Review } from '@/types';

export function useMemberName() {
    const members = useQuery({ queryKey: ['members'], queryFn: getMembers });
    return {
        members: (members.data ?? []).filter((item) => item.status === 'active' && item.user),
        nameOf: (id?: string | null) =>
            members.data?.find((item) => item.user?.id === id)?.user?.name ?? 'A former member',
    };
}

interface Props {
    type: CollaborationResourceType;
    id: string;
}

/** Comments and review requests on a candidate or an interview. */
export function TeamNotes(props: Props) {
    return (
        <div className="split split--even">
            <Comments {...props} />
            <Reviews {...props} />
        </div>
    );
}

function Comments({ type, id }: Props) {
    const { canEdit, isInterviewer } = useAuth();
    const [body, setBody] = useState('');
    const [isPrivate, setPrivate] = useState(false);
    const comments = useQuery({
        queryKey: ['comments', type, id],
        queryFn: () => getComments(type, id),
    });
    const add = useMutation({
        mutationFn: () =>
            createComment(type, id, {
                body: body.trim(),
                visibility: isPrivate ? 'private' : 'team',
            }),
        onSuccess: () => setBody(''),
    });
    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (body.trim()) add.mutate();
    };
    return (
        <Panel title="Comments" flush>
            {(canEdit || isInterviewer) && (
                <form className="panel__body stack stack--12" onSubmit={submit}>
                    <Field label="Add a comment">
                        <Textarea value={body} onChange={(event) => setBody(event.target.value)} />
                    </Field>
                    <div className="row row--between row--wrap">
                        <Checkbox
                            checked={isPrivate}
                            onChange={(event) => setPrivate(event.target.checked)}
                        >
                            Only I can see this
                        </Checkbox>
                        <Button type="submit" busy={add.isPending} disabled={!body.trim()}>
                            Comment
                        </Button>
                    </div>
                </form>
            )}
            <Loaded query={comments} rows={3}>
                {(items) =>
                    items.length === 0 ? (
                        <Empty compact title="No comments yet" />
                    ) : (
                        <ul className="list list--top">
                            {items.map((item) => (
                                <li key={item._id} className="list__row row--top">
                                    <Avatar name={item.createdByName ?? '?'} />
                                    <span className="grow">
                                        <span className="strong">
                                            {item.createdByName ?? 'Team member'}
                                        </span>{' '}
                                        <span className="caption">{timeAgo(item.createdAt)}</span>{' '}
                                        {item.visibility === 'private' && (
                                            <Pill>
                                                <Lock size={12} aria-hidden /> Only you
                                            </Pill>
                                        )}
                                        <span className="prewrap block">{item.body}</span>
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )
                }
            </Loaded>
        </Panel>
    );
}

const STATUS: Record<Review['status'], { label: string; tone?: 'good' | 'warn' | 'danger' }> = {
    open: { label: 'Waiting', tone: 'warn' },
    approved: { label: 'Yes', tone: 'good' },
    changes_requested: { label: 'Needs more' },
    rejected: { label: 'No', tone: 'danger' },
};

function Reviews({ type, id }: Props) {
    const { user, canEdit } = useAuth();
    const { nameOf } = useMemberName();
    const [asking, setAsking] = useState(false);
    const [answering, setAnswering] = useState<Review>();
    const reviews = useQuery({
        queryKey: ['reviews', type, id],
        queryFn: () => getReviews(type, id),
    });
    return (
        <Panel
            title="Reviews"
            flush
            actions={
                canEdit && (
                    <Button size="sm" onClick={() => setAsking(true)}>
                        Ask for a review
                    </Button>
                )
            }
        >
            <Loaded query={reviews} rows={3}>
                {(items) =>
                    items.length === 0 ? (
                        <Empty compact title="No reviews yet">
                            Ask a colleague for their opinion. It shows on their Today page.
                        </Empty>
                    ) : (
                        <ul className="list">
                            {items.map((item) => {
                                const mine = item.assignedTo === user?.id;
                                return (
                                    <li key={item._id} className="list__row row--top">
                                        <span className="grow">
                                            <span className="strong">
                                                {item.assignedTo
                                                    ? nameOf(item.assignedTo)
                                                    : 'Anyone'}
                                            </span>
                                            <span className="prewrap block">{item.note}</span>
                                            <span className="caption">
                                                Asked by {nameOf(item.createdBy)}
                                                {item.dueAt && `, due ${shortDate(item.dueAt)}`}
                                            </span>
                                        </span>
                                        {item.status === 'open' &&
                                        (mine || (!item.assignedTo && canEdit)) ? (
                                            <Button size="sm" onClick={() => setAnswering(item)}>
                                                Answer
                                            </Button>
                                        ) : (
                                            <Pill tone={STATUS[item.status].tone}>
                                                {STATUS[item.status].label}
                                            </Pill>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    )
                }
            </Loaded>
            {asking && <AskReview type={type} id={id} onClose={() => setAsking(false)} />}
            {answering && (
                <AnswerReview review={answering} onClose={() => setAnswering(undefined)} />
            )}
        </Panel>
    );
}

function AskReview({ type, id, onClose }: Props & { onClose: () => void }) {
    const { members } = useMemberName();
    const [assignedTo, setAssignedTo] = useState('');
    const [note, setNote] = useState('');
    const [dueAt, setDueAt] = useState('');
    const ask = useMutation({
        mutationFn: () =>
            createReview(type, id, {
                note: note.trim(),
                assignedTo: assignedTo || null,
                dueAt: dueAt ? new Date(`${dueAt}T23:59`).toISOString() : null,
            }),
        onSuccess: () => {
            toast.success('Review requested.');
            onClose();
        },
    });
    return (
        <Dialog title="Ask for a review" onClose={onClose}>
            <form
                onSubmit={(event) => {
                    event.preventDefault();
                    ask.mutate();
                }}
            >
                <div className="dialog__body stack">
                    <Field label="Who">
                        <Select
                            value={assignedTo}
                            onChange={(event) => setAssignedTo(event.target.value)}
                            options={[
                                ['', 'Anyone in the team'],
                                ...members.map((item) => [item.user!.id, item.user!.name] as const),
                            ]}
                        />
                    </Field>
                    <Field label="What should they look at?" optional>
                        <Textarea value={note} onChange={(event) => setNote(event.target.value)} />
                    </Field>
                    <Field label="Due" optional>
                        <Input
                            type="date"
                            value={dueAt}
                            onChange={(event) => setDueAt(event.target.value)}
                        />
                    </Field>
                </div>
                <div className="dialog__foot">
                    <Button onClick={onClose}>Cancel</Button>
                    <Button type="submit" variant="primary" busy={ask.isPending}>
                        Ask
                    </Button>
                </div>
            </form>
        </Dialog>
    );
}

function AnswerReview({ review, onClose }: { review: Review; onClose: () => void }) {
    const [note, setNote] = useState('');
    const [status, setStatus] = useState<Review['status']>('approved');
    const answer = useMutation({
        mutationFn: () =>
            updateReview(review._id, {
                status,
                note: [review.note, note.trim()].filter(Boolean).join('\n\n'),
            }),
        onSuccess: () => {
            toast.success('Your answer is saved.');
            onClose();
        },
    });
    return (
        <Dialog title="Your review" description={review.note || undefined} onClose={onClose}>
            <form
                onSubmit={(event) => {
                    event.preventDefault();
                    answer.mutate();
                }}
            >
                <div className="dialog__body stack">
                    <Field label="Your opinion">
                        <Select
                            value={status}
                            onChange={(event) => setStatus(event.target.value as Review['status'])}
                            options={[
                                ['approved', 'Yes, go ahead'],
                                ['changes_requested', 'Needs more evidence'],
                                ['rejected', 'No'],
                            ]}
                        />
                    </Field>
                    <Field label="Why" optional>
                        <Textarea value={note} onChange={(event) => setNote(event.target.value)} />
                    </Field>
                </div>
                <div className="dialog__foot">
                    <Button onClick={onClose}>Cancel</Button>
                    <Button type="submit" variant="primary" busy={answer.isPending}>
                        Save
                    </Button>
                </div>
            </form>
        </Dialog>
    );
}
