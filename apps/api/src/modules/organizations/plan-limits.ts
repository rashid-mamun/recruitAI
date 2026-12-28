import type { NextFunction, Request, Response } from 'express';
import { env } from '@/config/env';
import { AppError } from '@/middleware/errorHandler';
import { Candidate } from '@/modules/candidates/candidate.model';
import { Job } from '@/modules/jobs/job.model';
import { getAuthUser } from '@/utils/tenant';
import type { OrganizationPlan } from '@/types';
import { Membership } from './membership.model';
import { Organization } from './organization.model';

export type LimitKey = 'roles' | 'candidates' | 'members';

/** Change these numbers to change what each plan includes. `null` means no limit. */
export const PLAN_LIMITS: Record<OrganizationPlan, Record<LimitKey, number | null>> = {
    free: { roles: 3, candidates: 100, members: 3 },
    pro: { roles: 25, candidates: 5000, members: 25 },
    enterprise: { roles: null, candidates: null, members: null },
};

const count: Record<LimitKey, (organizationId: string) => Promise<number>> = {
    roles: organizationId => Job.countDocuments({ organizationId, status: 'active' }),
    candidates: organizationId => Candidate.countDocuments({ organizationId }),
    members: organizationId =>
        Membership.countDocuments({ organizationId, status: { $in: ['active', 'invited'] } }),
};

const MESSAGES: Record<LimitKey, string> = {
    roles: 'open roles',
    candidates: 'candidates',
    members: 'people in the workspace',
};

/** Limits only apply when people can pay to raise them. */
const limitsApply = () => env.BILLING_PROVIDER === 'stripe';

export async function getUsage(organizationId: string, plan: OrganizationPlan) {
    if (!limitsApply()) return null;
    const keys = Object.keys(count) as LimitKey[];
    const used = await Promise.all(keys.map(key => count[key](organizationId)));
    return keys.map((key, index) => ({
        key,
        used: used[index],
        limit: PLAN_LIMITS[plan][key],
    }));
}

export async function assertRoom(organizationId: string, key: LimitKey, adding = 1) {
    if (!limitsApply()) return;
    const organization = await Organization.findById(organizationId).select('plan').lean();
    const limit = PLAN_LIMITS[organization?.plan ?? 'free'][key];
    if (limit === null || (await count[key](organizationId)) + adding <= limit) return;
    throw new AppError(
        `Your plan includes ${limit} ${MESSAGES[key]}. Change the plan in Settings, Billing.`,
        402,
        'PLAN_LIMIT'
    );
}

export const requireRoom =
    (key: LimitKey) => async (req: Request, _res: Response, next: NextFunction) => {
        try {
            await assertRoom(getAuthUser(req).organizationId!, key);
            next();
        } catch (error) {
            next(error);
        }
    };
