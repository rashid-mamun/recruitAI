import { useState, type ReactNode } from 'react';
import {
    BarChart3,
    CalendarDays,
    CalendarX,
    Check,
    FileText,
    Mail,
    MailX,
    MessageSquare,
    MoveRight,
    Plus,
    StickyNote,
    X,
} from 'lucide-react';
import { Button, Panel, type Tone } from '@/ui';
import { dateTime, soon } from '@/utils/dates';
import { sourceLabel } from '@/utils/sources';
import { stageLabel } from '@/utils/stages';
import type { CandidateTimeline, TimelineEvent } from '@/types';

const SHORT = 8;
const quote = (text?: string) => text && <q>{text}</q>;
const outOf = (score?: number) => score != null && `${Math.round(score)} out of 100`;

type Line = { icon: ReactNode; tone?: Tone; title: string; text?: ReactNode };

function describe(event: TimelineEvent, first: string): Line {
    const { text, by, when } = event;
    const about = [text, when && soonOrDate(when)].filter(Boolean).join(', ');
    switch (event.kind) {
        case 'applied':
            return { icon: <Plus />, title: 'Applied on the careers page' };
        case 'added':
            return { icon: <Plus />, title: 'Added', text: text && sourceLabel(text) };
        case 'match':
            return {
                icon: <BarChart3 />,
                tone: event.byAi ? 'ai' : undefined,
                title: `Match ${Math.round(event.score ?? 0)} from the resume`,
                text: event.byAi ? 'Written by AI' : 'From matching keywords',
            };
        case 'message':
            return { icon: <Mail />, tone: 'info', title: 'Message sent' };
        case 'reply':
            return {
                icon: <MessageSquare />,
                tone: 'good',
                title: `${first} replied`,
                text: quote(text),
            };
        case 'email':
            return { icon: <Mail />, tone: 'info', title: 'Email sent', text };
        case 'automatic_email':
            return { icon: <Mail />, title: 'Automatic email sent', text };
        case 'email_failed':
            return { icon: <MailX />, tone: 'danger', title: 'Email was not delivered', text };
        case 'stage':
            return { icon: <MoveRight />, title: `Moved to ${stageLabel(event.stage!)}` };
        case 'note':
            return {
                icon: <StickyNote />,
                tone: 'warn',
                title: by ? `Note from ${by}` : 'Note',
                text,
            };
        case 'interview_planned':
            return {
                icon: <CalendarDays />,
                tone: 'info',
                title: 'Interview planned',
                text: about,
            };
        case 'interview_held':
            return { icon: <CalendarDays />, tone: 'info', title: 'Interview held', text };
        case 'interview_cancelled':
            return { icon: <CalendarX />, tone: 'danger', title: 'Interview cancelled', text };
        case 'scorecard':
            return {
                icon: <BarChart3 />,
                title: 'Scorecard filled in',
                text: [outOf(event.score), 'not checked yet'].filter(Boolean).join(', '),
            };
        case 'scorecard_checked':
            return {
                icon: <Check />,
                tone: 'good',
                title: 'Scorecard checked by a person',
                text: outOf(event.score),
            };
        case 'offer_sent':
            return { icon: <FileText />, tone: 'info', title: 'Offer sent', text };
        case 'offer_accepted':
            return { icon: <Check />, tone: 'good', title: `${first} accepted the offer`, text };
        case 'offer_declined':
            return { icon: <X />, tone: 'danger', title: `${first} declined the offer`, text };
        case 'offer_withdrawn':
            return { icon: <X />, title: 'Offer taken back', text };
    }
}

const soonOrDate = (when: string) =>
    new Date(when).getTime() > Date.now() ? soon(when) : dateTime(when);

/** Everything that happened with one person, newest first. */
export function Timeline({
    timeline,
    name,
    onNote,
}: {
    timeline: CandidateTimeline;
    name: string;
    onNote?: () => void;
}) {
    const [all, setAll] = useState(false);
    const { events } = timeline;
    const first = name.split(' ')[0];
    return (
        <Panel
            title="What happened"
            flush
            actions={
                onNote && (
                    <Button variant="link" icon={<Plus size={16} />} onClick={onNote}>
                        Add a note
                    </Button>
                )
            }
        >
            <ol className="timeline">
                {(all ? events : events.slice(0, SHORT)).map((event) => {
                    const line = describe(event, first);
                    return (
                        <li key={event.id}>
                            <span
                                className={`timeline__icon ${line.tone ? `pill--${line.tone}` : ''}`}
                                aria-hidden
                            >
                                {line.icon}
                            </span>
                            <div className="timeline__text">
                                <span className="timeline__title">{line.title}</span>
                                <time className="caption" dateTime={event.at}>
                                    {dateTime(event.at)}
                                </time>
                                {line.text && <p className="muted">{line.text}</p>}
                            </div>
                        </li>
                    );
                })}
            </ol>
            {events.length > SHORT && (
                <button
                    type="button"
                    className="more-btn"
                    aria-expanded={all}
                    onClick={() => setAll(!all)}
                >
                    {all ? 'Show less' : `Show all ${events.length}`}
                </button>
            )}
        </Panel>
    );
}
