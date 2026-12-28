import crypto from 'crypto';
import { Organization } from './organization.model';
import { requireManageAccess } from './organization.service';
import { careersLogo, type CareersLogo } from './workspace-settings';
import { getStorageProvider } from '@/modules/files/storage.provider';
import { scanFile } from '@/modules/files/file-scan.service';
import { NotFoundError, ValidationError } from '@/middleware/errorHandler';
import { logger } from '@/config/logger';

const MAX_BYTES = 1024 * 1024;

/** Decided by the first bytes. The name and type somebody sends can say anything. */
function imageType(buffer: Buffer): CareersLogo['type'] | null {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (buffer.subarray(0, 8).equals(png)) return 'image/png';
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
    return null;
}

export async function saveLogo(userId: string, organizationId: string, contentBase64: string) {
    await requireManageAccess(userId, organizationId, true);
    const buffer = Buffer.from(contentBase64, 'base64');
    if (buffer.byteLength > MAX_BYTES)
        throw new ValidationError('The logo must be 1 MB or smaller');
    const type = imageType(buffer);
    if (!type) throw new ValidationError('The logo must be a PNG or JPG picture');
    const scan = await scanFile(buffer, 'logo');
    if (scan.status === 'infected') throw new ValidationError('This file was refused by the scan');

    const version = crypto.randomBytes(12).toString('hex');
    const key = `logo/${organizationId}-${version}.${type === 'image/png' ? 'png' : 'jpg'}`;
    const stored = await getStorageProvider().put(key, buffer);
    const logo: CareersLogo = { key: stored.key, provider: stored.provider, type, version };
    return swapLogo(organizationId, { $set: { 'settings.careers.logo': logo } });
}

export async function removeLogo(userId: string, organizationId: string) {
    await requireManageAccess(userId, organizationId, true);
    return swapLogo(organizationId, { $unset: { 'settings.careers.logo': '' } });
}

async function swapLogo(organizationId: string, update: Record<string, unknown>) {
    const before = await Organization.findByIdAndUpdate(organizationId, update).lean();
    if (!before) throw new NotFoundError('Organization');
    const old = careersLogo(before as any);
    if (old) {
        // The page already shows the new one. A file left behind harms nobody.
        await getStorageProvider(old.provider)
            .delete(old.key)
            .catch(error => logger.warn('Old logo not deleted', { error: String(error) }));
    }
    return Organization.findById(organizationId).lean();
}

export async function readLogo(slug: string, version: string) {
    const organization = await Organization.findOne({ slug: slug.toLowerCase(), status: 'active' })
        .select('settings')
        .lean();
    const logo = careersLogo(organization as any);
    if (!logo || logo.version !== version) throw new NotFoundError('Logo');
    try {
        return { type: logo.type, buffer: await getStorageProvider(logo.provider).get(logo.key) };
    } catch (error) {
        logger.warn('Logo could not be read', { error: String(error) });
        throw new NotFoundError('Logo');
    }
}
