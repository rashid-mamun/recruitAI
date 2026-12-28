import { Link } from 'react-router-dom';
import { Avatar, Pill, type Tone } from '@/ui';
import { dateTime, time } from '@/utils/dates';
import type { Interview, InterviewStatus } from '@/types';

const STATUS: Record<InterviewStatus, { label: string; tone?: Tone }> = {
    draft: { label: 'No time yet' },
    scheduled: { label: 'Planned', tone: 'info' },
    completed: { label: 'Held' },
    analyzing: { label: 'Being analysed', tone: 'ai' },
    analysis_ready: { label: 'Ready to review', tone: 'warn' },
    reviewed: { label: 'Reviewed', tone: 'good' },
    cancelled: { label: 'Cancelled', tone: 'danger' },
};

export function InterviewStatusPill({ interview }: { interview: Interview }) {
    if (interview.status === 'scheduled') {
        if (new Date(interview.scheduledAt ?? 0).getTime() < Date.now()) {
            return <Pill tone="warn">Time has passed</Pill>;
        }
        if (interview.inviteOutdated) return <Pill tone="warn">Send new time</Pill>;
        return interview.inviteSentAt ? (
            <Pill tone="good">Invited</Pill>
        ) : (
            <Pill tone="warn">Not invited</Pill>
        );
    }
    if (interview.status === 'draft' && interview.proposedTimes?.length) {
        if (interview.bookingNote) return <Pill tone="warn">Needs other times</Pill>;
        return interview.bookingSentAt ? (
            <Pill tone="info">Candidate is choosing</Pill>
        ) : (
            <Pill tone="warn">Send the times</Pill>
        );
    }
    const { label, tone } = STATUS[interview.status];
    return <Pill tone={tone}>{label}</Pill>;
}

export function InterviewRow({
    interview,
    onlyTime,
    hidePerson,
}: {
    interview: Interview;
    onlyTime?: boolean;
    hidePerson?: boolean;
}) {
    const names = [
        ...(interview.interviewers ?? []).map((item) => item.name),
        ...interview.interviewerNames,
    ];
    const when = interview.scheduledAt && (onlyTime ? time : dateTime)(interview.scheduledAt);
    return (
        <Link className="list__row interview-row" to={`/interviews/${interview._id}`}>
            {onlyTime && <span className="strong list__time">{when}</span>}
            {!hidePerson && interview.candidateName && <Avatar name={interview.candidateName} />}
            <span className="grow">
                <span className="strong">
                    {hidePerson ? interview.title : (interview.candidateName ?? interview.title)}
                </span>
                <span className="caption block">
                    {[
                        !hidePerson && interview.jobTitle,
                        !hidePerson && interview.title,
                        names.join(', '),
                    ]
                        .filter(Boolean)
                        .join(' · ')}
                </span>
                {!onlyTime && when && <span className="caption block">{when}</span>}
            </span>
            <InterviewStatusPill interview={interview} />
        </Link>
    );
}
