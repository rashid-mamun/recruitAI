import { z } from 'zod';
import { newCandidateSchema, resumeFileSchema } from '@/modules/candidates/candidate.schema';

const person = newCandidateSchema.shape;

export const applicationSchema = z.object({
    // The thank-you email repeats this name, so it must not carry someone's link.
    name: person.name.refine(name => !/[/@<>]|www\./i.test(name), 'Write only your name'),
    email: z.string().trim().toLowerCase().email('Enter a valid email address').max(180),
    phone: person.phone,
    linkedinUrl: person.linkedinUrl,
    portfolioUrl: person.portfolioUrl,
    message: z.string().trim().max(3000, 'Use at most 3000 characters').default(''),
    resume: resumeFileSchema,
    consent: z.literal(true, {
        errorMap: () => ({ message: 'Agree to the use of your details to apply' }),
    }),
    /** Hidden from people. Only a bot fills it in. */
    website: z.string().max(500).default(''),
});
export type ApplicationDto = z.infer<typeof applicationSchema>;
