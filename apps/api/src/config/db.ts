import mongoose from 'mongoose';
import { env } from './env';
import { logger } from './logger';

/**
 * Older guides put these in the connection string. They did nothing for years,
 * and the current driver refuses to connect when it sees one.
 */
const RETIRED_OPTIONS = /^(useNewUrlParser|useUnifiedTopology|useCreateIndex|useFindAndModify)=/i;

export function mongoUri(uri: string): string {
    const start = uri.indexOf('?');
    if (start === -1) return uri;
    const options = uri
        .slice(start + 1)
        .split('&')
        .filter(option => option && !RETIRED_OPTIONS.test(option));
    return uri.slice(0, start) + (options.length ? `?${options.join('&')}` : '');
}

/** Why a connection failed, for the log, without the username and password. */
export function connectionProblem(error: unknown): string {
    const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    return text.replace(/\/\/[^\s/]*@/g, '//***@');
}

export async function connectDB(): Promise<void> {
    try {
        mongoose.set('strictQuery', true);

        mongoose.connection.on('connected', () => {
            logger.info('✅  MongoDB connected', {
                uri: env.MONGODB_URI.replace(/\/\/.*@/, '//***@'),
            });
        });

        mongoose.connection.on('error', err => {
            logger.error('MongoDB connection error', { reason: connectionProblem(err) });
        });

        mongoose.connection.on('disconnected', () => {
            logger.warn('MongoDB disconnected — retrying...');
        });

        await mongoose.connect(mongoUri(env.MONGODB_URI), {
            serverSelectionTimeoutMS: 5000,
            maxPoolSize: 10,
        });
        await dropReplacedIndexes();
    } catch (error) {
        logger.error('❌  Failed to connect to MongoDB', { reason: connectionProblem(error) });
        process.exit(1);
    }
}

/** Mongoose adds indexes but never removes one, so an index we replaced is dropped here. */
async function dropReplacedIndexes(): Promise<void> {
    await mongoose.connection
        .collection('candidates')
        .dropIndex('organizationId_1_jobId_1_linkedinUrl_1')
        .then(() => logger.info('Dropped the old candidate profile index'))
        // Already gone, or a new database.
        .catch(() => undefined);
}

export async function disconnectDB(): Promise<void> {
    await mongoose.disconnect();
    logger.info('MongoDB disconnected gracefully');
}
