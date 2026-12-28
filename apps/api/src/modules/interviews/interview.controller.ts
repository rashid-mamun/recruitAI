import type { Request, Response } from 'express';
import { AppError, asyncHandler } from '@/middleware/errorHandler';
import { recordAuditLog } from '@/modules/audit/audit.service';
import * as InterviewService from './interview.service';
import { shareBookingLink as shareLink } from './booking.service';
import {
    bookingLinkSchema,
    createInterviewSchema,
    interviewQuerySchema,
    transcriptBodySchema,
    updateInterviewSchema,
} from './interview.schema';
import { notifyPeople } from '@/modules/notifications/notification.service';
import { getAuthUser } from '@/utils/tenant';
import { uploadFileSchema } from '@/modules/files/file.schema';
import * as FileService from '@/modules/files/file.service';
import { Interview } from './interview.model';

const notifyInterviewers = (req: Request, interview: { _id: unknown }, added: string[]) => {
    const { organizationId, userId } = getAuthUser(req);
    const { candidateName } = interview as { candidateName?: string };
    return notifyPeople(added, userId, {
        organizationId: organizationId!,
        type: 'interview_assigned',
        message: `You are interviewing ${candidateName ?? 'a candidate'}`,
        link: `/interviews/${String(interview._id)}`,
    });
};

export const createInterview = asyncHandler(async (req: Request, res: Response) => {
    const dto = createInterviewSchema.parse(req.body);
    const { organizationId } = getAuthUser(req);
    const interview = await InterviewService.createInterview(dto, organizationId);
    await notifyInterviewers(req, interview, dto.interviewerIds);
    const clashes = await InterviewService.findClashes(interview, organizationId);
    res.status(201).json({ success: true, data: interview, clashes });
});

export const shareBookingLink = asyncHandler(async (req: Request, res: Response) => {
    const { send } = bookingLinkSchema.parse(req.body ?? {});
    const { organizationId, userId } = getAuthUser(req);
    const data = await shareLink(req.params.id, organizationId!, userId!, send);
    await recordAuditLog({
        req,
        action: data.sent ? 'interview.booking_sent' : 'interview.booking_link_created',
        resourceType: 'interview',
        resourceId: req.params.id,
    });
    res.json({ success: true, data });
});

export const listInterviews = asyncHandler(async (req: Request, res: Response) => {
    const query = interviewQuerySchema.parse(req.query);
    const auth = getAuthUser(req);
    const result = await InterviewService.listInterviews(query, auth.organizationId, {
        userId: auth.userId,
        role: auth.workspaceRole,
    });
    res.json({ success: true, data: result.data, pagination: result.pagination });
});

export const getInterview = asyncHandler(async (req: Request, res: Response) => {
    const result = await InterviewService.getInterviewById(
        req.params.id,
        getAuthUser(req).organizationId
    );
    res.json({ success: true, data: result });
});

export const updateInterview = asyncHandler(async (req: Request, res: Response) => {
    const dto = updateInterviewSchema.parse(req.body);
    const { organizationId, workspaceRole } = getAuthUser(req);
    const before = dto.interviewerIds
        ? await Interview.findOne({ _id: req.params.id, organizationId })
              .select('interviewerIds')
              .lean()
        : null;
    // Interviewers record how it went. Planning stays with the recruiting team.
    const notAllowed = Object.keys(dto).some(key => !['notes', 'status'].includes(key));
    if (
        workspaceRole === 'interviewer' &&
        (notAllowed || (dto.status && !['completed', 'reviewed'].includes(dto.status)))
    ) {
        throw new AppError('Only the recruiting team can change the plan', 403, 'FORBIDDEN');
    }
    const interview = await InterviewService.updateInterview(req.params.id, dto, organizationId);
    await notifyInterviewers(
        req,
        interview,
        (dto.interviewerIds ?? []).filter(id => !before?.interviewerIds?.includes(id))
    );
    const clashes = await InterviewService.findClashes(interview, organizationId);
    res.json({ success: true, data: interview, clashes });
});

export const deleteInterview = asyncHandler(async (req: Request, res: Response) => {
    await InterviewService.deleteInterview(req.params.id, getAuthUser(req).organizationId);
    await recordAuditLog({
        req,
        action: 'interview.deleted',
        resourceType: 'interview',
        resourceId: req.params.id,
    });
    res.status(204).send();
});

export const replaceTranscript = asyncHandler(async (req: Request, res: Response) => {
    const dto = transcriptBodySchema.parse(req.body);
    const result = await InterviewService.replaceTranscript(
        req.params.id,
        dto,
        getAuthUser(req).organizationId
    );
    res.json({ success: true, data: result });
});

export const uploadAudio = asyncHandler(async (req: Request, res: Response) => {
    const auth = getAuthUser(req);
    const dto = uploadFileSchema.parse({
        ...req.body,
        ownerType: 'interview',
        ownerId: req.params.id,
        kind: 'audio',
    });
    const asset = await FileService.uploadFile(dto, auth.userId, auth.organizationId);
    await Interview.updateOne(
        { _id: req.params.id, organizationId: auth.organizationId },
        { $set: { audioFileId: asset._id } }
    );
    res.status(201).json({ success: true, data: asset });
});

export const analyzeInterview = asyncHandler(async (req: Request, res: Response) => {
    const result = await InterviewService.queueInterviewAnalysis(
        req.params.id,
        getAuthUser(req).organizationId
    );
    res.status(202).json({ success: true, data: result });
});
