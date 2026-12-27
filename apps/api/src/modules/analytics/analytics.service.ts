import mongoose from 'mongoose';
import { Candidate } from '@/modules/candidates/candidate.model';
import { Interview } from '@/modules/interviews/interview.model';
import { Evaluation } from '@/modules/evaluations/evaluation.model';
import { HiringDecision } from '@/modules/decisions/hiring-decision.model';
import { countStages, liveJobIds, percent } from '@/modules/candidates/candidate.stats';
import { organizationObjectId } from '@/utils/tenant';

const FUNNEL = [
    'new',
    'sourced',
    'scored',
    'contacted',
    'responded',
    'interested',
    'scheduling',
    'not_interested',
    'rejected',
    'hired',
] as const;
const DECISIONS = ['shortlist', 'hold', 'reject', 'offer', 'hired'];

/** Numbers for the people added, and the interviews and decisions made, between two dates. */
export async function getAnalytics(
    organizationId: string,
    { jobId, from, to }: { jobId?: string; from?: Date; to?: Date } = {}
) {
    const live = await liveJobIds(organizationId);
    const jobIds = jobId ? live.filter(id => id.toString() === jobId) : live;
    // Aggregations do not convert strings to ids the way queries do.
    const match = {
        organizationId: organizationObjectId(organizationId),
        jobId: { $in: jobIds },
        ...(from || to
            ? { createdAt: { ...(from && { $gte: from }), ...(to && { $lte: to }) } }
            : {}),
    };

    const [stages, reach, sources, interviews, scores, decisions, shortlistHours] =
        await Promise.all([
            countStages(jobIds, organizationId, match),
            Promise.all([
                Candidate.countDocuments({ ...match, contactedAt: { $ne: null } }),
                Candidate.countDocuments({
                    ...match,
                    contactedAt: { $ne: null },
                    respondedAt: { $ne: null },
                }),
            ]),
            Candidate.aggregate([
                { $match: match },
                {
                    $group: {
                        _id: { $ifNull: ['$source', 'unknown'] },
                        candidates: { $sum: 1 },
                        hired: { $sum: { $cond: [{ $eq: ['$status', 'hired'] }, 1, 0] } },
                        averageScore: { $avg: '$score.value' },
                    },
                },
                { $sort: { candidates: -1 } },
            ]),
            countBy(Interview, match, '$status'),
            Evaluation.aggregate([
                { $match: match },
                {
                    $group: {
                        _id: {
                            $switch: {
                                branches: [
                                    { case: { $lt: ['$overallScore', 50] }, then: '0-49' },
                                    { case: { $lt: ['$overallScore', 70] }, then: '50-69' },
                                    { case: { $lt: ['$overallScore', 85] }, then: '70-84' },
                                ],
                                default: '85-100',
                            },
                        },
                        count: { $sum: 1 },
                        sum: { $sum: '$overallScore' },
                    },
                },
            ]),
            countBy(HiringDecision, match, '$decision'),
            averageShortlistHours(match),
        ]);

    const [contacted, responded] = reach;
    const interviewTotal = [...interviews.values()].reduce((sum, count) => sum + count, 0);
    const interviewsDone = ['completed', 'analysis_ready', 'reviewed'].reduce(
        (sum, status) => sum + (interviews.get(status) ?? 0),
        0
    );
    const evaluated = scores.reduce((sum, item) => sum + item.count, 0);

    return {
        totals: { jobs: jobIds.length, candidates: stages.total, interviews: interviewTotal },
        responseRate: percent(responded, contacted) ?? 0,
        interviewCompletionRate: percent(interviewsDone, interviewTotal) ?? 0,
        averageScore: evaluated
            ? Math.round(scores.reduce((sum, item) => sum + item.sum, 0) / evaluated)
            : 0,
        timeToShortlistHours: shortlistHours,
        scoreDistribution: ['0-49', '50-69', '70-84', '85-100'].map(range => ({
            range,
            count: (scores.find(item => item._id === range)?.count ?? 0) as number,
        })),
        funnel: Object.fromEntries(FUNNEL.map(status => [status, stages.in(status)])),
        sourceQuality: sources.map(item => ({
            source: (item._id || 'unknown') as string,
            candidates: item.candidates as number,
            hired: item.hired as number,
            // Average of scored candidates only; an unscored one is not a zero.
            averageScore: Math.round(item.averageScore ?? 0),
            hireRate: percent(item.hired, item.candidates) ?? 0,
        })),
        decisionCounts: Object.fromEntries(
            DECISIONS.map(value => [value, decisions.get(value) ?? 0])
        ),
    };
}

async function countBy(
    model: mongoose.Model<any>,
    match: Record<string, unknown>,
    field: string
): Promise<Map<string, number>> {
    const rows = await model.aggregate([
        { $match: match },
        { $group: { _id: field, count: { $sum: 1 } } },
    ]);
    return new Map(rows.map(row => [row._id, row.count]));
}

async function averageShortlistHours(match: Record<string, unknown>): Promise<number | null> {
    const [row] = await HiringDecision.aggregate([
        { $match: { ...match, decision: 'shortlist' } },
        {
            $lookup: {
                from: Candidate.collection.name,
                localField: 'candidateId',
                foreignField: '_id',
                as: 'candidate',
            },
        },
        { $unwind: '$candidate' },
        {
            $project: {
                hours: {
                    $divide: [{ $subtract: ['$createdAt', '$candidate.createdAt'] }, 3_600_000],
                },
            },
        },
        { $match: { hours: { $gte: 0 } } },
        { $group: { _id: null, average: { $avg: '$hours' } } },
    ]);
    return row ? Math.round(row.average) : null;
}

export function analyticsCsv(data: Awaited<ReturnType<typeof getAnalytics>>): string {
    const rows = [
        ['metric', 'value'],
        ['jobs', data.totals.jobs],
        ['candidates', data.totals.candidates],
        ['interviews', data.totals.interviews],
        ['response_rate', data.responseRate],
        ['interview_completion_rate', data.interviewCompletionRate],
        ['average_score', data.averageScore],
        ['time_to_shortlist_hours', data.timeToShortlistHours ?? ''],
        ...Object.entries(data.funnel).map(([key, value]) => [`funnel_${key}`, value]),
    ];
    return rows
        .map(row => row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(','))
        .join('\n');
}
