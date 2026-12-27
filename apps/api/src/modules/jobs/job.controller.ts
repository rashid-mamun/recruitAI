import { Request, Response } from 'express';
import { asyncHandler } from '@/middleware/errorHandler';
import { recordAuditLog } from '@/modules/audit/audit.service';
import * as JobService from './job.service';
import { createJobSchema, updateJobSchema, jobQuerySchema } from './job.schema';
import { getAuthUser } from '@/utils/tenant';

export const createJob = asyncHandler(async (req: Request, res: Response) => {
    const dto = createJobSchema.parse(req.body);
    const job = await JobService.createJob(dto, getAuthUser(req).organizationId);
    await auditJob(req, 'job.created', String(job._id), job);
    res.status(201).json({ success: true, data: job });
});

export const getJobs = asyncHandler(async (req: Request, res: Response) => {
    const query = jobQuerySchema.parse(req.query);
    const result = await JobService.listJobs(query, getAuthUser(req).organizationId);
    res.json({ success: true, ...result });
});

export const getJob = asyncHandler(async (req: Request, res: Response) => {
    const job = await JobService.getJobById(req.params.id, getAuthUser(req).organizationId);
    res.json({ success: true, data: job });
});

export const updateJob = asyncHandler(async (req: Request, res: Response) => {
    const dto = updateJobSchema.parse(req.body);
    const job = await JobService.updateJob(req.params.id, dto, getAuthUser(req).organizationId);
    await auditJob(req, 'job.updated', req.params.id, job);
    res.json({ success: true, data: job });
});

export const deleteJob = asyncHandler(async (req: Request, res: Response) => {
    await JobService.deleteJob(req.params.id, getAuthUser(req).organizationId);
    await auditJob(req, 'job.deleted', req.params.id);
    res.json({ success: true, data: { message: 'Job deleted successfully' } });
});

/**
 * GET /api/jobs/:id/stats — pipeline funnel counts
 */
export const restoreJob = asyncHandler(async (req: Request, res: Response) => {
    const job = await JobService.restoreJob(req.params.id, getAuthUser(req).organizationId);
    await auditJob(req, 'job.restored', req.params.id, job);
    res.json({ success: true, data: job });
});

export const getJobStats = asyncHandler(async (req: Request, res: Response) => {
    const stats = await JobService.getJobStats(req.params.id, getAuthUser(req).organizationId);
    res.json({ success: true, data: stats });
});

/**
 * POST /api/jobs/:id/duplicate — clone a job
 */
export const duplicateJob = asyncHandler(async (req: Request, res: Response) => {
    const job = await JobService.duplicateJob(req.params.id, getAuthUser(req).organizationId);
    await auditJob(req, 'job.created', String(job._id), job);
    res.status(201).json({ success: true, data: job });
});

function auditJob(
    req: Request,
    action: string,
    resourceId: string,
    job?: { title: string; status: string }
) {
    return recordAuditLog({
        req,
        action,
        resourceType: 'job',
        resourceId,
        after: job ? { title: job.title, status: job.status } : null,
    });
}
