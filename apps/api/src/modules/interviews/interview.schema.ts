import { z } from 'zod';
import { linkKeySchema } from '@/utils/signed-link';

const INTERVIEW_TYPES = ['screening', 'technical', 'behavioral', 'system_design', 'final'] as const;
const INTERVIEW_STATUSES = [
    'draft',
    'scheduled',
    'completed',
    'analyzing',
    'analysis_ready',
    'reviewed',
    'cancelled',
] as const;

// Analysis sets the other two statuses itself.
const EDITABLE_STATUSES = ['draft', 'scheduled', 'completed', 'reviewed', 'cancelled'] as const;

const timezoneSchema = z
    .string()
    .max(80)
    .refine(value => {
        try {
            new Intl.DateTimeFormat('en', { timeZone: value });
            return true;
        } catch {
            return false;
        }
    }, 'Time zone is not valid');

const proposedTimesSchema = z.array(z.coerce.date()).max(20, 'Offer at most 20 times');

export const bookingLinkSchema = z.object({ send: z.boolean().default(false) });
export const chooseTimeSchema = linkKeySchema.extend({ time: z.coerce.date() });
export const otherTimesSchema = linkKeySchema.extend({
    note: z.string().trim().min(3, 'Write when you are free').max(1000),
});

export const createInterviewSchema = z.object({
    jobId: z.string().min(1, 'Job ID is required'),
    candidateId: z.string().min(1, 'Candidate ID is required'),
    title: z.string().min(2).max(180),
    round: z.string().max(80).default('Round 1'),
    type: z.enum(INTERVIEW_TYPES).default('technical'),
    status: z.enum(EDITABLE_STATUSES).optional(),
    scheduledAt: z.coerce.date().optional().nullable(),
    durationMinutes: z.coerce.number().min(0).max(600).optional().nullable(),
    interviewerNames: z.array(z.string().trim().min(1).max(80)).default([]),
    interviewerIds: z
        .array(z.string().regex(/^[a-f\d]{24}$/i))
        .max(30)
        .default([]),
    location: z.string().trim().max(500).default(''),
    timezone: timezoneSchema.default('UTC'),
    proposedTimes: proposedTimesSchema.default([]),
    notes: z.string().max(20000).default(''),
    transcriptText: z.string().max(200000).optional(),
});
export type CreateInterviewDto = z.infer<typeof createInterviewSchema>;

// `.partial()` keeps defaults, which would blank out every field that was not sent.
export const updateInterviewSchema = z
    .object({
        title: z.string().min(2).max(180),
        round: z.string().max(80),
        type: z.enum(INTERVIEW_TYPES),
        status: z.enum(EDITABLE_STATUSES),
        scheduledAt: z.coerce.date().nullable(),
        durationMinutes: z.coerce.number().min(0).max(600).nullable(),
        interviewerNames: z.array(z.string().trim().min(1).max(80)),
        interviewerIds: z.array(z.string().regex(/^[a-f\d]{24}$/i)).max(30),
        location: z.string().trim().max(500),
        timezone: timezoneSchema,
        proposedTimes: proposedTimesSchema,
        notes: z.string().max(20000),
    })
    .partial()
    .strict();
export type UpdateInterviewDto = z.infer<typeof updateInterviewSchema>;

export const interviewQuerySchema = z.object({
    page: z.coerce.number().min(1).default(1),
    limit: z.coerce.number().min(1).max(100).default(25),
    jobId: z.string().optional(),
    candidateId: z.string().optional(),
    status: z.enum(INTERVIEW_STATUSES).optional(),
    /** upcoming: from today on, soonest first. past: everything already held, newest first. */
    when: z.enum(['upcoming', 'past', 'unscheduled']).optional(),
    sort: z
        .enum(['-createdAt', 'createdAt', '-updatedAt', 'scheduledAt', '-scheduledAt'])
        .default('-createdAt'),
});
export type InterviewQueryDto = z.infer<typeof interviewQuerySchema>;

export const transcriptBodySchema = z.object({
    transcriptText: z.string().min(1, 'Transcript text is required').max(200000),
});
export type TranscriptBodyDto = z.infer<typeof transcriptBodySchema>;
