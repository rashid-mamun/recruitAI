import { useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CompanyShell, CompanyState } from '@/app/CompanyShell';
import { useLinkKey } from '@/hooks/useLinkKey';
import { acceptOffer, declineOffer, getOffer } from '@/services/api';
import { Button, Field, Input, Note, Textarea, usePageTitle } from '@/ui';
import { calendarDay, shortDate } from '@/utils/dates';
import type { OfferView } from '@/types';

const CLOSED: Partial<Record<OfferView['state'], [string, string]>> = {
    withdrawn: ['This offer was withdrawn', 'Reply to the email you got if you have questions.'],
    expired: [
        'The last day to answer has passed',
        'If you are still interested, reply to the email you got and ask.',
    ],
};

export default function OfferPage() {
    const key = useLinkKey();
    const offer = useQuery({ queryKey: ['offer', key], queryFn: () => getOffer(key) });
    usePageTitle('Your offer');
    const closed = offer.data && CLOSED[offer.data.state];
    return (
        <CompanyShell company={offer.data?.company} brand={offer.data?.brand} narrow>
            {closed ? (
                <div className="stack">
                    <h1>{closed[0]}</h1>
                    <p className="lead">{closed[1]}</p>
                </div>
            ) : offer.data ? (
                <Terms offerKey={key} offer={offer.data} />
            ) : (
                <CompanyState
                    error={offer.error}
                    gone={{
                        title: 'This link does not work any more',
                        text: 'Reply to the email you got and ask for a new one.',
                    }}
                    onRetry={() => void offer.refetch()}
                />
            )}
        </CompanyShell>
    );
}

function Terms({ offerKey, offer }: { offerKey: string; offer: OfferView }) {
    const facts = [
        ['Role', offer.title],
        ['Salary', offer.salary],
        ['Start date', offer.startDate && calendarDay(offer.startDate)],
        [
            'Answer by',
            offer.state === 'open' && offer.expiresAt ? shortDate(offer.expiresAt) : null,
        ],
    ];
    return (
        <div className="stack stack--24">
            <header className="stack stack--8">
                <h1>
                    {offer.state === 'accepted'
                        ? `Welcome to ${offer.company}`
                        : `Your offer from ${offer.company}`}
                </h1>
                {offer.state === 'open' && (
                    <p className="lead">Read it in your own time, then give your answer below.</p>
                )}
            </header>
            {offer.state === 'accepted' && (
                <Note tone="good">
                    {offer.respondedName} accepted this offer on {shortDate(offer.respondedAt!)}.{' '}
                    {offer.company} will write to you about the next steps.
                </Note>
            )}
            {offer.state === 'declined' && (
                <Note>
                    You declined this offer on {shortDate(offer.respondedAt!)}. If that was a
                    mistake, reply to the email you got.
                </Note>
            )}
            <section className="panel panel__body stack">
                <dl className="facts">
                    {facts.map(
                        ([label, value]) =>
                            value && (
                                <div key={label} className="facts__pair">
                                    <dt>{label}</dt>
                                    <dd className="strong">{value}</dd>
                                </div>
                            ),
                    )}
                </dl>
                <p className="prewrap letter">{offer.letter}</p>
            </section>
            {offer.state === 'open' && <Answer offerKey={offerKey} company={offer.company} />}
        </div>
    );
}

function Answer({ offerKey, company }: { offerKey: string; company: string }) {
    const [declining, setDeclining] = useState(false);
    const [name, setName] = useState('');
    const [note, setNote] = useState('');
    const [checked, setChecked] = useState(false);
    const accept = useMutation({
        mutationFn: () => acceptOffer(offerKey, name.trim()),
        meta: { quiet: true },
    });
    const decline = useMutation({
        mutationFn: () => declineOffer(offerKey, note.trim()),
        meta: { quiet: true },
    });
    const named = name.trim().length >= 2;

    if (declining) {
        return (
            <form
                className="panel panel__body stack"
                onSubmit={(event) => {
                    event.preventDefault();
                    decline.mutate();
                }}
            >
                <h2>Decline the offer</h2>
                <Field label="What made you decide?" optional hint={`Only ${company} sees this.`}>
                    <Textarea
                        rows={4}
                        maxLength={1000}
                        value={note}
                        onChange={(event) => setNote(event.target.value)}
                    />
                </Field>
                {decline.error && <Note tone="danger">{decline.error.message}</Note>}
                <div className="form-actions">
                    <Button onClick={() => setDeclining(false)}>Back</Button>
                    <Button type="submit" variant="danger" busy={decline.isPending}>
                        Decline offer
                    </Button>
                </div>
            </form>
        );
    }
    const submit = (event: FormEvent) => {
        event.preventDefault();
        setChecked(true);
        if (named) accept.mutate();
    };
    return (
        <form className="panel panel__body stack" onSubmit={submit} noValidate>
            <h2>Accept the offer</h2>
            <Field
                label="Type your full name"
                hint="This stands for your signature on this answer."
                error={checked && !named ? 'Type your full name to accept.' : null}
            >
                <Input
                    autoComplete="name"
                    maxLength={160}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                />
            </Field>
            {accept.error && <Note tone="danger">{accept.error.message}</Note>}
            <Button type="submit" variant="primary" size="lg" block busy={accept.isPending}>
                Accept offer
            </Button>
            <Button variant="quiet" onClick={() => setDeclining(true)}>
                I want to decline
            </Button>
        </form>
    );
}
