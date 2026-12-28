import mongoose from 'mongoose';
import { Candidate } from './candidate.model';
import { Message } from './message.model';
import { Job } from '@/modules/jobs/job.model';
import { liveJobIds, waitingSince } from './candidate.stats';
import { withNextInterview } from './candidate.board';
import { scoringQueue, outreachQueue } from '@/queues';
import { createTask } from '@/modules/tasks/task.service';
import { cacheGet, cacheDel, CacheKeys } from '@/config/redis';
import { smartAiRetry } from '@/utils/smartRetry';
import { AiFactory } from '@/services/ai/ai.factory';
import { groqProvider } from '@/services/ai/providers/groq.provider';
import { env } from '@/config/env';
import { logger } from '@/config/logger';
import { ConflictError, NotFoundError, ValidationError } from '@/middleware/errorHandler';
import { organizationFilter } from '@/utils/tenant';
import {
    deleteCandidateRecords,
    exportCandidateRecords,
    moveCandidateRecords,
} from './candidate.records';
import { BEFORE_CONTACTED, stageAfterReply } from './candidate.stage';
import { classifyReplyLocally } from './reply-intent';
import type {
    CandidateQueryDto,
    GlobalCandidateQueryDto,
    UpdateCandidateDto,
} from './candidate.schema';
import type { ICandidate, ICandidateScore, PaginatedResponse } from '@/types';

/**
 * List candidates for a specific job with pagination and caching
 */
export async function listCandidates(
    jobId: string,
    query: CandidateQueryDto,
    organizationId?: string
): Promise<PaginatedResponse<ICandidate>> {
    const { page, limit, status, stage, sort } = query;

    const jobExists = await Job.exists({
        _id: jobId,
        ...organizationFilter(organizationId),
    });
    if (!jobExists) throw new NotFoundError('Job');

    const filter: Record<string, unknown> = {
        ...organizationFilter(organizationId),
        jobId: new mongoose.Types.ObjectId(jobId),
    };
    if (status) filter.status = status;
    if (stage === 'scored') filter['score.value'] = { $gt: 0 };
    if (stage === 'contacted') {
        filter.status = {
            $in: ['contacted', 'responded', 'interested', 'scheduling', 'not_interested', 'hired'],
        };
    }
    if (stage === 'interested') filter.status = { $in: ['interested', 'scheduling', 'hired'] };
    if (stage === 'hired') filter.status = 'hired';

    const sortField = sort.startsWith('-') ? sort.slice(1) : sort;
    const sortDir: 1 | -1 = sort.startsWith('-') ? -1 : 1;
    const sortQuery = sortField === 'score' ? { 'score.value': sortDir } : { [sortField]: sortDir };

    const [candidates, total] = await Promise.all([
        Candidate.find(filter)
            .select('-resumeText')
            .sort(sortQuery)
            .skip((page - 1) * limit)
            .limit(limit)
            .lean(),
        Candidate.countDocuments(filter),
    ]);

    const result: PaginatedResponse<ICandidate> = {
        data: (await withNextInterview(candidates)) as unknown as ICandidate[],
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };

    return result;
}

/**
 * List ALL candidates across all jobs (global, filtered)
 */
export async function listAllCandidates(
    query: GlobalCandidateQueryDto,
    organizationId?: string
): Promise<PaginatedResponse<ICandidate>> {
    const { page, limit, jobId, status, minScore, maxScore, search, sort } = query;
    const { appliedDays, waitingDays } = query;

    const filter: Record<string, unknown> = { ...organizationFilter(organizationId) };

    // Candidates of a deleted role stay stored but leave the lists.
    filter.jobId = jobId
        ? new mongoose.Types.ObjectId(jobId)
        : { $in: await liveJobIds(organizationId, waitingDays ? { status: 'active' } : {}) };
    // Kept apart from the rest, because the search and the stage filter use the same keys.
    const all: Record<string, unknown>[] = [];
    if (waitingDays) all.push(waitingSince(waitingDays));
    if (appliedDays) {
        all.push({ appliedAt: { $gte: new Date(Date.now() - appliedDays * 24 * 60 * 60 * 1000) } });
    }
    if (all.length) filter.$and = all;
    if (status) {
        const statuses = status
            .split(',')
            .map(value => value.trim())
            .filter(Boolean);

        if (statuses.length === 1) {
            filter.status = statuses[0];
        } else if (statuses.length > 1) {
            filter.status = { $in: statuses };
        }
    }
    if (minScore !== undefined || maxScore !== undefined) {
        filter['score.value'] = {};
        if (minScore !== undefined) (filter['score.value'] as any).$gte = minScore;
        if (maxScore !== undefined) (filter['score.value'] as any).$lte = maxScore;
    }
    if (search) {
        filter.$or = [
            { name: { $regex: escapeRegex(search), $options: 'i' } },
            { headline: { $regex: escapeRegex(search), $options: 'i' } },
            { email: { $regex: escapeRegex(search), $options: 'i' } },
        ];
    }

    const sortMap: Record<string, { field: string; dir: 1 | -1 }> = {
        score_desc: { field: 'score', dir: -1 },
        score_asc: { field: 'score', dir: 1 },
        name: { field: 'name', dir: 1 },
        recent: { field: 'createdAt', dir: -1 },
        '-score': { field: 'score', dir: -1 },
        score: { field: 'score', dir: 1 },
        '-createdAt': { field: 'createdAt', dir: -1 },
        createdAt: { field: 'createdAt', dir: 1 },
        '-updatedAt': { field: 'updatedAt', dir: -1 },
    };

    const sortConfig = sortMap[sort] ?? sortMap.score_desc;
    const sortQuery =
        sortConfig.field === 'score'
            ? { 'score.value': sortConfig.dir }
            : { [sortConfig.field]: sortConfig.dir };

    const [candidates, total] = await Promise.all([
        Candidate.find(filter)
            .select('-resumeText')
            .sort(sortQuery)
            .skip((page - 1) * limit)
            .limit(limit)
            .lean(),
        Candidate.countDocuments(filter),
    ]);

    return {
        data: candidates as unknown as ICandidate[],
        pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
}

/**
 * Get candidate by ID
 */
export async function getCandidateById(id: string, organizationId?: string): Promise<ICandidate> {
    const candidate = await Candidate.findOne({
        _id: id,
        ...organizationFilter(organizationId),
    }).lean();
    if (!candidate) throw new NotFoundError('Candidate');
    return candidate as unknown as ICandidate;
}

/**
 * Update candidate fields (status, tags, notes)
 */
export async function updateCandidateById(
    id: string,
    dto: UpdateCandidateDto,
    organizationId?: string
): Promise<ICandidate> {
    const candidate = await Candidate.findOneAndUpdate(
        { _id: id, ...organizationFilter(organizationId) },
        { $set: { ...dto, ...(dto.status === 'hired' ? { hiredAt: new Date() } : {}) } },
        { returnDocument: 'after', runValidators: true }
    ).lean();

    if (!candidate) throw new NotFoundError('Candidate');

    return candidate as unknown as ICandidate;
}

export async function findCandidateDuplicates(candidateId: string, organizationId: string) {
    const candidate = await Candidate.findOne({ _id: candidateId, organizationId }).lean();
    if (!candidate) throw new NotFoundError('Candidate');

    const signals: Record<string, unknown>[] = [];
    if (candidate.email) signals.push({ email: candidate.email });
    if (candidate.linkedinUrl) signals.push({ linkedinUrl: candidate.linkedinUrl });
    signals.push({
        name: { $regex: `^${escapeRegex(candidate.name)}$`, $options: 'i' },
        currentCompany: {
            $regex: `^${escapeRegex(candidate.currentCompany ?? '')}$`,
            $options: 'i',
        },
        currentTitle: { $regex: `^${escapeRegex(candidate.currentTitle ?? '')}$`, $options: 'i' },
    });

    return Candidate.find({
        organizationId,
        _id: { $ne: candidateId },
        $or: signals,
    })
        .limit(20)
        .lean();
}

export async function mergeCandidates(
    primaryCandidateId: string,
    duplicateCandidateId: string,
    organizationId: string
): Promise<ICandidate> {
    const [primary, duplicate] = await Promise.all([
        Candidate.findOne({ _id: primaryCandidateId, organizationId }).lean(),
        Candidate.findOne({ _id: duplicateCandidateId, organizationId }).lean(),
    ]);
    if (!primary) throw new NotFoundError('Primary candidate');
    if (!duplicate) throw new NotFoundError('Duplicate candidate');
    if (primary.jobId.toString() !== duplicate.jobId.toString()) {
        throw new ValidationError('Candidates must belong to the same job');
    }

    const merged = await Candidate.findOneAndUpdate(
        { _id: primaryCandidateId, organizationId },
        {
            $set: {
                email: primary.email || duplicate.email,
                phone: primary.phone || duplicate.phone,
                headline: primary.headline || duplicate.headline,
                summary: primary.summary || duplicate.summary,
                experience: primary.experience || duplicate.experience,
                currentCompany: primary.currentCompany || duplicate.currentCompany,
                currentTitle: primary.currentTitle || duplicate.currentTitle,
                appliedAt: primary.appliedAt || duplicate.appliedAt,
                resumeFileId: primary.resumeFileId || duplicate.resumeFileId,
                notes: [primary.notes, duplicate.notes].filter(Boolean).join('\n\n'),
                tags: [...new Set([...(primary.tags ?? []), ...(duplicate.tags ?? [])])],
                skills: [...new Set([...(primary.skills ?? []), ...(duplicate.skills ?? [])])],
                assignedRecruiterIds: [
                    ...new Set([
                        ...(primary.assignedRecruiterIds ?? []),
                        ...(duplicate.assignedRecruiterIds ?? []),
                    ]),
                ],
                lastActivityAt: new Date(),
            },
        },
        { returnDocument: 'after', runValidators: true }
    ).lean();

    await moveCandidateRecords(duplicateCandidateId, primaryCandidateId, organizationId);
    await Candidate.deleteOne({ _id: duplicateCandidateId, organizationId });
    return merged as unknown as ICandidate;
}

export async function exportCandidateData(candidateId: string, organizationId: string) {
    const candidate = await Candidate.findOne({ _id: candidateId, organizationId }).lean();
    if (!candidate) throw new NotFoundError('Candidate');
    return {
        exportedAt: new Date(),
        candidate,
        ...(await exportCandidateRecords(candidateId, organizationId)),
    };
}

export async function deleteCandidateData(
    candidateId: string,
    organizationId: string
): Promise<void> {
    const candidate = await Candidate.findOne({ _id: candidateId, organizationId }).lean();
    if (!candidate) throw new NotFoundError('Candidate');
    await deleteCandidateRecords(candidateId, organizationId);
    await cacheDel(CacheKeys.score(candidateId, candidate.jobId.toString()));
    await Candidate.deleteOne({ _id: candidateId, organizationId });
}

function escapeRegex(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Queue candidate for scoring
 */
export async function scoreCandidate(
    candidateId: string,
    forceRefresh: boolean,
    organizationId?: string
): Promise<{ taskId: string; status: string } | { cached: true; score: ICandidateScore }> {
    const candidate = await Candidate.findOne({
        _id: candidateId,
        ...organizationFilter(organizationId),
    }).lean();
    if (!candidate) throw new NotFoundError('Candidate');

    const cacheKey = CacheKeys.score(candidateId, (candidate as any).jobId.toString());
    if (!forceRefresh) {
        const cached = await cacheGet<ICandidateScore>(cacheKey);
        if (cached) {
            if (cached.source === 'fallback') {
                await cacheDel(cacheKey);
            } else {
                return { cached: true, score: cached };
            }
        }
    }

    const task = await createTask({
        type: 'scoring',
        organizationId,
        jobId: (candidate as any).jobId.toString(),
        candidateId,
    });

    await scoringQueue.add(
        'score-candidate',
        {
            taskId: task._id.toString(),
            candidateId,
            jobId: (candidate as any).jobId.toString(),
            forceRefresh,
        },
        { jobId: task._id.toString() }
    );

    return { taskId: task._id.toString(), status: 'queued' };
}

/**
 * Queue an outreach draft. Nothing is sent: the recruiter sends the draft and
 * then records it with markMessageSent.
 */
export async function sendOutreach(
    candidateId: string,
    jobId: string,
    organizationId?: string
): Promise<{ taskId: string; status: string }> {
    const candidate = await Candidate.findOne({
        _id: candidateId,
        ...organizationFilter(organizationId),
    }).lean();
    if (!candidate) throw new NotFoundError('Candidate');

    if ((candidate as any).jobId.toString() !== jobId) {
        throw new ValidationError('Candidate does not belong to this role.');
    }
    const job = await Job.findOne({
        _id: jobId,
        ...organizationFilter(organizationId),
    })
        .select('status')
        .lean();
    if (!job) throw new NotFoundError('Job');
    if (job.status !== 'active') {
        throw new ConflictError('Resume this role before sending candidate outreach.');
    }
    if ((candidate as any).consentStatus === 'withdrawn') {
        throw new ConflictError('This candidate withdrew consent and cannot be contacted.');
    }
    if (!BEFORE_CONTACTED.includes((candidate as any).status)) {
        throw new ConflictError('This candidate has already been contacted.');
    }

    const task = await createTask({ type: 'outreach', organizationId, jobId, candidateId });

    await outreachQueue.add(
        'send-outreach',
        { taskId: task._id.toString(), candidateId, jobId },
        { jobId: task._id.toString() }
    );

    return { taskId: task._id.toString(), status: 'queued' };
}

/**
 * Classify candidate response and update status
 */
export async function classifyResponse(
    candidateId: string,
    message: string,
    organizationId?: string
): Promise<{
    intent: 'interested' | 'not_interested' | 'maybe';
    confidence: number;
    reason: string;
    candidateStatus: string;
}> {
    const candidate = await Candidate.findOne({
        _id: candidateId,
        ...organizationFilter(organizationId),
    }).lean();
    if (!candidate) throw new NotFoundError('Candidate');

    const trimmedMessage = message.trim();
    if (!trimmedMessage) {
        return {
            intent: 'maybe',
            confidence: 0,
            reason: 'Empty message',
            candidateStatus: (candidate as any).status,
        };
    }

    const messageToClassify =
        trimmedMessage.length > 5000 ? trimmedMessage.substring(0, 5000) : trimmedMessage;

    const hasAnyAiKey = !!(env.GEMINI_API_KEY || env.OPENAI_API_KEY);
    const hasGroqKey = !!env.GROQ_API_KEY;

    let intentResult:
        | { intent: 'interested' | 'not_interested' | 'maybe'; confidence: number; reason: string }
        | undefined;

    if (hasAnyAiKey) {
        try {
            intentResult = await smartAiRetry(
                () => AiFactory.getProvider().classifyIntent(messageToClassify),
                'intent-classification'
            );
        } catch (err) {
            logger.warn('classifyResponse: primary AI failed, trying Groq', {
                candidateId,
                error: err instanceof Error ? err.message : String(err),
            });
        }
    }

    if (!intentResult && hasGroqKey) {
        try {
            intentResult = await smartAiRetry(
                () => groqProvider.classifyIntent(messageToClassify),
                'intent-classification-groq'
            );
            logger.info('classifyResponse: classified via Groq (free fallback)', { candidateId });
        } catch (err) {
            logger.warn('classifyResponse: Groq also failed, using keyword fallback', {
                candidateId,
                error: err instanceof Error ? err.message : String(err),
            });
        }
    }

    if (!intentResult) {
        logger.info('classifyResponse: using keyword-based fallback', { candidateId });
        intentResult = classifyReplyLocally(messageToClassify);
    }

    const newStatus = stageAfterReply((candidate as any).status, intentResult.intent);

    await Candidate.findByIdAndUpdate(candidateId, {
        $set: {
            status: newStatus,
            respondedAt: new Date(),
        },
    });

    // Save candidate's response
    await Message.create({
        candidateId,
        jobId: (candidate as any).jobId,
        content: trimmedMessage,
        role: 'candidate',
        channel: 'linkedin',
        status: 'sent',
        intent: intentResult.intent,
        intentConfidence: intentResult.confidence,
        sentAt: new Date(),
    });

    if ((candidate as any).outreachMessages.length > 0) {
        const lastMsgId = (candidate as any).outreachMessages[
            (candidate as any).outreachMessages.length - 1
        ];
        await Message.findByIdAndUpdate(lastMsgId, {
            $set: {
                status: 'replied',
                intent: intentResult.intent,
                intentConfidence: intentResult.confidence,
                repliedAt: new Date(),
            },
        });
    }

    return {
        intent: intentResult.intent,
        confidence: intentResult.confidence,
        reason: intentResult.reason,
        candidateStatus: newStatus,
    };
}

/**
 * Record that the recruiter sent an outreach draft themselves
 */
export async function markMessageSent(
    candidateId: string,
    messageId: string,
    organizationId?: string
) {
    const candidate = await Candidate.findOne({
        _id: candidateId,
        ...organizationFilter(organizationId),
    }).lean();
    if (!candidate) throw new NotFoundError('Candidate');

    const now = new Date();
    const message = await Message.findOneAndUpdate(
        { _id: messageId, candidateId, role: 'ai', status: 'pending' },
        { $set: { status: 'sent', sentAt: now } },
        { returnDocument: 'after' }
    ).lean();
    if (!message) throw new NotFoundError('Outreach draft');

    await Candidate.updateOne({ _id: candidateId }, { $set: { contactedAt: now } });
    await Candidate.updateOne(
        { _id: candidateId, status: { $in: BEFORE_CONTACTED } },
        { $set: { status: 'contacted' } }
    );
    return message;
}

/**
 * Get all messages for a candidate
 */
export async function getCandidateMessages(candidateId: string, organizationId?: string) {
    const candidate = await Candidate.findOne({
        _id: candidateId,
        ...organizationFilter(organizationId),
    }).lean();
    if (!candidate) throw new NotFoundError('Candidate');
    return Message.find({ candidateId }).sort({ createdAt: 1 }).lean();
}
