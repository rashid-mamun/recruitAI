import { Router, type IRouter } from 'express';
import mongoose from 'mongoose';
import { asyncHandler } from '@/middleware/errorHandler';
import { getAuthUser } from '@/utils/tenant';
import { liveJobIds } from '@/modules/candidates/candidate.stats';
import { Candidate } from '@/modules/candidates/candidate.model';
import { Message } from '@/modules/candidates/message.model';
import { Interview } from '@/modules/interviews/interview.model';
import { Review } from '@/modules/collaboration/review.model';
import { withPeople } from '@/modules/interviews/interview.people';
import { BEFORE_CONTACTED } from '@/modules/candidates/candidate.stage';

const router: IRouter = Router();
const DAY = 24 * 60 * 60 * 1000;
const LIMIT = 8;

/** What needs a person's attention now. An interviewer only gets their own interviews and reviews. */
router.get(
    '/today',
    asyncHandler(async (req, res) => {
        const { organizationId, userId, workspaceRole } = getAuthUser(req);
        const org = new mongoose.Types.ObjectId(organizationId);
        const now = Date.now();
        const mine = workspaceRole === 'interviewer' ? { interviewerIds: userId } : {};
        const jobIds = await liveJobIds(organizationId);
        const live = { organizationId: org, jobId: { $in: jobIds } };

        const [interviews, toReview, reviews] = await Promise.all([
            Interview.find({
                ...live,
                ...mine,
                status: 'scheduled',
                // Started within the last few hours still counts as today's work.
                scheduledAt: { $gte: new Date(now - DAY / 4), $lt: new Date(now + 7 * DAY) },
            })
                .select('-transcriptText')
                .sort({ scheduledAt: 1 })
                .limit(20)
                .lean(),
            Interview.find({ ...live, ...mine, status: 'analysis_ready' })
                .select('-transcriptText')
                .sort({ updatedAt: -1 })
                .limit(LIMIT)
                .lean(),
            Review.find({ organizationId: org, assignedTo: userId, status: 'open' })
                .sort({ dueAt: 1, createdAt: 1 })
                .limit(LIMIT)
                .lean(),
        ]);
        const base = {
            interviews: await withPeople(interviews, org),
            toReview: await withPeople(toReview, org),
            reviews,
        };
        if (workspaceRole === 'interviewer') {
            res.json({ success: true, data: base });
            return;
        }

        const person = 'name jobId status score.value currentTitle lastActivityAt createdAt';
        const people = (filter: Record<string, unknown>, sort: Record<string, 1 | -1>) =>
            Promise.all([
                Candidate.find({ ...live, ...filter })
                    .select(person)
                    .sort(sort)
                    .limit(LIMIT)
                    .lean(),
                Candidate.countDocuments({ ...live, ...filter }),
            ]).then(([items, total]) => ({ items, total }));
        const drafts = await Message.distinct('candidateId', {
            jobId: { $in: jobIds },
            role: 'ai',
            status: 'pending',
        });
        const [toSend, replied, toContact, waiting, counts] = await Promise.all([
            people({ _id: { $in: drafts }, status: { $in: BEFORE_CONTACTED } }, { updatedAt: -1 }),
            people({ status: { $in: ['responded', 'interested'] } }, { updatedAt: 1 }),
            people(
                { status: 'scored', _id: { $nin: drafts }, 'score.value': { $gte: 70 } },
                { 'score.value': -1 }
            ),
            people(
                { status: 'contacted', contactedAt: { $lt: new Date(now - 5 * DAY) } },
                { contactedAt: 1 }
            ),
            Candidate.countDocuments(live),
        ]);
        res.json({
            success: true,
            data: {
                ...base,
                toSend,
                replied,
                toContact,
                waiting,
                setup: { roles: jobIds.length, candidates: counts },
            },
        });
    })
);

export { router as todayRouter };
