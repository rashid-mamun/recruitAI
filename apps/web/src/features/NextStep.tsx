import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, FileText, Mail, MessageSquare } from 'lucide-react';
import { getInterviews, getOffers } from '@/services/api';
import { Button, ButtonLink } from '@/ui';
import { soon, timeAgo } from '@/utils/dates';
import { ReplyDialog } from './Conversation';
import { InterviewForm } from './InterviewForm';
import type { Candidate, CandidateTimeline, Interview, Offer } from '@/types';

type Tab = 'conversation' | 'offer';

interface Step {
    title: string;
    text?: ReactNode;
    actions: ReactNode;
}

/** The one thing to do now for this person, with the buttons for it. */
export function NextStep({
    person,
    timeline,
    onTab,
}: {
    person: Candidate;
    timeline: CandidateTimeline;
    onTab: (tab: Tab) => void;
}) {
    const [open, setOpen] = useState<'reply' | 'interview'>();
    const interviews = useQuery({
        queryKey: ['interviews', { candidateId: person._id }],
        queryFn: () => getInterviews({ candidateId: person._id, limit: 100 }),
    });
    const offers = useQuery({
        queryKey: ['offers', person._id],
        queryFn: () => getOffers(person._id),
    });
    if (interviews.isPending || offers.isPending) return null;

    const button = (text: string, icon: ReactNode, run: () => void, quiet = false) => (
        <Button className={quiet ? 'btn--on-deep' : 'btn--light'} icon={icon} onClick={run}>
            {text}
        </Button>
    );
    const step = nextStep({
        person,
        timeline,
        interviews: interviews.data?.data ?? [],
        offer: offers.data?.find((offer) => ['draft', 'open'].includes(offer.status)),
        write: (text = 'Write', quiet) =>
            button(text, <Mail size={16} />, () => onTab('conversation'), quiet),
        reply: () => button('Reply', <MessageSquare size={16} />, () => onTab('conversation')),
        log: () => button('Log a reply', <MessageSquare size={16} />, () => setOpen('reply')),
        plan: (quiet = true) =>
            button('Plan interview', <CalendarDays size={16} />, () => setOpen('interview'), quiet),
        makeOffer: (text = 'Make an offer') =>
            button(text, <FileText size={16} />, () => onTab('offer')),
        see: (interview, text) => (
            <ButtonLink className="btn--light" to={`/interviews/${interview._id}`}>
                {text}
            </ButtonLink>
        ),
    });
    if (!step) return null;
    return (
        <section className="next-step" aria-label="Next step">
            <div className="next-step__text">
                <h2>Next: {step.title}</h2>
                {step.text && <p>{step.text}</p>}
            </div>
            <div className="next-step__actions">{step.actions}</div>
            {open === 'reply' && <ReplyDialog person={person} onClose={() => setOpen(undefined)} />}
            {open === 'interview' && (
                <InterviewForm person={person} onClose={() => setOpen(undefined)} />
            )}
        </section>
    );
}

interface Facts {
    person: Candidate;
    timeline: CandidateTimeline;
    interviews: Interview[];
    offer?: Offer;
    write: (text?: string, quiet?: boolean) => ReactNode;
    reply: () => ReactNode;
    log: () => ReactNode;
    plan: (quiet?: boolean) => ReactNode;
    makeOffer: (text?: string) => ReactNode;
    see: (interview: Interview, text: string) => ReactNode;
}

function nextStep(facts: Facts): Step | null {
    const { person, timeline, interviews, offer } = facts;
    const { write, reply, log, plan, makeOffer, see } = facts;
    const first = person.name.split(' ')[0];
    const last = (...kinds: string[]) =>
        timeline.events.find((event) => kinds.includes(event.kind));
    const wrote = last('message', 'email');
    const answer = last('reply');

    if (['hired', 'rejected', 'not_interested'].includes(person.status)) return null;

    const askFirst: Step = {
        title: `answer ${first}`,
        text: answer && (
            <>
                Replied {timeAgo(answer.at)}: <q>{answer.text}</q>
            </>
        ),
        actions: (
            <>
                {reply()}
                {plan()}
            </>
        ),
    };
    // Someone who wrote to us comes before everything else.
    const waits = answer && !(wrote && wrote.at > answer.at);
    if (waits && ['responded', 'interested'].includes(person.status)) return askFirst;

    if (offer?.status === 'draft') {
        return {
            title: 'check the offer and send it',
            text: `The offer for ${offer.title} is still a draft.`,
            actions: makeOffer('Open the offer'),
        };
    }
    if (offer) {
        return {
            title: offer.expired ? 'the offer has run out' : `wait for ${first}’s answer`,
            text: offer.expired
                ? 'The last day to answer has passed.'
                : offer.sentAt && `The offer was sent ${timeAgo(offer.sentAt)}.`,
            actions: makeOffer('Open the offer'),
        };
    }

    const passed = (item: Interview) =>
        Boolean(item.scheduledAt) && new Date(item.scheduledAt!).getTime() < Date.now();
    const toReview = interviews.find((item) => item.status === 'analysis_ready');
    const planned = interviews
        .filter((item) => item.status === 'scheduled')
        .sort((a, b) => (a.scheduledAt ?? '').localeCompare(b.scheduledAt ?? ''));
    const coming = planned.find((item) => !passed(item));
    const over = planned.find(passed);
    const open = interviews.find((item) => item.status === 'draft');

    if (toReview) {
        return {
            title: `review the interview with ${first}`,
            text: `${toReview.title} is ready to read.`,
            actions: see(toReview, 'Review'),
        };
    }
    if (coming) {
        return {
            title: `interview on ${soon(coming.scheduledAt!)}`,
            text: coming.inviteOutdated
                ? `${first} does not know the new time yet.`
                : coming.inviteSentAt
                  ? `${first} has the invite.`
                  : `${first} has no invite yet.`,
            actions: see(coming, 'Open interview'),
        };
    }
    if (over) {
        return {
            title: 'write down how the interview went',
            text: `${over.title} was ${timeAgo(over.scheduledAt!)}.`,
            actions: see(over, 'Open interview'),
        };
    }
    if (open) {
        return {
            title: open.bookingNote
                ? `offer ${first} other times`
                : open.bookingSentAt
                  ? `${first} is choosing a time`
                  : 'set a time for the interview',
            text: open.bookingNote ? <q>{open.bookingNote}</q> : open.title,
            actions: see(open, 'Open interview'),
        };
    }

    switch (person.status) {
        case 'contacted':
            return {
                title: `wait for ${first}’s answer`,
                text: wrote ? `You wrote ${timeAgo(wrote.at)}.` : undefined,
                actions: (
                    <>
                        {log()}
                        {write('Write again', true)}
                    </>
                ),
            };
        case 'responded':
        case 'interested':
            if (answer && wrote && !waits) {
                return {
                    title: 'plan an interview',
                    text: `You answered ${timeAgo(wrote.at)}.`,
                    actions: (
                        <>
                            {plan(false)}
                            {write('Write again', true)}
                        </>
                    ),
                };
            }
            return askFirst;
        case 'scheduling':
            return interviews.some((item) => item.status !== 'cancelled')
                ? {
                      title: 'decide',
                      text: 'The interviews are done.',
                      actions: (
                          <>
                              {makeOffer()}
                              {plan()}
                          </>
                      ),
                  }
                : { title: 'plan the interview', actions: plan(false) };
        default:
            return {
                title: `write to ${first}`,
                text: person.appliedAt
                    ? `Applied ${timeAgo(person.appliedAt)}. Nobody has written back yet.`
                    : 'Nobody has written to them yet.',
                actions: (
                    <>
                        {write()}
                        {plan()}
                    </>
                ),
            };
    }
}
