import { Router, type Router as ExpressRouter } from 'express';
import { requireVerifiedEmail } from '@/modules/auth/verification';
import * as OrganizationController from './organization.controller';

const router: ExpressRouter = Router();

router.get('/organizations', OrganizationController.listMyOrganizations);
router.get('/organizations/current', OrganizationController.getCurrentOrganization);
router.patch('/organizations/current', OrganizationController.updateOrganization);
router.put('/organizations/current/logo', OrganizationController.saveLogo);
router.delete('/organizations/current/logo', OrganizationController.removeLogo);
router.get('/organizations/current/members', OrganizationController.listMembers);
router.post(
    '/organizations/current/invites',
    requireVerifiedEmail,
    OrganizationController.inviteMember
);
router.post('/organizations/invites/accept', OrganizationController.acceptInvite);
router.patch('/organizations/current/members/:membershipId', OrganizationController.updateMember);
router.get('/billing/status', OrganizationController.getBillingStatus);
router.post('/billing/checkout', OrganizationController.createBillingCheckout);

export { router as organizationRouter };
