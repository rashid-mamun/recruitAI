import type { CandidateStatus } from '@/types';

/**
 * Background work and logged messages may only move a candidate forward.
 * These are the stages each of them is allowed to move a candidate out of;
 * anyone further along keeps the stage a person gave them.
 */
export const BEFORE_SCORED: CandidateStatus[] = ['new', 'sourced'];
export const BEFORE_CONTACTED: CandidateStatus[] = [...BEFORE_SCORED, 'scored'];

/** Arranging an interview moves anyone who is not yet at that stage. */
export const BEFORE_SCHEDULING: CandidateStatus[] = [
    ...BEFORE_CONTACTED,
    'contacted',
    'responded',
    'interested',
];

/** Stage after a reply is logged. Scheduling and final decisions are never undone by a reply. */
export function stageAfterReply(
    current: CandidateStatus,
    intent: 'interested' | 'not_interested' | 'maybe'
): CandidateStatus {
    if (['hired', 'rejected'].includes(current)) return current;
    if (intent === 'not_interested') return 'not_interested';
    if (intent === 'interested') return current === 'scheduling' ? current : 'interested';
    return BEFORE_CONTACTED.includes(current) || current === 'contacted' ? 'responded' : current;
}
