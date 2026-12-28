import rateLimit from 'express-rate-limit';
import { env } from '@/config/env';

const skipInTest = () => env.NODE_ENV === 'test';

export const publicFormLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    skip: skipInTest,
    message: {
        success: false,
        error: 'Too many requests. Please wait before submitting again.',
        code: 'RATE_LIMITED',
    },
});

/** Reading public pages. Many people can share one address, such as an office or a campus. */
export const publicReadLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
    skip: skipInTest,
    message: {
        success: false,
        error: 'Too many requests. Please wait a few minutes and try again.',
        code: 'RATE_LIMITED',
    },
});

/** Counted apart from the pages, so a picture never uses up someone's chance to read them. */
export const logoLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 600,
    standardHeaders: true,
    legacyHeaders: false,
    skip: skipInTest,
});

export const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    skip: skipInTest,
    message: {
        success: false,
        error: 'Too many auth attempts. Please wait before trying again.',
        code: 'RATE_LIMITED',
    },
});
