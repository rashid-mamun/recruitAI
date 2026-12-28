import { Router, IRouter, type Request, type Response } from 'express';
import { asyncHandler } from '@/middleware/errorHandler';
import { requireVerifiedEmail } from '@/modules/auth/verification';
import { recordAuditLog } from '@/modules/audit/audit.service';
import { getAuthUser } from '@/utils/tenant';
import { createOfferSchema, sendOfferSchema, updateOfferSchema } from './offer.schema';
import * as OfferService from './offer.service';

const router: IRouter = Router();

// The history says that an offer changed, not what was in it.
const audit = (req: Request, action: string, candidateId: unknown) =>
    recordAuditLog({
        req,
        action,
        resourceType: 'candidate',
        resourceId: String(candidateId),
    });

router.get(
    '/candidates/:candidateId/offers',
    asyncHandler(async (req: Request, res: Response) => {
        const { organizationId } = getAuthUser(req);
        const data = await OfferService.listOffers(req.params.candidateId, organizationId!);
        res.json({ success: true, data });
    })
);

router.post(
    '/candidates/:candidateId/offers',
    asyncHandler(async (req: Request, res: Response) => {
        const { organizationId, userId } = getAuthUser(req);
        const dto = createOfferSchema.parse(req.body);
        const data = await OfferService.createOffer(
            req.params.candidateId,
            organizationId!,
            userId!,
            dto
        );
        await audit(req, 'offer.created', data.candidateId);
        res.status(201).json({ success: true, data });
    })
);

router.patch(
    '/offers/:id',
    asyncHandler(async (req: Request, res: Response) => {
        const dto = updateOfferSchema.parse(req.body);
        const { organizationId } = getAuthUser(req);
        const data = await OfferService.updateOffer(req.params.id, organizationId!, dto);
        res.json({ success: true, data });
    })
);

router.delete(
    '/offers/:id',
    asyncHandler(async (req: Request, res: Response) => {
        await OfferService.deleteOffer(req.params.id, getAuthUser(req).organizationId!);
        res.json({ success: true, data: { deleted: true } });
    })
);

router.post(
    '/offers/:id/send',
    requireVerifiedEmail,
    asyncHandler(async (req: Request, res: Response) => {
        const { email } = sendOfferSchema.parse(req.body ?? {});
        const { organizationId, userId } = getAuthUser(req);
        const data = await OfferService.sendOffer(req.params.id, organizationId!, userId!, email);
        await audit(req, 'offer.sent', data.candidateId);
        res.json({ success: true, data });
    })
);

router.post(
    '/offers/:id/withdraw',
    asyncHandler(async (req: Request, res: Response) => {
        const { organizationId } = getAuthUser(req);
        const data = await OfferService.withdrawOffer(req.params.id, organizationId!);
        await audit(req, 'offer.withdrawn', data.candidateId);
        res.json({ success: true, data });
    })
);

export { router as offerRouter };
