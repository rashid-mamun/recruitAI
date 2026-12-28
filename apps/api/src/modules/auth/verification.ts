import type { NextFunction, Request, Response } from 'express';
import { User } from './user.model';
import { AppError } from '@/middleware/errorHandler';
import { isEmailDeliveryConfigured, sendVerificationEmail } from '@/services/email.service';
import { linkKey, readLinkKey, webUrl } from '@/utils/signed-link';
import { getAuthUser } from '@/utils/tenant';
import type { IUser } from '@/types';

const VALID_MS = 7 * 24 * 60 * 60 * 1000;
const RESEND_MS = 60 * 1000;

/** Without email nobody can confirm, so nobody is asked to. */
export const needsVerification = (user: Pick<IUser, 'emailVerified'>) =>
    isEmailDeliveryConfigured() && !user.emailVerified;

export async function startVerification(user: Pick<IUser, '_id' | 'email' | 'name'>) {
    if (!isEmailDeliveryConfigured()) return;
    // The version in the link is the moment it stops working.
    const key = linkKey('verify-email', user._id.toString(), Date.now() + VALID_MS);
    const sent = await sendVerificationEmail({
        email: user.email,
        name: user.name,
        verifyUrl: webUrl(`/verify-email#${key}`),
    });
    // Someone who was never sent a link must not be held back by it.
    if (sent) await User.updateOne({ _id: user._id }, { $set: { verificationSentAt: new Date() } });
    return sent;
}

export async function resendVerification(userId: string) {
    if (!isEmailDeliveryConfigured()) {
        throw new AppError('Email is not set up on this server.', 503, 'EMAIL_NOT_CONFIGURED');
    }
    const user = await User.findById(userId).lean();
    if (!user) throw new AppError('User not found', 404, 'NOT_FOUND');
    if (user.emailVerified) return;
    if (user.verificationSentAt && Date.now() - user.verificationSentAt.getTime() < RESEND_MS) {
        throw new AppError(
            'We just sent a link. Check your inbox, and try again in a minute.',
            429,
            'VERIFICATION_JUST_SENT'
        );
    }
    if (!(await startVerification(user as unknown as IUser))) {
        throw new AppError(
            'The email could not be sent. Try again in a moment.',
            502,
            'EMAIL_DELIVERY_FAILED'
        );
    }
}

export async function confirmEmail(key: string) {
    const link = readLinkKey('verify-email', key);
    if (!link || link.version < Date.now()) {
        throw new AppError(
            'This link does not work any more. Sign in and ask for a new one.',
            400,
            'INVALID_VERIFICATION_LINK'
        );
    }
    await User.updateOne({ _id: link.id }, { $set: { emailVerified: true } });
}

/** Stops new accounts from writing to other people before they confirm their own address. */
export async function requireVerifiedEmail(req: Request, _res: Response, next: NextFunction) {
    try {
        if (isEmailDeliveryConfigured()) {
            const user = await User.findById(getAuthUser(req).userId)
                .select('emailVerified verificationSentAt')
                .lean();
            if (user?.verificationSentAt && !user.emailVerified) {
                throw new AppError(
                    'Confirm your email address first. We sent you a link.',
                    403,
                    'EMAIL_NOT_VERIFIED'
                );
            }
        }
        next();
    } catch (error) {
        next(error);
    }
}
