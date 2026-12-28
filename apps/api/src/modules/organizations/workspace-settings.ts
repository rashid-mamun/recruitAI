import { z } from 'zod';
import type { IOrganization } from '@/types';

export const careersSettingsSchema = z.object({
    /** A few lines about the company on the careers page. */
    about: z.string().trim().max(2000, 'Use at most 2000 characters').default(''),
    /** Email people a short thank-you when they apply. */
    confirmApplications: z.boolean().default(true),
});

export function careersSettings(organization?: Pick<IOrganization, 'settings'> | null) {
    const parsed = careersSettingsSchema.safeParse(organization?.settings?.careers ?? {});
    return parsed.success ? parsed.data : careersSettingsSchema.parse({});
}
