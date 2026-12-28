import crypto from 'crypto';

/** Compare secrets without leaking, through response time, how much of a guess was right. */
export function secretsMatch(given: unknown, expected: string | undefined): boolean {
    if (typeof given !== 'string' || !expected) return false;
    const digest = (value: string) => crypto.createHash('sha256').update(value).digest();
    return crypto.timingSafeEqual(digest(given), digest(expected));
}
