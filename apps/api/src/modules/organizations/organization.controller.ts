import type { Request, Response } from 'express';
import { asyncHandler } from '@/middleware/errorHandler';
import { recordAuditLog } from '@/modules/audit/audit.service';
import { withLogo } from './workspace-settings';
import * as Logo from './organization.logo';
import * as OrganizationService from './organization.service';
import { getAuthUser } from '@/utils/tenant';
import { handleStripeWebhook } from './billing.service';
import {
    acceptInviteSchema,
    billingCheckoutSchema,
    inviteMemberSchema,
    updateMemberSchema,
    logoSchema,
    updateOrganizationSchema,
} from './organization.schema';

export const listMyOrganizations = asyncHandler(async (req: Request, res: Response) => {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    const result = await OrganizationService.listMyOrganizations(userId);
    res.json({ success: true, data: result });
});

export const getCurrentOrganization = asyncHandler(async (req: Request, res: Response) => {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    const organizationId = (req as any).user?.organizationId;
    const organization = await OrganizationService.getOrganizationForUser(userId, organizationId);
    res.json({ success: true, data: withLogo(organization) });
});

export const updateOrganization = asyncHandler(async (req: Request, res: Response) => {
    const { userId, organizationId } = getAuthUser(req);
    const dto = updateOrganizationSchema.parse(req.body);
    const { before, organization } = await OrganizationService.updateOrganization(
        userId!,
        organizationId!,
        dto
    );
    await recordAuditLog({
        req,
        action: dto.name ? 'organization.renamed' : 'organization.updated',
        resourceType: 'organization',
        resourceId: organizationId,
        before: { name: before },
        after: { name: organization.name, ...(dto.careers ? { careers: dto.careers } : {}) },
    });
    res.json({ success: true, data: withLogo(organization) });
});

export const saveLogo = asyncHandler(async (req: Request, res: Response) => {
    const { userId, organizationId } = getAuthUser(req);
    const { contentBase64 } = logoSchema.parse(req.body);
    const organization = await Logo.saveLogo(userId!, organizationId!, contentBase64);
    await recordAuditLog({
        req,
        action: 'organization.updated',
        resourceType: 'organization',
        resourceId: organizationId,
        after: { logo: 'changed' },
    });
    res.json({ success: true, data: withLogo(organization) });
});

export const removeLogo = asyncHandler(async (req: Request, res: Response) => {
    const { userId, organizationId } = getAuthUser(req);
    const organization = await Logo.removeLogo(userId!, organizationId!);
    await recordAuditLog({
        req,
        action: 'organization.updated',
        resourceType: 'organization',
        resourceId: organizationId,
        after: { logo: 'removed' },
    });
    res.json({ success: true, data: withLogo(organization) });
});

export const listMembers = asyncHandler(async (req: Request, res: Response) => {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    const organizationId = (req as any).user?.organizationId;
    const members = await OrganizationService.listOrganizationMembers(userId, organizationId);
    res.json({ success: true, data: members });
});

export const inviteMember = asyncHandler(async (req: Request, res: Response) => {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    const organizationId = (req as any).user?.organizationId;
    const dto = inviteMemberSchema.parse(req.body);
    const invite = await OrganizationService.inviteMember(userId, organizationId, dto);
    await recordAuditLog({
        req,
        action: 'member.invited',
        resourceType: 'member',
        resourceId: String(invite._id),
        after: { email: dto.email, role: dto.role },
    });
    res.status(201).json({ success: true, data: invite });
});

export const acceptInvite = asyncHandler(async (req: Request, res: Response) => {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    const dto = acceptInviteSchema.parse(req.body);
    const membership = await OrganizationService.acceptInvite(dto.token, userId);
    await recordAuditLog({
        req,
        organizationId: String(membership.organizationId),
        action: 'member.joined',
        resourceType: 'member',
        resourceId: String(membership._id),
        after: { role: membership.role },
    });
    res.json({ success: true, data: membership });
});

export const updateMember = asyncHandler(async (req: Request, res: Response) => {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    const organizationId = (req as any).user?.organizationId;
    const dto = updateMemberSchema.parse(req.body);
    const { before, membership } = await OrganizationService.updateMember(
        userId,
        organizationId,
        req.params.membershipId,
        dto
    );
    await recordAuditLog({
        req,
        action: 'member.updated',
        resourceType: 'member',
        resourceId: req.params.membershipId,
        before,
        after: { role: membership.role, status: membership.status },
    });
    res.json({ success: true, data: membership });
});

export const createBillingCheckout = asyncHandler(async (req: Request, res: Response) => {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    const organizationId = (req as any).user?.organizationId;
    const dto = billingCheckoutSchema.parse(req.body);
    const checkout = await OrganizationService.createBillingCheckout(
        userId,
        organizationId,
        dto.plan
    );
    await recordAuditLog({
        req,
        action: checkout.mode === 'manual' ? 'billing.plan_changed' : 'billing.checkout_started',
        resourceType: 'billing',
        after: { plan: dto.plan },
    });
    res.status(201).json({ success: true, data: checkout });
});

export const getBillingStatus = asyncHandler(async (req: Request, res: Response) => {
    const userId = (req as any).user?.userId || (req as any).user?.id;
    const organizationId = (req as any).user?.organizationId;
    const billing = await OrganizationService.getBillingStatus(userId, organizationId);
    res.json({ success: true, data: billing });
});

export const stripeWebhook = asyncHandler(async (req: Request, res: Response) => {
    await handleStripeWebhook(req.body as Buffer, req.get('stripe-signature') ?? undefined);
    res.json({ received: true });
});
