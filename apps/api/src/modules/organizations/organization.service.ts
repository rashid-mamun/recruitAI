import mongoose from 'mongoose';
import crypto from 'crypto';
import { Organization } from './organization.model';
import { Membership } from './membership.model';
import { User } from '@/modules/auth/user.model';
import { AppError, ConflictError, NotFoundError } from '@/middleware/errorHandler';
import { env } from '@/config/env';
import { sendInviteEmail } from '@/services/email.service';
import { createCheckoutSession } from './billing.service';
import type { IOrganization, IMembership, OrganizationPlan } from '@/types';
import { assertRoom, getUsage } from './plan-limits';
import type {
    InviteMemberDto,
    UpdateMemberDto,
    UpdateOrganizationDto,
} from './organization.schema';

export async function createDefaultOrganizationForUser(user: {
    _id: mongoose.Types.ObjectId | string;
    name: string;
    email: string;
    role?: string;
}): Promise<IOrganization> {
    const baseName = inferOrganizationName(user.email, user.name);
    const organization = await Organization.create({
        name: baseName,
        slug: await uniqueSlug(slugify(baseName)),
        plan: 'free',
        status: 'active',
        settings: {},
    });

    await Membership.create({
        organizationId: organization._id,
        userId: user._id,
        role: user.role === 'admin' ? 'admin' : 'owner',
        status: 'active',
    });

    await User.findByIdAndUpdate(user._id, {
        $set: { defaultOrganizationId: organization._id },
    });

    return organization.toJSON() as unknown as IOrganization;
}

export async function listOrganizationMembers(
    userId: string,
    organizationId: string
): Promise<Array<IMembership & { user?: { id: string; name: string; email: string } | null }>> {
    await requireManageAccess(userId, organizationId, false);
    const memberships = await Membership.find({ organizationId }).sort({ createdAt: 1 }).lean();
    const userIds = memberships.filter(item => item.userId).map(item => item.userId);
    const users = await User.find({ _id: { $in: userIds } }).lean();
    const byId = new Map(users.map(user => [user._id.toString(), user]));

    return memberships.map(item => {
        const user = item.userId ? byId.get((item as any).userId.toString()) : null;
        return {
            ...(item as unknown as IMembership),
            user: user ? { id: user._id.toString(), name: user.name, email: user.email } : null,
        };
    });
}

export async function updateOrganization(
    userId: string,
    organizationId: string,
    dto: UpdateOrganizationDto
) {
    await requireManageAccess(userId, organizationId, true);
    if (dto.slug && (await Organization.exists({ slug: dto.slug, _id: { $ne: organizationId } }))) {
        throw new ConflictError('Another company uses this address. Choose a different one.');
    }
    const changes = {
        ...(dto.slug ? { slug: dto.slug } : {}),
        ...(dto.name ? { name: dto.name } : {}),
        // Field by field, so the logo and anything not sent stay as they are.
        ...Object.fromEntries(
            Object.entries(dto.careers ?? {}).map(([key, value]) => [
                `settings.careers.${key}`,
                value,
            ])
        ),
    };
    const before = await Organization.findOne({ _id: organizationId }).select('name').lean();
    const organization = await Organization.findOneAndUpdate(
        { _id: organizationId },
        { $set: changes },
        { returnDocument: 'after', runValidators: true }
    ).lean();
    if (!before || !organization) throw new NotFoundError('Organization');
    return { before: before.name, organization: organization as unknown as IOrganization };
}

export async function inviteMember(
    userId: string,
    organizationId: string,
    dto: InviteMemberDto
): Promise<IMembership & { inviteToken: string; inviteUrl: string; emailSent: boolean }> {
    await requireManageAccess(userId, organizationId, true);
    const inviteToken = crypto.randomBytes(32).toString('base64url');
    const existingUser = await User.findOne({ email: dto.email.toLowerCase() }).lean();
    if (
        existingUser &&
        (await Membership.exists({ organizationId, userId: existingUser._id, status: 'active' }))
    ) {
        throw new ConflictError('This person is already in the workspace.', 'ALREADY_MEMBER');
    }

    // Sending a new link to someone already invited does not add a person.
    const invited = await Membership.exists({
        organizationId,
        invitedEmail: dto.email.toLowerCase(),
        status: 'invited',
    });
    if (!invited) await assertRoom(organizationId, 'members');

    const membership = await Membership.findOneAndUpdate(
        {
            organizationId,
            invitedEmail: dto.email.toLowerCase(),
            status: { $in: ['invited', 'disabled'] },
        },
        {
            $set: {
                organizationId,
                userId: existingUser?._id ?? new mongoose.Types.ObjectId(),
                invitedEmail: dto.email.toLowerCase(),
                role: dto.role,
                status: 'invited',
                inviteTokenHash: hashToken(inviteToken),
                inviteExpiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 7),
            },
        },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );

    const [inviter, organization] = await Promise.all([
        User.findById(userId).select('name').lean(),
        Organization.findById(organizationId).select('name').lean(),
    ]);
    const inviteUrl = `${env.FRONTEND_URL.replace(/\/$/, '')}/invite#${inviteToken}`;
    const emailSent = await sendInviteEmail({
        to: dto.email.toLowerCase(),
        inviterName: inviter?.name ?? 'A colleague',
        workspaceName: organization?.name ?? 'a workspace',
        role: dto.role,
        acceptUrl: inviteUrl,
    });
    return {
        ...(membership.toJSON() as unknown as IMembership),
        inviteToken,
        inviteUrl,
        emailSent,
    };
}

async function findInvite(token: string) {
    const membership = await Membership.findOne({
        inviteTokenHash: hashToken(token),
        status: 'invited',
        inviteExpiresAt: { $gt: new Date() },
    }).select('+inviteTokenHash +inviteExpiresAt');
    if (!membership) throw new AppError('Invalid or expired invite', 400, 'INVALID_INVITE');
    return membership;
}

/** What the invite page shows. Only someone who holds the link can ask. */
export async function previewInvite(token: string) {
    const membership = await findInvite(token);
    const [organization, account] = await Promise.all([
        Organization.findById(membership.organizationId).select('name').lean(),
        User.exists({ email: membership.invitedEmail }),
    ]);
    return {
        workspaceName: organization?.name ?? '',
        role: membership.role,
        email: membership.invitedEmail ?? '',
        hasAccount: Boolean(account),
    };
}

export async function acceptInvite(token: string, userId: string): Promise<IMembership> {
    const membership = await findInvite(token);

    const user = await User.findById(userId).select('email').lean();
    if (membership.invitedEmail && user?.email?.toLowerCase() !== membership.invitedEmail) {
        throw new AppError(
            'This invite was sent to a different email address',
            403,
            'INVITE_EMAIL_MISMATCH'
        );
    }

    membership.userId = new mongoose.Types.ObjectId(userId) as any;
    membership.status = 'active';
    membership.inviteTokenHash = null;
    membership.inviteExpiresAt = null;
    await membership.save();

    await User.findByIdAndUpdate(userId, {
        $set: { defaultOrganizationId: membership.organizationId },
    });

    return membership.toJSON() as unknown as IMembership;
}

export async function updateMember(
    userId: string,
    organizationId: string,
    membershipId: string,
    dto: UpdateMemberDto
): Promise<{ before: { role: string; status: string }; membership: IMembership }> {
    const actor = await requireManageAccess(userId, organizationId, true);
    const membership = await Membership.findOne({ _id: membershipId, organizationId });
    if (!membership) throw new NotFoundError('Membership');

    if ((membership.role === 'owner' || dto.role === 'owner') && actor.role !== 'owner') {
        throw new AppError('Only an owner can add or change an owner', 403, 'FORBIDDEN');
    }
    // A pending token means the person never accepted, so an admin cannot accept for them.
    const invitePending = await Membership.exists({
        _id: membership._id,
        inviteTokenHash: { $ne: null },
    });
    if (invitePending && (dto.status === 'active' || dto.role === 'owner')) {
        throw new AppError('This invite has not been accepted yet', 400, 'INVITE_NOT_ACCEPTED');
    }
    if (membership.role === 'owner' && dto.role && dto.role !== 'owner') {
        const otherOwners = await Membership.countDocuments({
            organizationId,
            _id: { $ne: membership._id },
            role: 'owner',
            status: 'active',
        });
        if (otherOwners === 0) {
            throw new AppError('A workspace needs at least one owner', 400, 'OWNER_REQUIRED');
        }
    }

    if (membership.role === 'owner' && dto.status === 'disabled') {
        throw new AppError('Owner membership cannot be disabled', 400, 'OWNER_REQUIRED');
    }
    const before = { role: membership.role, status: membership.status };
    if (dto.role) membership.role = dto.role;
    if (dto.status) membership.status = dto.status;
    await membership.save();
    return { before, membership: membership.toJSON() as unknown as IMembership };
}

export async function createBillingCheckout(
    userId: string,
    organizationId: string,
    plan: Exclude<OrganizationPlan, 'free'>
): Promise<{ checkoutUrl: string; plan: string; mode: 'manual' | 'stripe'; sessionId?: string }> {
    await requireManageAccess(userId, organizationId, true);
    const organization = await Organization.findById(organizationId).lean();
    if (!organization) throw new NotFoundError('Organization');

    if (env.BILLING_PROVIDER !== 'stripe' && env.NODE_ENV === 'production') {
        throw new AppError(
            'Online payment is not set up. Contact us to change your plan.',
            503,
            'BILLING_NOT_CONFIGURED'
        );
    }
    if (env.BILLING_PROVIDER === 'stripe') {
        const session = await createCheckoutSession({
            organizationId,
            organizationName: organization.name,
            plan,
        });
        return {
            checkoutUrl: session.checkoutUrl,
            plan,
            mode: 'stripe',
            sessionId: session.sessionId,
        };
    }

    await Organization.findByIdAndUpdate(organizationId, {
        $set: {
            plan,
            subscriptionStatus: 'active',
            currentPeriodEnd: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30),
        },
    });

    return {
        checkoutUrl: `/settings?billing=upgraded&plan=${plan}`,
        plan,
        mode: 'manual',
    };
}

export async function getBillingStatus(userId: string, organizationId: string) {
    const organization = await getOrganizationForUser(userId, organizationId);
    return {
        plan: organization.plan,
        subscriptionStatus: organization.subscriptionStatus ?? 'none',
        currentPeriodEnd: organization.currentPeriodEnd ?? null,
        usage: await getUsage(organizationId, organization.plan),
    };
}

export async function ensureDefaultOrganization(
    user: any,
    preferredOrganizationId?: string | null
): Promise<IOrganization> {
    const preferredId = preferredOrganizationId ?? user.defaultOrganizationId?.toString?.();
    if (preferredId) {
        const [membership, organization] = await Promise.all([
            Membership.findOne({
                userId: user._id,
                organizationId: preferredId,
                status: 'active',
            }).lean(),
            Organization.findOne({ _id: preferredId, status: 'active' }).lean(),
        ]);
        if (membership && organization) {
            if (user.defaultOrganizationId?.toString?.() !== preferredId) {
                await User.findByIdAndUpdate(user._id, {
                    $set: { defaultOrganizationId: organization._id },
                });
            }
            return organization as unknown as IOrganization;
        }
    }

    const membership = await Membership.findOne({ userId: user._id, status: 'active' })
        .sort({ createdAt: 1 })
        .lean();
    if (membership) {
        const organization = await Organization.findOne({
            _id: membership.organizationId,
            status: 'active',
        }).lean();
        if (organization) {
            await User.findByIdAndUpdate(user._id, {
                $set: { defaultOrganizationId: organization._id },
            });
            return organization as unknown as IOrganization;
        }
    }

    return createDefaultOrganizationForUser(user);
}

export async function listMyOrganizations(userId: string): Promise<{
    memberships: Array<IMembership & { organization: IOrganization | null }>;
}> {
    const memberships = await Membership.find({
        userId: new mongoose.Types.ObjectId(userId),
        status: 'active',
    })
        .sort({ createdAt: 1 })
        .lean();

    const orgIds = memberships.map(item => item.organizationId);
    const organizations = await Organization.find({
        _id: { $in: orgIds },
        status: 'active',
    }).lean();
    const byId = new Map(organizations.map(org => [org._id.toString(), org]));

    return {
        memberships: memberships.map(item => ({
            ...(item as unknown as IMembership),
            organization:
                (byId.get((item as any).organizationId.toString()) as unknown as IOrganization) ??
                null,
        })),
    };
}

export async function getOrganizationForUser(
    userId: string,
    organizationId: string
): Promise<IOrganization> {
    const membership = await Membership.findOne({
        userId: new mongoose.Types.ObjectId(userId),
        organizationId: new mongoose.Types.ObjectId(organizationId),
        status: 'active',
    }).lean();
    if (!membership) throw new NotFoundError('Organization');

    const organization = await Organization.findById(organizationId).lean();
    if (!organization) throw new NotFoundError('Organization');
    return organization as unknown as IOrganization;
}

function inferOrganizationName(email: string, name: string): string {
    const domain = email.split('@')[1]?.split('.')[0];
    if (domain && !['gmail', 'yahoo', 'outlook', 'hotmail', 'icloud'].includes(domain)) {
        return titleCase(domain);
    }
    return `${name}'s Workspace`;
}

function slugify(value: string): string {
    return (
        value
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 80) || 'workspace'
    );
}

async function uniqueSlug(base: string): Promise<string> {
    for (let i = 0; i < 50; i += 1) {
        const slug = i === 0 ? base : `${base}-${i + 1}`;
        const exists = await Organization.exists({ slug });
        if (!exists) return slug;
    }
    return `${base}-${Date.now()}`;
}

function titleCase(value: string): string {
    return value.charAt(0).toUpperCase() + value.slice(1);
}

export async function requireManageAccess(
    userId: string,
    organizationId: string,
    requireAdmin: boolean
) {
    const membership = await Membership.findOne({
        userId: new mongoose.Types.ObjectId(userId),
        organizationId: new mongoose.Types.ObjectId(organizationId),
        status: 'active',
    }).lean();
    if (!membership) throw new NotFoundError('Organization');
    if (requireAdmin && !['owner', 'admin'].includes((membership as any).role)) {
        throw new AppError('You do not have permission to manage this workspace', 403, 'FORBIDDEN');
    }
    return membership;
}

function hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
}
