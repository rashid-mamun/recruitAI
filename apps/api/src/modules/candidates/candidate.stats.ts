import mongoose from 'mongoose';
import { Candidate } from './candidate.model';
import { Message } from './message.model';
import { Job } from '@/modules/jobs/job.model';
import { organizationFilter } from '@/utils/tenant';
import type { CandidateStatus } from '@/types';

/** Stages that mean the candidate has heard from us. */
const REACHED: CandidateStatus[] = [
    'contacted',
    'responded',
    'interested',
    'scheduling',
    'not_interested',
    'hired',
];

/** Roles that have not been deleted. */
export async function liveJobIds(
    organizationId?: string,
    extra: { status?: 'active' } = {}
): Promise<mongoose.Types.ObjectId[]> {
    return Job.distinct('_id', {
        ...organizationFilter(organizationId),
        ...extra,
        deletedAt: null,
    });
}

export const WAITING_LONG_DAYS = 7;

/** People someone still has to act on, who have been in one stage for this many days. */
export function waitingSince(days: number) {
    const before = { $lte: new Date(Date.now() - days * 24 * 60 * 60 * 1000) };
    return {
        status: { $nin: ['hired', 'rejected', 'not_interested'] as CandidateStatus[] },
        // People added before stages were tracked have no `stageSince`.
        $or: [
            { stageSince: before },
            { stageSince: null, lastActivityAt: before },
            { stageSince: null, lastActivityAt: null, createdAt: before },
        ],
    };
}

export class StageCounts {
    private readonly byStatus = new Map<string, number>();
    total = 0;
    scored = 0;
    topScore: number | null = null;
    private scoreSum = 0;

    add(row: { status: string; count: number; scored: number; scoreSum: number; top: number }) {
        this.byStatus.set(row.status, (this.byStatus.get(row.status) ?? 0) + row.count);
        this.total += row.count;
        this.scored += row.scored;
        this.scoreSum += row.scoreSum;
        if (row.scored > 0) this.topScore = Math.max(this.topScore ?? 0, row.top);
    }

    in(...statuses: CandidateStatus[]): number {
        return statuses.reduce((sum, status) => sum + (this.byStatus.get(status) ?? 0), 0);
    }

    get contacted(): number {
        return this.in(...REACHED);
    }

    /** How far the people still in the running are. Each is in one of these. */
    get steps() {
        return {
            new: this.in('new', 'sourced', 'scored'),
            talking: this.in('contacted', 'responded', 'interested'),
            interview: this.in('scheduling'),
            hired: this.in('hired'),
        };
    }

    get avgScore(): number | null {
        return this.scored > 0 ? Math.round(this.scoreSum / this.scored) : null;
    }
}

/** The database adds these up, so the numbers cost the same however many candidates there are. */
async function stageRows(
    jobIds: mongoose.Types.ObjectId[],
    organizationId?: string,
    extra: Record<string, unknown> = {}
) {
    const isScored = { $gt: ['$score.value', 0] };
    const rows = await Candidate.aggregate([
        { $match: { ...extra, ...organizationFilter(organizationId), jobId: { $in: jobIds } } },
        {
            $group: {
                _id: { jobId: '$jobId', status: '$status' },
                count: { $sum: 1 },
                scored: { $sum: { $cond: [isScored, 1, 0] } },
                scoreSum: { $sum: { $cond: [isScored, '$score.value', 0] } },
                top: { $max: { $cond: [isScored, '$score.value', 0] } },
            },
        },
    ]);
    return rows.map(({ _id, ...counts }) => ({
        jobId: _id.jobId.toString(),
        status: _id.status,
        ...counts,
    }));
}

export async function countStages(
    jobIds: mongoose.Types.ObjectId[],
    organizationId?: string,
    extra?: Record<string, unknown>
) {
    const total = new StageCounts();
    (await stageRows(jobIds, organizationId, extra)).forEach(row => total.add(row));
    return total;
}

export async function countStagesByJob(
    jobIds: mongoose.Types.ObjectId[],
    organizationId?: string
): Promise<Map<string, StageCounts>> {
    const byJob = new Map(jobIds.map(id => [id.toString(), new StageCounts()]));
    (await stageRows(jobIds, organizationId)).forEach(row => byJob.get(row.jobId)!.add(row));
    return byJob;
}

export async function countReplied(jobIds: mongoose.Types.ObjectId[]): Promise<number> {
    const ids = await Message.distinct('candidateId', {
        jobId: { $in: jobIds },
        role: 'candidate',
    });
    return ids.length;
}

export const percent = (part: number, whole: number) =>
    whole > 0 ? Math.round((part / whole) * 100) : null;

/** Workspace totals for the dashboard. */
export async function getGlobalStats(organizationId?: string) {
    const jobIds = await liveJobIds(organizationId);
    const [activeJobs, stages, responded] = await Promise.all([
        Job.countDocuments({ ...organizationFilter(organizationId), status: 'active' }),
        countStages(jobIds, organizationId),
        countReplied(jobIds),
    ]);
    return {
        activeJobs,
        totalCandidates: stages.total,
        contacted: stages.contacted,
        responded,
        interested: stages.in('interested'),
        notInterested: stages.in('not_interested'),
        hired: stages.in('hired'),
        avgScore: stages.avgScore,
        topScore: stages.topScore,
        responseRate: percent(responded, stages.contacted),
    };
}
