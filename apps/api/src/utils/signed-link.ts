import crypto from 'crypto';
import { z } from 'zod';
import { env } from '@/config/env';
import { secretsMatch } from './secrets';

type Purpose = 'booking' | 'offer' | 'verify-email';

const sign = (purpose: Purpose, id: string, version: number) =>
    crypto
        .createHmac('sha256', env.JWT_SECRET)
        .update(`link:${purpose}:${id}:${version}`)
        .digest('base64url');

/**
 * Key for a link that opens one thing without signing in. The same id and
 * version always give the same key, so a link can be copied again later.
 * Raising the version stops the older links.
 */
export const linkKey = (purpose: Purpose, id: string, version = 0) =>
    `${id}.${version}.${sign(purpose, id, version)}`;

export function readLinkKey(purpose: Purpose, key: string) {
    const [id, version, signature] = key.split('.');
    if (!/^[a-f\d]{24}$/.test(id ?? '') || !/^\d{1,15}$/.test(version ?? '')) return null;
    if (!secretsMatch(signature, sign(purpose, id, Number(version)))) return null;
    return { id, version: Number(version) };
}

export const linkKeySchema = z.object({ key: z.string().min(20).max(200) });

export const webUrl = (path: string) => `${env.FRONTEND_URL.replace(/\/$/, '')}${path}`;
