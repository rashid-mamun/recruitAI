import mongoose from 'mongoose';
import { Candidate } from '@/modules/candidates/candidate.model';
import { liveJobIds } from '@/modules/candidates/candidate.stats';
import { StageChange } from '@/modules/candidates/stage-change.model';
import { organizationObjectId } from '@/utils/tenant';
import type { CandidateStatus } from '@/types';

/** Stages where someone is still waiting for a next step. */
const WAITING: CandidateStatus[] = [
    'new',
    'scored',
    'contacted',
    'responded',
    'interested',
    'scheduling',
];
/** People found by search are as new as anyone else, so they count as one stage. */
const stageOf = (field: string) => ({ $cond: [{ $eq: [field, 'sourced'] }, 'new', field] });
const DAY = 24 * 60 * 60 * 1000;
const days = (ms: number) => Math.round((ms / DAY) * 10) / 10;

/** Where people wait now, for how long, and how long others took to move on. */
export async function getStageReport(organizationId: string, jobId?: string) {
    const live = await liveJobIds(organizationId);
    const match = {
        organizationId: organizationObjectId(organizationId),
        jobId: { $in: jobId ? live.filter(id => id.toString() === jobId) : live },
    };
    const [waiting, moved] = await Promise.all([
        Candidate.aggregate([
            { $match: { ...match, status: { $in: [...WAITING, 'sourced'] } } },
            {
                $project: {
                    status: stageOf('$status'),
                    name: 1,
                    // People added before stages were tracked have no `stageSince`.
                    since: { $ifNull: ['$stageSince', '$lastActivityAt', '$createdAt'] },
                },
            },
            { $sort: { since: 1 } },
            {
                $group: {
                    _id: '$status',
                    people: { $sum: 1 },
                    averageSince: { $avg: { $toLong: '$since' } },
                    longest: { $first: { _id: '$_id', name: '$name', since: '$since' } },
                },
            },
        ]),
        StageChange.aggregate([
            { $match: { ...match, hours: { $ne: null } } },
            { $group: { _id: stageOf('$from'), count: { $sum: 1 }, hours: { $avg: '$hours' } } },
        ]),
    ]);

    const now = Date.now();
    return WAITING.map(status => {
        const here = waiting.find(row => row._id === status);
        const gone = moved.find(row => row._id === status);
        return {
            status,
            people: (here?.people ?? 0) as number,
            averageDays: here ? days(now - here.averageSince) : null,
            longest: here
                ? {
                      candidateId: (here.longest._id as mongoose.Types.ObjectId).toString(),
                      name: here.longest.name as string,
                      days: days(now - new Date(here.longest.since).getTime()),
                  }
                : null,
            movedOn: (gone?.count ?? 0) as number,
            averageDaysToMove: gone ? days(gone.hours * 60 * 60 * 1000) : null,
        };
    });
}
