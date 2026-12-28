import { z } from 'zod';
import type { IOrganization } from '@/types';

/** What the owner can change about the pages candidates see. */
export const careersSettingsSchema = z.object({
    /** The large line at the top. Empty means the usual one with the company name. */
    headline: z.string().trim().max(80, 'Use at most 80 characters for the headline'),
    /** A few lines about the company on the careers page. */
    about: z.string().trim().max(2000, 'Use at most 2000 characters'),
    colour: z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^#[0-9a-f]{6}$/, 'Write the colour as # and six letters or numbers'),
    /** Tell people what happens after they apply. */
    showSteps: z.boolean(),
    /** Email people a short thank-you when they apply. */
    confirmApplications: z.boolean(),
});
export type CareersSettings = z.infer<typeof careersSettingsSchema>;

/** Kept with the settings, but only the logo upload writes it. */
export interface CareersLogo {
    key: string;
    provider: 'local' | 's3' | 'cloudinary';
    type: 'image/png' | 'image/jpeg';
    /** Changes with every upload, so browsers can keep a logo for good. */
    version: string;
}

const DEFAULTS: CareersSettings = {
    headline: '',
    about: '',
    colour: '#0f6b4f',
    showSteps: true,
    confirmApplications: true,
};

type Workspace = Pick<IOrganization, 'settings'> | null | undefined;

/** One field at a time, so a value that went wrong does not take the others with it. */
export function careersSettings(organization: Workspace): CareersSettings {
    const saved = (organization?.settings?.careers ?? {}) as Record<string, unknown>;
    const fields = Object.entries(careersSettingsSchema.shape).map(([key, field]) => {
        const parsed = field.safeParse(saved[key]);
        return [key, parsed.success ? parsed.data : DEFAULTS[key as keyof CareersSettings]];
    });
    return Object.fromEntries(fields);
}

export function careersLogo(organization: Workspace): CareersLogo | null {
    return ((organization?.settings?.careers as any)?.logo as CareersLogo) ?? null;
}

/** The look of the company on every page a candidate opens. */
export function brandOf(organization: any) {
    const logo = careersLogo(organization);
    return {
        colour: careersSettings(organization).colour,
        logo: logo && `/api/public/careers/${organization.slug}/logo/${logo.version}`,
    };
}

/** The workspace for its own members: where the logo is shown, not where the file is kept. */
export function withLogo(organization: any) {
    if (!organization) return null;
    const plain = organization.toObject?.() ?? organization;
    const careers = { ...plain.settings?.careers };
    delete careers.logo;
    return {
        ...plain,
        logo: brandOf(plain).logo,
        settings: { ...plain.settings, careers },
    };
}
