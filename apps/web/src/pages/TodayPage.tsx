import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { getJobs, getMembers, getToday } from '@/services/api';
import { ButtonLink, Empty, Loaded, PageHead, Panel, Pill, Score } from '@/ui';
import { dayLabel, shortDate, time, timeAgo } from '@/utils/dates';
import type { Interview, TodayData, TodayGroup } from '@/types';

export default function TodayPage() {
    const { user, isInterviewer, canEdit } = useAuth();
    const today = useQuery({ queryKey: ['today'], queryFn: getToday, refetchInterval: 60_000 });
    const firstName = user?.name.split(' ')[0];

    return (
        <>
            <PageHead title="Today">
                <p>{firstName ? `${firstName}, here is what needs you.` : 'What needs you.'}</p>
            </PageHead>
            <Loaded query={today}>
                {(data) =>
                    canEdit && data.setup && data.setup.candidates === 0 ? (
                        <Setup roles={data.setup.roles} />
                    ) : (
                        <div className="split">
                            <WorkList data={data} />
                            <Panel title="Interviews this week" flush>
                                {data.interviews.length === 0 ? (
                                    <Empty compact title="No interviews in the next 7 days">
                                        {isInterviewer
                                            ? 'Interviews show here when a recruiter adds you to one.'
                                            : 'Plan one from a candidate’s page.'}
                                    </Empty>
                                ) : (
                                    <Agenda interviews={data.interviews} />
                                )}
                            </Panel>
                        </div>
                    )
                }
            </Loaded>
        </>
    );
}

function Agenda({ interviews }: { interviews: Interview[] }) {
    return (
        <ul className="list">
            {interviews.map((item, index) => {
                const day = dayLabel(item.scheduledAt!);
                const newDay = index === 0 || day !== dayLabel(interviews[index - 1].scheduledAt!);
                return (
                    <li key={item._id}>
                        {newDay && <h3 className="list__day">{day}</h3>}
                        <Link className="list__row" to={`/interviews/${item._id}`}>
                            <span className="strong list__time">{time(item.scheduledAt!)}</span>
                            <span className="grow">
                                <span className="strong">{item.candidateName ?? item.title}</span>
                                <span className="caption block">{item.jobTitle}</span>
                            </span>
                            {item.inviteOutdated ? (
                                <Pill tone="warn">Send new time</Pill>
                            ) : (
                                !item.inviteSentAt && <Pill>Not invited</Pill>
                            )}
                        </Link>
                    </li>
                );
            })}
        </ul>
    );
}

function WorkList({ data }: { data: TodayData }) {
    const { isInterviewer } = useAuth();
    const jobs = useQuery({
        queryKey: ['jobs'],
        queryFn: () => getJobs(),
        enabled: !isInterviewer,
    });
    const role = (id: string) => jobs.data?.find((job) => job._id === id)?.title;

    const people = (
        group: TodayGroup | undefined,
        title: string,
        tab: string,
        detail: (person: TodayGroup['items'][number]) => ReactNode,
        all?: string,
    ) =>
        group &&
        group.total > 0 && (
            <Group key={title} title={title} count={group.total} all={all}>
                {group.items.slice(0, 5).map((person) => (
                    <li key={person._id}>
                        <Link className="list__row" to={`/candidates/${person._id}${tab}`}>
                            <span className="grow">
                                <span className="strong">{person.name}</span>
                                <span className="caption block">{role(person.jobId)}</span>
                            </span>
                            {detail(person)}
                        </Link>
                    </li>
                ))}
            </Group>
        );
    const activity = (person: TodayGroup['items'][number]) => (
        <span className="caption">{timeAgo(person.lastActivityAt ?? person.createdAt)}</span>
    );

    const groups = [
        data.reviews.length > 0 && (
            <Group key="reviews" title="Reviews waiting for you" count={data.reviews.length}>
                {data.reviews.map((review) => (
                    <li key={review._id}>
                        <Link
                            className="list__row"
                            to={
                                review.resourceType === 'interview'
                                    ? `/interviews/${review.resourceId}?tab=team`
                                    : `/candidates/${review.resourceId}?tab=notes`
                            }
                        >
                            <span className="grow">{review.note || 'Review requested'}</span>
                            {review.dueAt && (
                                <span className="caption">Due {shortDate(review.dueAt)}</span>
                            )}
                        </Link>
                    </li>
                ))}
            </Group>
        ),
        people(
            data.replied,
            'Replied, waiting for your answer',
            '?tab=conversation',
            activity,
            '/candidates?status=responded,interested',
        ),
        data.toReview.length > 0 && (
            <Group key="analysis" title="Interviews ready to review" count={data.toReview.length}>
                {data.toReview.map((item) => (
                    <li key={item._id}>
                        <Link className="list__row" to={`/interviews/${item._id}`}>
                            <span className="grow">
                                <span className="strong">{item.candidateName ?? item.title}</span>
                                <span className="caption block">{item.jobTitle}</span>
                            </span>
                        </Link>
                    </li>
                ))}
            </Group>
        ),
        people(data.toSend, 'Drafts to check and send', '?tab=conversation', activity),
        people(
            data.toContact,
            'Strong matches not contacted yet',
            '?tab=conversation',
            (person) => <Score value={person.score?.value} />,
            '/candidates?status=scored&minScore=70',
        ),
        people(data.waiting, 'No reply for 5 days or more', '?tab=conversation', activity),
    ].filter(Boolean);

    if (groups.length === 0) {
        return (
            <Panel>
                <Empty
                    title="Nothing is waiting for you"
                    action={
                        !isInterviewer && <ButtonLink to="/candidates">See candidates</ButtonLink>
                    }
                >
                    Replies, drafts and reviews show up here when they need you.
                </Empty>
            </Panel>
        );
    }
    return <div className="stack">{groups}</div>;
}

function Group({
    title,
    count,
    all,
    children,
}: {
    title: string;
    count: number;
    all?: string;
    children: ReactNode;
}) {
    return (
        <Panel
            flush
            title={
                <>
                    {title} <span className="count">{count}</span>
                </>
            }
            actions={
                all &&
                count > 5 && (
                    <Link className="small" to={all}>
                        See all
                    </Link>
                )
            }
        >
            <ul className="list">{children}</ul>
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
