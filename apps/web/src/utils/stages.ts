import { daysSince } from './dates';
import type { Candidate, CandidateStatus } from '@/types';

type Tone = 'good' | 'info' | 'warn' | 'danger';

/** One definition of candidate stages, so every page shows the same name and colour. */
export const STAGES: ReadonlyArray<{ key: CandidateStatus; label: string; tone?: Tone }> = [
    { key: 'new', label: 'New' },
    { key: 'scored', label: 'Scored' },
    { key: 'contacted', label: 'Contacted', tone: 'info' },
    { key: 'responded', label: 'Replied', tone: 'warn' },
    { key: 'interested', label: 'Interested', tone: 'warn' },
    { key: 'scheduling', label: 'Interviewing', tone: 'info' },
    { key: 'hired', label: 'Hired', tone: 'good' },
    { key: 'not_interested', label: 'Not interested', tone: 'danger' },
    { key: 'rejected', label: 'Rejected', tone: 'danger' },
];

/** Sourced and new are the same stage to a recruiter. */
export function normalizeStage(status: CandidateStatus): CandidateStatus {
    return status === 'sourced' ? 'new' : status;
}

/** Days in a stage where someone still has to act. Short waits are normal, so those give nothing. */
export function longWait(
    person: Pick<Candidate, 'status' | 'stageSince' | 'lastActivityAt' | 'createdAt'>,
): number | null {
    if (['hired', 'rejected', 'not_interested'].includes(person.status)) return null;
    const days = daysSince(person.stageSince ?? person.lastActivityAt ?? person.createdAt);
    return days >= 7 ? days : null;
}

const find = (status: CandidateStatus) =>
    STAGES.find((stage) => stage.key === normalizeStage(status));

export const stageLabel = (status: CandidateStatus) => find(status)?.label ?? status;
export const stageTone = (status: CandidateStatus) => find(status)?.tone;

/** Filter value the API understands for a stage. */
export const stageFilter = (status: string) => (status === 'new' ? 'new,sourced' : status);
