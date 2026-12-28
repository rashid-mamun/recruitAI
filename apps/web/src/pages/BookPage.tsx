import { useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CompanyShell, CompanyState } from '@/app/CompanyShell';
import { useLinkKey } from '@/hooks/useLinkKey';
import { askForOtherTimes, chooseInterviewTime, getBooking } from '@/services/api';
import { Button, Field, Note, Textarea, usePageTitle } from '@/ui';
import { dayLabel, localTimeZone, time } from '@/utils/dates';
import type { Booking } from '@/types';

export default function BookPage() {
    const key = useLinkKey();
    const booking = useQuery({
        queryKey: ['booking', key],
        queryFn: () => getBooking(key),
    });
    usePageTitle('Choose an interview time');
    return (
        <CompanyShell company={booking.data?.company} brand={booking.data?.brand} narrow>
            {booking.data ? (
                <Choose bookingKey={key} booking={booking.data} />
            ) : (
                <CompanyState
                    error={booking.error}
                    gone={{
                        title: 'This link does not work any more',
                        text: 'Reply to the email you got and ask for a new one.',
                    }}
                    onRetry={() => void booking.refetch()}
                />
            )}
        </CompanyShell>
    );
}

function Choose({ bookingKey, booking }: { bookingKey: string; booking: Booking }) {
    const [chosen, setChosen] = useState('');
    const [asking, setAsking] = useState(false);
    // Any change reloads the page data, so the booked state comes from the server.
    const book = useMutation({
        mutationFn: () => chooseInterviewTime(bookingKey, chosen),
        meta: { quiet: true },
    });
    const first = booking.candidateName.split(' ')[0];
    const length = `${booking.durationMinutes} minutes`;

    if (booking.state === 'planned' && booking.scheduledAt) {
        return (
            <div className="stack stack--24">
                <h1>Your interview is planned</h1>
                <section className="panel panel__body stack">
                    <p className="figure">
                        {dayLabel(booking.scheduledAt)}, {time(booking.scheduledAt)}
                    </p>
                    <p>
                        {booking.role}, {length}. Times are in {zoneName()}.
                    </p>
                    {booking.location && <Place location={booking.location} />}
                </section>
                {book.data &&
                    (book.data.invited ? (
                        <Note tone="good">
                            We sent you an email with a calendar file for this time.
                        </Note>
                    ) : (
                        <Note>Write this time down. {booking.company} will send the details.</Note>
                    ))}
                <p className="muted">
                    Need to change it? Reply to the email from {booking.company}.
                </p>
            </div>
        );
    }
    if (booking.state === 'closed') {
        return (
            <div className="stack">
                <h1>This interview is not open for booking</h1>
                <p className="lead">
                    It was cancelled or already held. Ask {booking.company} if you are not sure.
                </p>
            </div>
        );
    }

    const days = new Map<string, string[]>();
    booking.times.forEach((moment) => {
        const day = dayLabel(moment);
        days.set(day, [...(days.get(day) ?? []), moment]);
    });
    const none = booking.times.length === 0;
    return (
        <div className="stack stack--24">
            <header className="stack stack--8">
                <h1>Choose your interview time</h1>
                <p className="lead">
                    Hello {first}. {booking.company} would like to talk with you about{' '}
                    {booking.role}. It takes {length}.
                </p>
            </header>
            {booking.noteSent && (
                <Note tone="good">
                    {booking.company} has your message and will suggest other times.
                </Note>
            )}
            {none ? (
                !booking.noteSent && (
                    <Note tone="warn">
                        None of the suggested times are free any more. Tell {booking.company} when
                        you can talk.
                    </Note>
                )
            ) : (
                <form
                    className="stack"
                    onSubmit={(event) => {
                        event.preventDefault();
                        if (chosen) book.mutate();
                    }}
                >
                    <p className="muted">Times are in {zoneName()}.</p>
                    {[...days].map(([day, times]) => (
                        <fieldset key={day} className="slots">
                            <legend>{day}</legend>
                            <div className="row row--wrap">
                                {times.map((moment) => (
                                    <label key={moment} className="slot">
                                        <input
                                            type="radio"
                                            name="time"
                                            value={moment}
                                            checked={chosen === moment}
                                            onChange={() => setChosen(moment)}
                                        />
                                        <span>{time(moment)}</span>
                                    </label>
                                ))}
                            </div>
                        </fieldset>
                    ))}
                    {book.error && <Note tone="danger">{book.error.message}</Note>}
                    <Button
                        type="submit"
                        variant="primary"
                        size="lg"
                        block
                        busy={book.isPending}
                        disabled={!chosen}
                    >
                        {chosen ? `Book ${dayLabel(chosen)}, ${time(chosen)}` : 'Choose a time'}
                    </Button>
                </form>
            )}
            {asking || (none && !booking.noteSent) ? (
                <OtherTimes bookingKey={bookingKey} onSent={() => setAsking(false)} />
            ) : (
                <div>
                    <Button variant="quiet" onClick={() => setAsking(true)}>
                        None of these work for me
                    </Button>
                </div>
            )}
        </div>
    );
}

function OtherTimes({ bookingKey, onSent }: { bookingKey: string; onSent: () => void }) {
    const [note, setNote] = useState('');
    const send = useMutation({
        mutationFn: () => askForOtherTimes(bookingKey, note.trim()),
        meta: { quiet: true },
        onSuccess: onSent,
    });
    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (note.trim().length >= 3) send.mutate();
    };
    return (
        <form className="panel panel__body stack" onSubmit={submit}>
            <Field label="When can you talk?" hint={`Your time zone is ${zoneName()}.`}>
                <Textarea
                    rows={4}
                    maxLength={1000}
                    placeholder="For example: weekdays after 4 pm"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                />
            </Field>
            {send.error && <Note tone="danger">{send.error.message}</Note>}
            <div className="form-actions">
                <Button type="submit" busy={send.isPending} disabled={note.trim().length < 3}>
                    Send
                </Button>
            </div>
        </form>
    );
}

const zoneName = () => `${localTimeZone().replace(/_/g, ' ')} time`;

const Place = ({ location }: { location: string }) =>
    /^https?:\/\//i.test(location) ? (
        <p>
            Join here:{' '}
            <a href={location} target="_blank" rel="noreferrer">
                {location}
            </a>
        </p>
    ) : (
        <p>Where: {location}</p>
    );
