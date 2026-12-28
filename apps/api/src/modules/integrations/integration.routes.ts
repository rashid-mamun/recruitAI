import { Router, type IRouter } from 'express';
import { env } from '@/config/env';
import { AppError, asyncHandler } from '@/middleware/errorHandler';
import { requireWorkspaceRoles } from '@/middleware/authHandler';
import { User } from '@/modules/auth/user.model';
import { isEmailDeliveryConfigured, sendTransactionalEmail } from '@/services/email.service';
import { getAuthUser } from '@/utils/tenant';

const router: IRouter = Router();

/** What is connected on this server, so the app never promises an email that cannot be sent. */
router.get(
    '/integrations',
    asyncHandler(async (_req, res) => {
        const search =
            env.SOURCING_PROVIDER ??
            (env.SERPER_API_KEY ? 'serper' : env.NODE_ENV === 'production' ? null : 'mock');
        res.json({
            success: true,
            data: {
                email: isEmailDeliveryConfigured(),
                ai: Boolean(env.GROQ_API_KEY || env.GEMINI_API_KEY || env.OPENAI_API_KEY),
                candidateSearch: search === 'mock' ? 'sample' : search ? 'live' : 'off',
                payments: env.BILLING_PROVIDER === 'stripe',
            },
        });
    })
);

/** Send a test message to the signed-in person only. */
router.post(
    '/integrations/email/test',
    requireWorkspaceRoles('owner', 'admin'),
    asyncHandler(async (req, res) => {
        if (!isEmailDeliveryConfigured()) {
            throw new AppError('Email is not set up on this server.', 503, 'EMAIL_NOT_CONFIGURED');
        }
        const user = await User.findById(getAuthUser(req).userId).select('email').lean();
        const text = 'Email from RecruitAI works. Candidates and team members can get messages.';
        try {
            await sendTransactionalEmail({
                to: user!.email,
                subject: 'RecruitAI test email',
                html: `<p>${text}</p>`,
                text,
            });
        } catch (error) {
            throw new AppError(
                `The email server refused the message: ${error instanceof Error ? error.message : 'unknown error'}`,
                502,
                'EMAIL_DELIVERY_FAILED'
            );
        }
        res.json({ success: true, data: { sentTo: user!.email } });
    })
);

export { router as integrationRouter };
