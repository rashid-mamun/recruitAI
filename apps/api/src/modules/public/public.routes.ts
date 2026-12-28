import { Router, IRouter, type Request, type Response } from 'express';
import * as PublicController from './public.controller';
import { asyncHandler } from '@/middleware/errorHandler';
import { logoLimiter, publicFormLimiter, publicReadLimiter } from '@/middleware/rateLimiters';
import * as Careers from '@/modules/careers/careers.service';
import { applicationSchema } from '@/modules/careers/careers.schema';
import * as Booking from '@/modules/interviews/booking.service';
import { chooseTimeSchema, otherTimesSchema } from '@/modules/interviews/interview.schema';
import * as Offers from '@/modules/offers/offer.service';
import { acceptOfferSchema, declineOfferSchema } from '@/modules/offers/offer.schema';
import { linkKeySchema } from '@/utils/signed-link';
import { readLogo } from '@/modules/organizations/organization.logo';
import { previewInvite } from '@/modules/organizations/organization.service';
import { acceptInviteSchema } from '@/modules/organizations/organization.schema';

const router: IRouter = Router();
const json = (handle: (req: Request) => Promise<unknown>) =>
    asyncHandler(async (req: Request, res: Response) => {
        res.json({ success: true, data: await handle(req) });
    });

router.post('/demo-requests', publicFormLimiter, PublicController.createDemoRequest);
router.post('/contact', publicFormLimiter, PublicController.createContactRequest);
router.post(
    '/invites/preview',
    publicReadLimiter,
    json(req => previewInvite(acceptInviteSchema.parse(req.body).token))
);

router.get(
    '/careers/:slug',
    publicReadLimiter,
    json(req => Careers.getCareersPage(req.params.slug))
);
router.get(
    '/careers/:slug/logo/:version',
    logoLimiter,
    asyncHandler(async (req, res) => {
        const { type, buffer } = await readLogo(req.params.slug, req.params.version);
        // A new logo gets a new address, so this one never changes.
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.type(type).send(buffer);
    })
);
router.get(
    '/careers/:slug/jobs/:jobId',
    publicReadLimiter,
    json(req => Careers.getOpenRole(req.params.slug, req.params.jobId))
);
router.post(
    '/careers/:slug/jobs/:jobId/apply',
    publicFormLimiter,
    json(async req => {
        const { slug, jobId } = req.params;
        await Careers.apply(slug, jobId, applicationSchema.parse(req.body));
        return { received: true };
    })
);

// Links from an email. The key travels in the body, so it stays out of server logs.
router.post(
    '/bookings/view',
    publicReadLimiter,
    json(req => Booking.viewBooking(linkKeySchema.parse(req.body).key))
);
router.post(
    '/bookings/choose',
    publicFormLimiter,
    json(req => {
        const { key, time } = chooseTimeSchema.parse(req.body);
        return Booking.chooseTime(key, time);
    })
);
router.post(
    '/bookings/other-times',
    publicFormLimiter,
    json(async req => {
        const { key, note } = otherTimesSchema.parse(req.body);
        await Booking.askForOtherTimes(key, note);
        return { received: true };
    })
);
router.post(
    '/offers/view',
    publicReadLimiter,
    json(req => Offers.viewOffer(linkKeySchema.parse(req.body).key))
);
router.post(
    '/offers/accept',
    publicFormLimiter,
    json(req => {
        const { key, name } = acceptOfferSchema.parse(req.body);
        return Offers.answerOffer(key, { accept: true, name });
    })
);
router.post(
    '/offers/decline',
    publicFormLimiter,
    json(req => {
        const { key, note } = declineOfferSchema.parse(req.body);
        return Offers.answerOffer(key, { accept: false, note });
    })
);

const adminRouter: IRouter = Router();

adminRouter.get('/demo-requests', PublicController.listPublicLeads);

export { router as publicRouter, adminRouter as publicAdminRouter };
