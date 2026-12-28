import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
    ArrowRight,
    BriefcaseBusiness,
    Check,
    ChevronRight,
    Clock,
    Mail,
    MessageSquare,
    Plus,
    Star,
    UserCheck,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { needsYou, useToday } from '@/hooks/useToday';
import { StepsBar } from '@/features/StepsBar';
import { getMembers } from '@/services/api';
import { Avatar, ButtonLink, Empty, Loaded, PageHead, Panel, Pill, Score } from '@/ui';
import { dayLabel, longDay, shortDate, time, timeAgo, weekday } from '@/utils/dates';
import type { Interview, Review, TodayData, TodayGroup, TodayRole } from '@/types';

const SHORT = 3;

export default function TodayPage() {
    const { user, isInterviewer, canEdit } = useAuth();
    const today = useToday();
    const waiting = today.data ? needsYou(today.data) : 0;
    const starting = canEdit && today.data?.setup?.candidates === 0;

    return (
        <>
            <PageHead
                title={`${greeting()}${user ? `, ${user.name.split(' ')[0]}` : ''}`}
                documentTitle="Today"
                actions={
                    canEdit &&
                    !starting && (
                        <div className="row not-phone">
                            <ButtonLink to="/jobs?new=1" icon={<BriefcaseBusiness size={16} />}>
                                New role
                            </ButtonLink>
                            <ButtonLink
                                to="/candidates?add=1"
                                variant="primary"
                                icon={<Plus size={16} />}
                            >
                                Add candidates
                            </ButtonLink>
                        </div>
                    )
                }
            >
                <p>
                    {longDay(new Date())}.
                    {waiting > 0 &&
                        ` ${waiting} ${waiting === 1 ? 'thing needs' : 'things need'} you.`}
                </p>
            </PageHead>
            <Loaded query={today}>
                {(data) =>
                    starting ? (
                        <Setup roles={data.setup!.roles} />
                    ) : (
                        <>
                            {!isInterviewer && <Figures data={data} />}
                            <div className="split today">
                                <div className="today__col">
                                    <Answers data={data} />
                                    <ToReview data={data} />
                                    <AlsoWaiting data={data} />
                                    <AllDone data={data} />
                                </div>
                                <div className="today__col">
                                    <Week interviews={data.interviews} />
                                    {data.roles && data.roles.total > 0 && (
                                        <OpenRoles {...data.roles} />
                                    )}
                                </div>
                            </div>
                        </>
                    )
                }
            </Loaded>
        </>
    );
}

function greeting() {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    return hour < 18 ? 'Good afternoon' : 'Good evening';
}

/** Four numbers, each a way to the people behind it. */
function Figures({ data }: { data: TodayData }) {
    const oldest = data.replied?.items[0]?.repliedAt;
    const figures = [
        {
            value: data.replied?.total ?? 0,
            label: 'Need an answer',
            note: oldest ? `Oldest: ${timeAgo(oldest)}` : 'Nobody is waiting',
            to: '#answers',
        },
        {
            value: data.toReviewTotal,
            label: 'Interviews to review',
            note: 'In all your roles',
            to: '#review',
        },
        {
            value: data.newApplications ?? 0,
            label: 'New applications',
            note: 'In the last 24 hours',
            to: '/candidates?applied=1&sort=recent',
        },
        {
            value: data.waitingLong ?? 0,
            label: 'Waiting too long',
            note: '7 days or more in one stage',
            to: '/candidates?waiting=7',
            warn: true,
        },
    ];
    return (
        <ul className="figures">
            {figures.map(({ value, label, note, to, warn }) => {
                const content = (
                    <>
                        <span className={`figures__value ${warn ? 'figures__value--warn' : ''}`}>
                            {value}
                        </span>
                        <span>
                            <span className="strong block">{label}</span>
                            <span className="caption not-phone">{note}</span>
                        </span>
                    </>
                );
                return (
                    <li key={label}>
                        {value === 0 ? (
                            <span className="figures__item figures__item--none">{content}</span>
                        ) : to.startsWith('#') ? (
                            <a className="figures__item" href={to}>
                                {content}
                            </a>
                        ) : (
                            <Link className="figures__item" to={to}>
                                {content}
                            </Link>
                        )}
                    </li>
                );
            })}
        </ul>
    );
}

/** The first few rows, and the rest on request. */
function ShortList<T>({
    items,
    total = items.length,
    short = SHORT,
    children,
}: {
    items: T[];
    total?: number;
    short?: number;
    children: (item: T) => ReactNode;
}) {
    const [all, setAll] = useState(false);
    return (
        <>
            <ul className="list">{(all ? items : items.slice(0, short)).map(children)}</ul>
            {items.length > short && (
                <button
                    type="button"
                    className="more-btn"
                    aria-expanded={all}
                    onClick={() => setAll(!all)}
                >
                    {all
                        ? 'Show less'
                        : items.length < total
                          ? `Show ${items.length} of ${total}`
                          : `Show all ${total}`}
                </button>
            )}
        </>
    );
}

const Titled = ({ title, count }: { title: string; count: number }) => (
    <>
        {title} <span className="count">{count}</span>
    </>
);

function Answers({ data: { replied } }: { data: TodayData }) {
    if (!replied?.total) return null;
    return (
        <Panel
            id="answers"
            className="today__answers"
            flush
            title={<Titled title="Waiting for your answer" count={replied.total} />}
        >
            <ShortList items={replied.items} total={replied.total}>
                {(person) => (
                    <li key={person._id} className="person">
                        <Avatar name={person.name} />
                        <div className="person__text">
                            <Link className="person__name" to={`/candidates/${person._id}`}>
                                {person.name}
                            </Link>
                            <span className="caption">{person.jobTitle}</span>
                            <span className="caption only-phone">{timeAgo(person.repliedAt)}</span>
                            {person.reply && <q className="person__quote">{person.reply}</q>}
                        </div>
                        <span className="caption not-phone">{timeAgo(person.repliedAt)}</span>
                        <ButtonLink
                            to={`/candidates/${person._id}?tab=conversation`}
                            variant="primary"
                            icon={<MessageSquare size={16} className="not-phone" aria-hidden />}
                            aria-label={`Reply to ${person.name}`}
                        >
                            Reply
                        </ButtonLink>
                    </li>
                )}
            </ShortList>
        </Panel>
    );
}

function ToReview({ data }: { data: TodayData }) {
    if (!data.toReviewTotal) return null;
    return (
        <Panel
            id="review"
            flush
            title={<Titled title="Interviews to review" count={data.toReviewTotal} />}
        >
            <ShortList items={data.toReview} total={data.toReviewTotal}>
                {(item) => (
                    <li key={item._id} className="person">
                        <Avatar name={item.candidateName ?? item.title} />
                        <div className="person__text">
                            <Link className="person__name" to={`/interviews/${item._id}`}>
                                {item.candidateName ?? item.title}
                            </Link>
                            <span className="caption">{item.jobTitle}</span>
                        </div>
                        {item.candidateScore != null && (
                            <span title="Match with the role">
                                <Score value={item.candidateScore} />
                            </span>
                        )}
                        <ButtonLink
                            to={`/interviews/${item._id}`}
                            aria-label={`Review the interview with ${item.candidateName ?? item.title}`}
                        >
                            Review
                        </ButtonLink>
                    </li>
                )}
            </ShortList>
        </Panel>
    );
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Smaller things, one line each. A line opens to show who it is about. */
function AlsoWaiting({ data }: { data: TodayData }) {
    const people = (
        group: TodayGroup | undefined,
        icon: ReactNode,
        text: (count: number) => string,
        detail: (person: TodayGroup['items'][number]) => ReactNode,
    ) =>
        group &&
        group.total > 0 && (
            <Line key={text(2)} icon={icon} text={text(group.total)}>
                {group.items.map((person) => (
                    <li key={person._id}>
                        <Link
                            className="list__row"
                            to={`/candidates/${person._id}?tab=conversation`}
                        >
                            <span className="grow">
                                <span className="strong">{person.name}</span>
                                <span className="caption block">{person.jobTitle}</span>
                            </span>
                            {detail(person)}
                        </Link>
                    </li>
                ))}
                {group.items.length < group.total && (
                    <li className="list__row caption">
                        And {group.total - group.items.length} more
                    </li>
                )}
            </Line>
        );
    const activity = (person: TodayGroup['items'][number]) => (
        <span className="caption">{timeAgo(person.lastActivityAt ?? person.createdAt)}</span>
    );
    const lines = [
        data.reviews.length > 0 && (
            <Line
                key="reviews"
                icon={<UserCheck size={18} />}
                text={`${plural(data.reviews.length, 'review', 'reviews')} a teammate asked you for`}
            >
                {data.reviews.map((review) => (
                    <ReviewRow key={review._id} review={review} />
                ))}
            </Line>
        ),
        people(
            data.toSend,
            <Mail size={18} />,
            (count) => `${plural(count, 'message', 'messages')} ready to send`,
            activity,
        ),
        people(
            data.toContact,
            <Star size={18} />,
            (count) => `${plural(count, 'strong match', 'strong matches')} not contacted yet`,
            (person) => <Score value={person.score?.value} />,
        ),
        people(
            data.waiting,
            <Clock size={18} />,
            (count) => `${plural(count, 'person', 'people')} with no reply for 5 days`,
            activity,
        ),
    ].filter(Boolean);
    if (lines.length === 0) return null;
    return (
        <Panel title="Also waiting" flush>
            <div className="list">{lines}</div>
        </Panel>
    );
}

const Line = ({ icon, text, children }: { icon: ReactNode; text: string; children: ReactNode }) => (
    <details className="fold">
        <summary className="list__row">
            <span className="fold__icon" aria-hidden>
                {icon}
            </span>
            <span className="grow">{text}</span>
            <ChevronRight size={16} className="fold__arrow" aria-hidden />
        </summary>
        <ul className="list list--top">{children}</ul>
    </details>
);

const ReviewRow = ({ review }: { review: Review }) => (
    <li>
        <Link
            className="list__row"
            to={
                review.resourceType === 'interview'
                    ? `/interviews/${review.resourceId}?tab=team`
                    : `/candidates/${review.resourceId}?tab=notes`
            }
        >
            <span className="grow">{review.note || 'Review requested'}</span>
            {review.dueAt && <span className="caption">Due {shortDate(review.dueAt)}</span>}
        </Link>
    </li>
);

function AllDone({ data }: { data: TodayData }) {
    const { isInterviewer } = useAuth();
    const count =
        needsYou(data) +
        data.reviews.length +
        (data.toSend?.total ?? 0) +
        (data.toContact?.total ?? 0) +
        (data.waiting?.total ?? 0);
    if (count > 0) return null;
    return (
        <Panel>
            <Empty
                title="Nothing is waiting for you"
                action={!isInterviewer && <ButtonLink to="/candidates">See candidates</ButtonLink>}
            >
                Replies, drafts and reviews show up here when they need you.
            </Empty>
        </Panel>
    );
}

function Week({ interviews }: { interviews: Interview[] }) {
    const { isInterviewer } = useAuth();
    const now = new Date();
    const days = Array.from({ length: 7 }, (_, index) => {
        const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + index);
        return {
            day,
            count: interviews.filter(
                (item) => new Date(item.scheduledAt!).toDateString() === day.toDateString(),
            ).length,
        };
    });
    return (
        <Panel
            className="today__week"
            title="Next 7 days"
            flush
            actions={
                interviews.length > 0 && (
                    <span className="caption">
                        {plural(interviews.length, 'interview', 'interviews')}
                    </span>
                )
            }
        >
            <ol className="week">
                {days.map(({ day, count }, index) => (
                    <li
                        key={day.getTime()}
                        className={index === 0 ? 'week__today' : count ? 'week__busy' : ''}
                    >
                        <span>{weekday(day)}</span>
                        <b>{day.getDate()}</b>
                        <span aria-hidden>{count || ''}</span>
                        <span className="sr-only">{plural(count, 'interview', 'interviews')}</span>
                    </li>
                ))}
            </ol>
            {interviews.length === 0 ? (
                <div className="list--top">
                    <Empty compact title="No interviews in the next 7 days">
                        {isInterviewer
                            ? 'Interviews show here when a recruiter adds you to one.'
                            : 'Plan one from a candidate’s page.'}
                    </Empty>
                </div>
            ) : (
                <div className="list--top">
                    <ShortList items={interviews} short={5}>
                        {(item) => (
                            <li key={item._id}>
                                <Link className="list__row" to={`/interviews/${item._id}`}>
                                    <span className="list__time">
                                        <span className="strong">{time(item.scheduledAt!)}</span>
                                        <span className="caption block">
                                            {dayLabel(item.scheduledAt!, 'short')}
                                        </span>
                                    </span>
                                    <span className="grow">
                                        <span className="strong">
                                            {item.candidateName ?? item.title}
                                        </span>
                                        <span className="caption block">{item.jobTitle}</span>
                                    </span>
                                    <InvitePill interview={item} />
                                </Link>
                            </li>
                        )}
                    </ShortList>
                </div>
            )}
        </Panel>
    );
}

function InvitePill({ interview }: { interview: Interview }) {
    if (interview.inviteOutdated) return <Pill tone="warn">Send new time</Pill>;
    return interview.inviteSentAt ? (
        <Pill tone="good">Invited</Pill>
    ) : (
        <Pill tone="warn">Not invited</Pill>
    );
}

function OpenRoles({ items, total }: { items: TodayRole[]; total: number }) {
    return (
        <Panel
            title="Open roles"
            flush
            actions={
                <Link className="small strong quiet-link" to="/jobs">
                    {total > items.length ? `All ${total} roles` : 'All roles'}
                </Link>
            }
        >
            <ul className="list">
                {items.map((role) => (
                    <li key={role._id} className="role-line">
                        <div className="row row--between">
                            <Link className="person__name" to={`/jobs/${role._id}`}>
                                {role.title}
                            </Link>
                            <span className="caption">
                                {plural(role.people, 'person', 'people')}
                            </span>
                        </div>
                        {role.people > 0 && <StepsBar steps={role.steps} />}
                        {role.waitingLong > 0 && (
                            <Link
                                className="small warn-text quiet-link"
                                to={`/jobs/${role._id}?waiting=1`}
                            >
                                {role.waitingLong === 1
                                    ? '1 person has waited 7 days or more'
                                    : `${role.waitingLong} people have waited 7 days or more`}
                            </Link>
                        )}
                    </li>
                ))}
            </ul>
        </Panel>
    );
}

/** First steps for a new workspace, instead of a page full of zeros. */
function Setup({ roles }: { roles: number }) {
    const { canManage } = useAuth();
    const members = useQuery({ queryKey: ['members'], queryFn: getMembers, enabled: canManage });
    const steps = [
        {
            title: 'Create your first role',
            text: 'Say what you are hiring for. The requirements become the scorecard.',
            done: roles > 0,
            to: '/jobs?new=1',
            action: 'Create role',
        },
        {
            title: 'Add candidates',
            text: 'Upload a resume, import a CSV file or type the details.',
            done: false,
            to: roles > 0 ? '/candidates?add=1' : undefined,
            action: 'Add candidates',
        },
        ...(canManage
            ? [
                  {
                      title: 'Invite your team',
                      text: 'Interviewers only see the interviews they are part of.',
                      done: (members.data?.length ?? 1) > 1,
                      to: '/settings/members',
                      action: 'Invite',
                  },
              ]
            : []),
    ];
    const current = steps.findIndex((step) => !step.done);
    return (
        <Panel title="Set up your workspace" flush className="setup">
            <ol className="list">
                {steps.map((step, index) => (
                    <li key={step.title} className="list__row">
                        <span className={`step ${step.done ? 'step--done' : ''}`}>
                            {step.done ? <Check size={16} aria-label="Done" /> : index + 1}
                        </span>
                        <span className="grow">
                            <span className="strong">{step.title}</span>
                            <span className="muted block">{step.text}</span>
                        </span>
                        {!step.done && step.to && (
                            <ButtonLink
                                to={step.to}
                                variant={index === current ? 'primary' : 'secondary'}
                            >
                                {step.action} <ArrowRight size={16} aria-hidden />
                            </ButtonLink>
                        )}
                    </li>
                ))}
            </ol>
        </Panel>
    );
}
