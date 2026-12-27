import type { CandidateStatus } from '@/types';

/** One definition of candidate stages, so every page shows the same name and colour. */
export const STAGES = [
    { key: 'new', label: 'New', color: '#8b8ba7' },
    { key: 'scored', label: 'Scored', color: '#7C3AED' },
    { key: 'contacted', label: 'Contacted', color: '#3b82f6' },
    { key: 'responded', label: 'Responded', color: '#0ea5e9' },
    { key: 'interested', label: 'Interested', color: '#10b981' },
    { key: 'scheduling', label: 'Scheduling', color: '#06b6d4' },
    { key: 'hired', label: 'Hired', color: '#f59e0b' },
    { key: 'not_interested', label: 'Not interested', color: '#ef4444' },
    { key: 'rejected', label: 'Rejected', color: '#ef4444' },
] as const satisfies ReadonlyArray<{ key: CandidateStatus; label: string; color: string }>;

const byKey = new Map<string, { label: string; color: string }>(
    STAGES.map((stage) => [stage.key, stage]),
);

/** Sourced and new are the same stage to a recruiter. */
export function normalizeStage(status: CandidateStatus): CandidateStatus {
    return status === 'sourced' ? 'new' : status;
}

export function stageLabel(status: CandidateStatus): string {
    return byKey.get(normalizeStage(status))?.label ?? status;
}

export function stageColor(status: CandidateStatus): string {
    return byKey.get(normalizeStage(status))?.color ?? '#8b8ba7';
}
