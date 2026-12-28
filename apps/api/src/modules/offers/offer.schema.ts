import { z } from 'zod';
import { linkKeySchema } from '@/utils/signed-link';

const fields = z.object({
    title: z.string().trim().min(2, 'Write the job title').max(180),
    salary: z.string().trim().max(200),
    startDate: z.coerce.date().nullable(),
    expiresAt: z.coerce.date().nullable(),
    letter: z.string().trim().min(20, 'Write the offer letter').max(20000),
});

export const createOfferSchema = fields.extend({
    salary: fields.shape.salary.default(''),
    startDate: fields.shape.startDate.default(null),
    expiresAt: fields.shape.expiresAt.default(null),
});
export const updateOfferSchema = fields.partial();
export const sendOfferSchema = z.object({ email: z.boolean().default(true) });

export const acceptOfferSchema = linkKeySchema.extend({
    name: z.string().trim().min(2, 'Type your full name to accept').max(160),
});
export const declineOfferSchema = linkKeySchema.extend({
    note: z.string().trim().max(1000).default(''),
});

export type CreateOfferDto = z.infer<typeof createOfferSchema>;
export type UpdateOfferDto = z.infer<typeof updateOfferSchema>;
