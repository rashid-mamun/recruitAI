import { z } from 'zod';

const CANDIDATE_STATUSES = [
    'sourced',
    'scored',
    'contacted',
    'responded',
    'scheduling',
    'rejected',
    'new',
    'interested',
    'hired',
    'not_interested',
] as const;

const UPDATE_CANDIDATE_STATUSES = [
    'new',
    'scored',
    'contacted',
    'responded',
    'interested',
    'scheduling',
    'hired',
    'rejected',
    'not_interested',
] as const;

const link = (label: string) =>
    z.preprocess(
        // People paste addresses without https://, and Excel exports them that way too.
        value =>
            typeof value === 'string' && value.trim() && !/^https?:\/\//i.test(value.trim())
                ? `https://${value.trim()}`
                : typeof value === 'string'
                  ? value.trim()
                  : value,
        z.union([z.literal(''), z.string().url(`${label} link is not valid`).max(500)]).default('')
    );

/** What a person or a CSV row can say about a new candidate. */
export const newCandidateSchema = z.object({
    name: z
        .string({ required_error: 'Name is missing' })
        .trim()
        .min(2, 'Name is too short')
        .max(160, 'Name is too long'),
    email: z
        .union([z.literal(''), z.string().trim().toLowerCase().email('Email is not valid')])
        .default(''),
    phone: z.string().trim().max(50, 'Phone number is too long').default(''),
    currentTitle: z.string().trim().max(200).default(''),
    currentCompany: z.string().trim().max(200).default(''),
    headline: z.string().trim().max(300).default(''),
    summary: z.string().trim().max(10000).default(''),
    location: z.string().trim().max(200).default(''),
    linkedinUrl: link('LinkedIn').transform(value =>
        value.includes('linkedin.com/') ? value.replace(/[?#].*$/, '').replace(/\/+$/, '') : value
    ),
    portfolioUrl: link('Portfolio'),
    githubUrl: link('GitHub'),
    skills: z.array(z.string().trim().min(1).max(100)).max(100).default([]),
    experience: z.string().trim().max(10000).default(''),
    notes: z.string().trim().max(10000).default(''),
    tags: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
    source: z.string().trim().max(80).default(''),
});
export type NewCandidate = z.infer<typeof newCandidateSchema>;

export const resumeFileSchema = z.object({
    filename: z.string().trim().min(1).max(220),
    mimeType: z.string().trim().min(1).max(160),
    contentBase64: z.string().min(1),
});

export const createCandidateSchema = newCandidateSchema.extend({
    jobId: z.string().regex(/^[a-f\d]{24}$/i, 'Choose a role'),
    resume: resumeFileSchema.optional(),
    score: z.boolean().default(true),
});
export type CreateCandidateDto = z.infer<typeof createCandidateSchema>;

export const importCandidatesSchema = z.object({
    csv: z.string().min(1, 'Choose a CSV file').max(2_000_000, 'This file is too large'),
    preview: z.boolean().default(false),
    score: z.boolean().default(true),
});

/**
 * Query schema for listing candidates by job
 */
export const candidateQuerySchema = z.object({
    page: z.coerce.number().min(1).default(1),
    limit: z.coerce.number().min(1).max(100).default(20),
    status: z.enum(CANDIDATE_STATUSES).optional(),
    stage: z.enum(['sourced', 'scored', 'contacted', 'interested', 'hired']).optional(),
    sort: z
        .enum(['-score', 'score', '-createdAt', 'createdAt', '-updatedAt', 'name'])
        .default('-createdAt'),
    jobId: z.string().optional(),
});
export type CandidateQueryDto = z.infer<typeof candidateQuerySchema>;

/**
 * Query schema for listing ALL candidates (global, cross-job)
 */
export const globalCandidateQuerySchema = z.object({
    page: z.coerce.number().min(1).default(1),
    limit: z.coerce.number().min(1).max(100).default(25),
    jobId: z.string().optional(),
    status: z
        .string()
        .optional()
        .refine(value => {
            if (!value) return true;
            const allowed = new Set(CANDIDATE_STATUSES);
            return value
                .split(',')
                .map(status => status.trim())
                .filter(Boolean)
                .every(status => allowed.has(status as any));
        }, 'Invalid status filter'),
    minScore: z.coerce.number().min(0).max(100).optional(),
    maxScore: z.coerce.number().min(0).max(100).optional(),
    /** Applied on the careers page in the last so many days. */
    appliedDays: z.coerce.number().int().min(1).max(365).optional(),
    /** In one stage for at least so many days, in an open role. */
    waitingDays: z.coerce.number().int().min(1).max(365).optional(),
    search: z.string().optional(),
    sort: z
        .enum([
            'score_desc',
            'score_asc',
            'name',
            'recent',
            '-score',
            'score',
            '-createdAt',
            'createdAt',
            '-updatedAt',
        ])
        .default('score_desc'),
});
export type GlobalCandidateQueryDto = z.infer<typeof globalCandidateQuerySchema>;

/**
 * Schema for updating a candidate (PATCH)
 */
export const updateCandidateSchema = z
    .object({
        status: z.enum(UPDATE_CANDIDATE_STATUSES).optional(),
        tags: z.array(z.string()).optional(),
        notes: z.string().optional(),
        starred: z.boolean().optional(),
        name: z.string().trim().min(1).max(160).optional(),
        email: z.string().trim().email().nullable().optional(),
        phone: z.string().trim().max(50).optional(),
        headline: z.string().trim().max(300).optional(),
        summary: z.string().max(10000).optional(),
        skills: z.array(z.string().trim().min(1).max(100)).max(100).optional(),
        experience: z.string().max(10000).optional(),
        location: z.string().trim().max(200).optional(),
        currentCompany: z.string().trim().max(200).optional(),
        currentTitle: z.string().trim().max(200).optional(),
        linkedinUrl: z.string().url().optional(),
        portfolioUrl: z.union([z.string().url(), z.literal('')]).optional(),
        githubUrl: z.union([z.string().url(), z.literal('')]).optional(),
        sourceDetails: z.record(z.unknown()).optional(),
        consentStatus: z.enum(['unknown', 'granted', 'withdrawn']).optional(),
        privacyRegion: z.string().trim().max(80).optional(),
        ownerUserId: z.string().nullable().optional(),
        assignedRecruiterIds: z.array(z.string()).max(100).optional(),
    })
    .strict();
export type UpdateCandidateDto = z.infer<typeof updateCandidateSchema>;

export const mergeCandidateSchema = z.object({
    duplicateCandidateId: z.string().regex(/^[a-f\d]{24}$/i),
});

/**
 * Body schema for outreach request
 */
export const outreachBodySchema = z.object({
    jobId: z.string().min(1, 'Job ID is required'),
});
export type OutreachBodyDto = z.infer<typeof outreachBodySchema>;

/**
 * Body schema for candidate response classification
 */
export const responseBodySchema = z.object({
    message: z.string().min(1, 'Message is required'),
});
export type ResponseBodyDto = z.infer<typeof responseBodySchema>;
