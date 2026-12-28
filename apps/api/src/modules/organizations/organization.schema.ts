import { z } from 'zod';
import { careersSettingsSchema } from './workspace-settings';

export const updateOrganizationSchema = z
    .object({
        name: z.string().trim().min(2, 'Name is too short').max(120, 'Name is too long'),
        careers: careersSettingsSchema.partial(),
        /** The last part of the careers page address. */
        slug: z
            .string()
            .trim()
            .toLowerCase()
            .regex(
                /^[a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9])$/,
                'Use 3 to 60 small letters, numbers and dashes for the address'
            ),
    })
    .partial()
    .refine(value => value.name || value.careers || value.slug, 'Nothing to change');

export const logoSchema = z.object({ contentBase64: z.string().min(1).max(1_500_000) });

export const inviteMemberSchema = z.object({
    email: z.string().email(),
    role: z.enum(['admin', 'recruiter', 'interviewer', 'viewer']).default('recruiter'),
});

export const updateMemberSchema = z.object({
    role: z.enum(['owner', 'admin', 'recruiter', 'interviewer', 'viewer']).optional(),
    status: z.enum(['active', 'disabled']).optional(),
});

export const acceptInviteSchema = z.object({
    token: z.string().min(20),
});

export const billingCheckoutSchema = z.object({
    plan: z.enum(['pro', 'enterprise']),
});

export type UpdateOrganizationDto = z.infer<typeof updateOrganizationSchema>;
export type InviteMemberDto = z.infer<typeof inviteMemberSchema>;
export type UpdateMemberDto = z.infer<typeof updateMemberSchema>;
