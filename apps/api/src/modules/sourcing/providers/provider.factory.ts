import { env } from '@/config/env';
import { AppError } from '@/middleware/errorHandler';
import type { SourcingProvider } from './provider.interface';
import { duckduckgoProvider } from './duckduckgo.provider';
import { mockProvider } from './mock.provider';
import { serperProvider } from './serper.provider';
import { puppeteerProvider } from './puppeteer.provider';

const PROVIDERS = {
    serper: serperProvider,
    puppeteer: puppeteerProvider,
    duckduckgo: duckduckgoProvider,
    mock: mockProvider,
};

export function createSourcingProvider(): SourcingProvider {
    const chosen = env.SOURCING_PROVIDER && PROVIDERS[env.SOURCING_PROVIDER];
    if (chosen) return chosen;
    if (env.SERPER_API_KEY) return serperProvider;
    if (env.NODE_ENV !== 'production') return mockProvider;
    throw new AppError(
        'Candidate search is not set up. Add a search provider key, or add candidates yourself.',
        503,
        'SOURCING_NOT_CONFIGURED'
    );
}
