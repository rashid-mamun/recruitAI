import mongoose from 'mongoose';
import {
    countStagesByJob,
    liveJobIds,
    waitingSince,
    WAITING_LONG_DAYS,
} from '@/modules/candidates/candidate.stats';
import { Candidate } from '@/modules/candidates/candidate.model';
import { Message } from '@/modules/candidates/message.model';
import { AUTOMATIC } from '@/modules/communications/communication.service';
import { EmailDelivery } from '@/modules/communications/email-delivery.model';
import { Interview } from '@/modules/interviews/interview.model';
import { Job } from '@/modules/jobs/job.model';
import { Review } from '@/modules/collaboration/review.model';
import { withPeople } from '@/modules/interviews/interview.people';
import { BEFORE_CONTACTED } from '@/modules/candidates/candidate.stage';

const DAY = 24 * 60 * 60 * 1000;
/** Enough to open "Show all" in place. The totals count everyone. */
const LIMIT = 50;
const PERSON = 'name jobId status score.value currentTitle lastActivityAt createdAt';

type Id = mongoose.Types.ObjectId;
type Filter = Record<string, unknown>;

/** What an interviewer sees: their own interviews and the reviews they were asked for. */
export async function getMyWork(organizationId: string, userId: string, interviewer: boolean) {
    const org = new mongoose.Types.ObjectId(organizationId);
    const now = Date.now();
    const mine = {
        organizationId: org,
        jobId: { $in: await liveJobIds(organizationId) },
        ...(interviewer ? { interviewerIds: userId } : {}),
    };
    const ready = { ...mine, status: 'analysis_ready' as const };
    const [interviews, toReview, toReviewTotal, reviews] = await Promise.all([
        Interview.find({
            ...mine,
            status: 'scheduled',
            // Started within the last few hours still counts as today's work.
            scheduledAt: { $gte: new Date(now - DAY / 4), $lt: new Date(now + 7 * DAY) },
        })
            .select('-transcriptText')
            .sort({ scheduledAt: 1 })
            .limit(200)
            .lean(),
        Interview.find(ready).select('-transcriptText').sort({ updatedAt: -1 }).limit(LIMIT).lean(),
        Interview.countDocuments(ready),
        Review.find({ organizationId: org, assignedTo: userId, status: 'open' })
            .sort({ dueAt: 1, createdAt: 1 })
            .limit(LIMIT)
            .lean(),
    ]);
    return {
        interviews: await withPeople(interviews, org),
        toReview: await withPeople(toReview, org),
        toReviewTotal,
        reviews,
    };
}

/** People whose last word is theirs. Anyone we wrote to after their reply is left out. */
async function needAnswer(live: Filter) {
    const people = await Candidate.find({
        ...live,
        status: { $in: ['responded', 'interested'] },
    })
        .select(`${PERSON} stageSince respondedAt`)
        // Past this many, the ones who wait longest are the ones to show.
        .sort({ stageSince: 1 })
        .limit(1000)
        .lean();
    const candidateId = { $in: people.map(person => person._id) };
    const [replies, messages, emails] = await Promise.all([
        Message.aggregate<{ _id: Id; text: string; at: Date }>([
            { $match: { candidateId, role: 'candidate' } },
            // Cut first, so sorting does not carry whole messages.
            {
                $project: {
                    candidateId: 1,
                    createdAt: 1,
                    text: { $substrCP: ['$content', 0, 300] },
                },
            },
            { $sort: { createdAt: -1 } },
            {
                $group: {
                    _id: '$candidateId',
                    text: { $first: '$text' },
                    at: { $first: '$createdAt' },
                },
            },
        ]),
        Message.aggregate<{ _id: Id; at: Date }>([
            { $match: { candidateId, role: 'ai', sentAt: { $ne: null } } },
            { $group: { _id: '$candidateId', at: { $max: '$sentAt' } } },
        ]),
        EmailDelivery.aggregate<{ _id: Id; at: Date }>([
            { $match: { candidateId, sentBy: { $ne: AUTOMATIC }, sentAt: { $ne: null } } },
            { $group: { _id: '$candidateId', at: { $max: '$sentAt' } } },
        ]),
    ]);
    const reply = new Map(replies.map(row => [String(row._id), row]));
    const answered = new Map<string, number>();
    for (const { _id, at } of [...messages, ...emails]) {
        answered.set(String(_id), Math.max(answered.get(String(_id)) ?? 0, at.getTime()));
    }
    const waiting = people
        .map(({ stageSince, respondedAt, ...person }) => {
            const last = reply.get(String(person._id));
            const at = last?.at ?? respondedAt ?? stageSince ?? person.createdAt;
            return { ...person, reply: last?.text ?? null, repliedAt: new Date(at) };
        })
        .filter(person => (answered.get(String(person._id)) ?? 0) <= person.repliedAt.getTime())
        .sort((a, b) => a.repliedAt.getTime() - b.repliedAt.getTime());
    return { items: waiting.slice(0, LIMIT), total: waiting.length };
}

async function openRoles(organizationId: string) {
    const jobs = await Job.find({ organizationId, status: 'active', deletedAt: null })
        .select('title')
        .sort({ createdAt: -1 })
        .limit(200)
        .lean();
    const ids = jobs.map(job => job._id as Id);
    const inOpenRoles = { $in: await liveJobIds(organizationId, { status: 'active' }) };
    const [stages, waitingLong, waiting] = await Promise.all([
        countStagesByJob(ids, organizationId),
        Candidate.countDocuments({
            organizationId: new mongoose.Types.ObjectId(organizationId),
            jobId: inOpenRoles,
            ...waitingSince(WAITING_LONG_DAYS),
        }),
        Candidate.aggregate<{ _id: Id; count: number }>([
            {
                $match: {
                    organizationId: new mongoose.Types.ObjectId(organizationId),
                    jobId: { $in: ids },
                    ...waitingSince(WAITING_LONG_DAYS),
                },
            },
            { $group: { _id: '$jobId', count: { $sum: 1 } } },
        ]),
    ]);
    const long = new Map(waiting.map(row => [String(row._id), row.count]));
    const roles = jobs
        .map(job => {
            const counts = stages.get(String(job._id))!;
            const { steps } = counts;
            return {
                _id: job._id,
                title: job.title,
                steps,
                people: steps.new + steps.talking + steps.interview + steps.hired,
                waitingLong: long.get(String(job._id)) ?? 0,
            };
        })
        .sort((a, b) => b.people - a.people);
    return {
        items: roles.slice(0, 5),
        total: roles.length,
        waitingLong,
    };
}

/** Only the number for the menu, which every page asks for. */
export async function countWaiting(organizationId: string, userId: string, interviewer: boolean) {
    const org = new mongoose.Types.ObjectId(organizationId);
    const jobId = { $in: await liveJobIds(organizationId) };
    const [people, interviews] = await Promise.all([
        interviewer
            ? Review.countDocuments({ organizationId: org, assignedTo: userId, status: 'open' })
            : needAnswer({ organizationId: org, jobId }).then(({ total }) => total),
        Interview.countDocuments({
            organizationId: org,
            jobId,
            status: 'analysis_ready',
            ...(interviewer ? { interviewerIds: userId } : {}),
        }),
    ]);
    return people + interviews;
}

/** Everything else that needs a recruiter today. */
export async function getTeamWork(organizationId: string) {
    const org = new mongoose.Types.ObjectId(organizationId);
    const jobIds = await liveJobIds(organizationId);
    const live = { organizationId: org, jobId: { $in: jobIds } };
    const now = Date.now();
    const drafts = await Message.distinct('candidateId', {
        jobId: { $in: jobIds },
        role: 'ai',
        status: 'pending',
    });
    const people = (filter: Filter, sort: Record<string, 1 | -1>) =>
        Promise.all([
            Candidate.find({ ...live, ...filter })
                .select(PERSON)
                .sort(sort)
                .limit(LIMIT)
                .lean(),
            Candidate.countDocuments({ ...live, ...filter }),
        ]).then(([items, total]) => ({ items, total }));

    const [replied, toSend, toContact, waiting, newApplications, roles, candidates, jobs] =
        await Promise.all([
            needAnswer(live),
            people({ _id: { $in: drafts }, status: { $in: BEFORE_CONTACTED } }, { updatedAt: -1 }),
            people(
                { status: 'scored', _id: { $nin: drafts }, 'score.value': { $gte: 70 } },
                { 'score.value': -1 }
            ),
            people(
                { status: 'contacted', contactedAt: { $lt: new Date(now - 5 * DAY) } },
                { contactedAt: 1 }
            ),
            Candidate.countDocuments({ ...live, appliedAt: { $gte: new Date(now - DAY) } }),
            openRoles(organizationId),
            Candidate.countDocuments(live),
            Job.find({ _id: { $in: jobIds } })
                .select('title')
                .lean(),
        ]);
    const titles = new Map(jobs.map(job => [String(job._id), job.title]));
    const named = <T extends { items: Array<{ jobId: unknown }> }>(group: T) => ({
        ...group,
        items: group.items.map(item => ({
            ...item,
            jobTitle: titles.get(String(item.jobId)) ?? null,
        })),
    });
    return {
        replied: named(replied),
        toSend: named(toSend),
        toContact: named(toContact),
        waiting: named(waiting),
        newApplications,
        waitingLong: roles.waitingLong,
        roles: { items: roles.items, total: roles.total },
        setup: { roles: jobIds.length, candidates },
    };
}

/** How well each person fits, for the interviews to review. Interviewers do not get it. */
export async function withScores<T extends { candidateId: Id }>(interviews: T[]) {
    const people = await Candidate.find({ _id: { $in: interviews.map(item => item.candidateId) } })
        .select('score.value')
        .lean();
    const scores = new Map(people.map(person => [String(person._id), person.score?.value]));
    return interviews.map(item => ({
        ...item,
        candidateScore: scores.get(String(item.candidateId)) ?? null,
    }));
}
