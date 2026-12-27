import { Router, IRouter } from 'express';
import * as PublicController from './public.controller';
import { asyncHandler } from '@/middleware/errorHandler';
import { previewInvite } from '@/modules/organizations/organization.service';
import { acceptInviteSchema } from '@/modules/organizations/organization.schema';

const router: IRouter = Router();

router.post('/demo-requests', PublicController.createDemoRequest);
router.post('/contact', PublicController.createContactRequest);
router.post(
    '/invites/preview',
    asyncHandler(async (req, res) => {
        const { token } = acceptInviteSchema.parse(req.body);
        res.json({ success: true, data: await previewInvite(token) });
    })
);

const adminRouter: IRouter = Router();

adminRouter.get('/demo-requests', PublicController.listPublicLeads);

export { router as publicRouter, adminRouter as publicAdminRouter };
