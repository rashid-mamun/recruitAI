import mongoose from 'mongoose';
import { Message } from './message.model';
import { Interview } from '@/modules/interviews/interview.model';
import { InterviewAnalysis } from '@/modules/interviews/interview-analysis.model';
import { TranscriptSegment } from '@/modules/interviews/transcript-segment.model';
import { Evaluation } from '@/modules/evaluations/evaluation.model';
import { CandidateReport } from '@/modules/reports/candidate-report.model';
import { HiringDecision } from '@/modules/decisions/hiring-decision.model';
import { EmailDelivery } from '@/modules/communications/email-delivery.model';
import { Offer } from '@/modules/offers/offer.model';
import { StageChange } from './stage-change.model';
import { Task } from '@/modules/tasks/task.model';
import { Comment } from '@/modules/collaboration/comment.model';
import { Review } from '@/modules/collaboration/review.model';
import { AuditLog } from '@/modules/audit/audit-log.model';
import { Notification } from '@/modules/notifications/notification.model';
import { FileAsset } from '@/modules/files/file-asset.model';
import { deleteStoredFiles } from '@/modules/files/file.service';

/**
 * Every collection that points at a candidate through `candidateId`. Export,
 * merge and privacy deletion all use this list, so a new collection added
 * here is covered by all three.
 */
const LINKED: Record<string, mongoose.Model<any>> = {
    messages: Message,
    interviews: Interview,
    interviewAnalyses: InterviewAnalysis,
    evaluations: Evaluation,
    reports: CandidateReport,
    decisions: HiringDecision,
    emails: EmailDelivery,
    offers: Offer,
    stageChanges: StageChange,
    tasks: Task,
};

/** The candidate plus the records that can carry their own files, comments and reviews. */
async function ownerIds(candidateId: string) {
    const [interviews, evaluations, reports] = await Promise.all(
        [Interview, Evaluation, CandidateReport].map(model =>
            (model as mongoose.Model<any>).distinct('_id', { candidateId })
        )
    );
    return {
        interviews,
        all: [new mongoose.Types.ObjectId(candidateId), ...interviews, ...evaluations, ...reports],
    };
}

export async function exportCandidateRecords(candidateId: string, organizationId: string) {
    const owners = await ownerIds(candidateId);
    const linked = await Promise.all(
        Object.entries(LINKED).map(async ([name, model]) => [
            name,
            await model.find({ candidateId }).lean(),
        ])
    );
    const [transcriptSegments, files, comments, reviews] = await Promise.all([
        TranscriptSegment.find({ interviewId: { $in: owners.interviews } }).lean(),
        FileAsset.find({ organizationId, ownerId: { $in: owners.all } }).lean(),
        Comment.find({
            organizationId,
            resourceId: { $in: owners.all },
            visibility: { $ne: 'private' },
        }).lean(),
        Review.find({ organizationId, resourceId: { $in: owners.all } }).lean(),
    ]);
    return { ...Object.fromEntries(linked), transcriptSegments, files, comments, reviews };
}

export async function moveCandidateRecords(from: string, to: string, organizationId: string) {
    // A candidate has one evaluation per role, so the kept candidate's own one wins.
    if (await Evaluation.exists({ candidateId: to })) {
        await Evaluation.deleteMany({ candidateId: from });
    }
    await Promise.all([
        ...Object.values(LINKED).map(model =>
            model.updateMany({ candidateId: from }, { $set: { candidateId: to } })
        ),
        FileAsset.updateMany(
            { organizationId, ownerType: 'candidate', ownerId: from },
            { $set: { ownerId: to } }
        ),
        ...[Comment, Review].map(model =>
            (model as mongoose.Model<any>).updateMany(
                { organizationId, resourceType: 'candidate', resourceId: from },
                { $set: { resourceId: to } }
            )
        ),
    ]);
}

export async function deleteCandidateRecords(candidateId: string, organizationId: string) {
    const owners = await ownerIds(candidateId);
    // Files go first: if storage fails, the records that name them are still here to retry.
    await deleteStoredFiles({ organizationId, ownerId: { $in: owners.all } });
    await Promise.all([
        TranscriptSegment.deleteMany({ interviewId: { $in: owners.interviews } }),
        Comment.deleteMany({ organizationId, resourceId: { $in: owners.all } }),
        Review.deleteMany({ organizationId, resourceId: { $in: owners.all } }),
        Notification.deleteMany({
            organizationId,
            link: {
                $in: [
                    `/candidates/${candidateId}`,
                    ...owners.interviews.map(id => `/interviews/${id}`),
                ],
            },
        }),
        // Keep who did what and when, but not the personal data inside.
        AuditLog.updateMany(
            { organizationId, resourceId: { $in: owners.all.map(String) } },
            { $set: { before: null, after: null } }
        ),
    ]);
    await Promise.all(Object.values(LINKED).map(model => model.deleteMany({ candidateId })));
}
