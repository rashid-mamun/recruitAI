import mongoose from 'mongoose';
import { Job } from './job.model';
import {
    countReplied,
    countStages,
    countStagesByJob,
    percent,
} from '@/modules/candidates/candidate.stats';
import { ConflictError, NotFoundError } from '@/middleware/errorHandler';
import { organizationFilter, organizationObjectId } from '@/utils/tenant';
import { cacheGet, cacheSet, cacheDel, CacheKeys, CacheTTL } from '@/config/redis';
import type { CreateJobDto, UpdateJobDto, JobQueryDto } from './job.schema';
import type { IJob } from '@/types';

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export async function createJob(dto: CreateJobDto, organizationId?: string): Promise<IJob> {
    const job = await Job.create({
        ...dto,
        organizationId: organizationObjectId(organizationId) ?? null,
    });
    return job.toJSON() as unknown as IJob;
}

export async function listJobs(query: JobQueryDto, organizationId?: string) {
    const { page, limit, status, search, sort, archived } = query;

    const filter: Record<string, unknown> = {
        ...organizationFilter(organizationId),
        deletedAt: archived ? { $ne: null } : null,
    };
    if (status) filter.status = status;
    if (search) filter.title = { $regex: escapeRegex(search), $options: 'i' };

    const sortField = sort.startsWith('-') ? sort.slice(1) : sort;
    const sortDir = sort.startsWith('-') ? -1 : 1;

    const [jobs, total] = await Promise.all([
        Job.find(filter)
            .sort({ [sortField]: sortDir })
            .skip((page - 1) * limit)
            .limit(limit)
            .lean(),
        Job.countDocuments(filter),
    ]);

    const stagesByJob = await countStagesByJob(
        jobs.map(job => job._id as mongoose.Types.ObjectId),
        organizationId
    );
    const data = jobs.map(job => {
        const stages = stagesByJob.get(job._id.toString())!;
        return {
            ...job,
            candidateCount: stages.total,
            stats: {
                new: stages.in('new', 'sourced'),
                scored: stages.scored,
                contacted: stages.contacted,
                replied: stages.in('responded', 'interested', 'scheduling', 'hired'),
                interested: stages.in('interested'),
                scheduling: stages.in('scheduling'),
                hired: stages.in('hired'),
                steps: stages.steps,
                topScore: stages.topScore,
                avgScore: stages.avgScore,
            },
        };
    }) as unknown as IJob[];

    return {
        data,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    };
}

export async function getJobById(id: string, organizationId?: string): Promise<IJob> {
    const tenantId = organizationId ?? 'missing';
    const cached = await cacheGet<IJob>(CacheKeys.job(tenantId, id));
    if (cached) return cached;

    const job = await Job.findOne({ _id: id, ...organizationFilter(organizationId) }).lean();
    if (!job) throw new NotFoundError('Job');

    await cacheSet(CacheKeys.job(tenantId, id), job, CacheTTL.JOB);
    return job as unknown as IJob;
}

export async function updateJob(
    id: string,
    dto: UpdateJobDto,
    organizationId?: string
): Promise<IJob> {
    const job = await Job.findOneAndUpdate(
        { _id: id, ...organizationFilter(organizationId) },
        { $set: dto },
        { returnDocument: 'after', runValidators: true }
    ).lean();

    if (!job) throw new NotFoundError('Job');

    await cacheDel(CacheKeys.job(organizationId ?? 'missing', id));
    return job as unknown as IJob;
}

export async function publishJob(
    id: string,
    isPublic: boolean,
    organizationId: string,
    userId: string
): Promise<IJob> {
    const job = await Job.findOne({ _id: id, ...organizationFilter(organizationId) });
    if (!job) throw new NotFoundError('Job');
    if (isPublic && job.status !== 'active') {
        throw new ConflictError('Open this role before you publish it.');
    }
    if (isPublic && !job.isPublic) {
        job.publishedAt = new Date();
        job.publishedBy = userId;
    }
    job.isPublic = isPublic;
    await job.save();
    await cacheDel(CacheKeys.job(organizationId, id));
    return job.toJSON() as unknown as IJob;
}

export async function deleteJob(id: string, organizationId?: string): Promise<void> {
    const job = await Job.findOneAndUpdate(
        { _id: id, ...organizationFilter(organizationId) },
        { deletedAt: new Date() }
    ).lean();
    if (!job) throw new NotFoundError('Job');
    await cacheDel(CacheKeys.job(organizationId ?? 'missing', id));
}

export async function restoreJob(id: string, organizationId?: string): Promise<IJob> {
    const job = await Job.findOneAndUpdate(
        { _id: id, ...organizationFilter(organizationId), deletedAt: { $ne: null } },
        { $set: { deletedAt: null } },
        { returnDocument: 'after' }
    ).lean();
    if (!job) throw new NotFoundError('Job');
    return job as unknown as IJob;
}

/**
 * Get pipeline funnel stats for a job
 * Returns counts of candidates at each pipeline stage
 */
export async function getJobStats(jobId: string, organizationId?: string) {
    const job = await Job.findOne({ _id: jobId, ...organizationFilter(organizationId) }).lean();
    if (!job) throw new NotFoundError('Job');

    const jobIds = [new mongoose.Types.ObjectId(jobId)];
    const [stages, responded] = await Promise.all([
        countStages(jobIds, organizationId),
        countReplied(jobIds),
    ]);
    // Cumulative: a hired candidate passed through interested and scheduling, so
    // counting only the current stage would give funnels like "0 interested, 1 hired".
    const interested = stages.in('interested', 'scheduling', 'hired');
    const notInterested = stages.in('not_interested');

    return {
        sourced: stages.total,
        scored: stages.scored,
        contacted: stages.contacted,
        responded,
        interested,
        not_interested: notInterested,
        neutral: Math.max(0, responded - interested - notInterested),
        hired: stages.in('hired'),
        responseRate: percent(responded, stages.contacted),
        interestRate: percent(Math.min(interested, responded), responded),
        avgScore: stages.avgScore,
        topScore: stages.topScore,
    };
}

/**
 * Duplicate a job — clone title/description/requirements, set status=paused
 */
export async function duplicateJob(jobId: string, organizationId?: string): Promise<IJob> {
    const original = await Job.findOne({
        _id: jobId,
        ...organizationFilter(organizationId),
    }).lean();
    if (!original) throw new NotFoundError('Job');

    const cloned = await Job.create({
        title: `${(original as any).title} (Copy)`,
        description: (original as any).description,
        requirements: (original as any).requirements ?? [],
        location: (original as any).location ?? 'Remote',
        type: (original as any).type ?? 'full-time',
        status: 'paused',
        sourcingQueries: (original as any).sourcingQueries ?? [],
        organizationId:
            (original as any).organizationId ?? organizationObjectId(organizationId) ?? null,
    });

    return cloned.toJSON() as unknown as IJob;
}
