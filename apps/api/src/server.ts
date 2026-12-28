import { createApp } from '@/app';
import { connectDB, disconnectDB } from '@/config/db';
import { env } from '@/config/env';
import { logger } from '@/config/logger';
import { redis } from '@/config/redis';

import { startTaskSubscriber } from '@/services/pubsub.service';
import { startSourcingWorker } from '@/workers/sourcing.worker';
import { startScoringWorker } from '@/workers/scoring.worker';
import { startOutreachWorker } from '@/workers/outreach.worker';
import { resumeLostTasks } from '@/workers/resume-tasks';
import { startInterviewAnalysisWorker } from '@/workers/interview-analysis.worker';

async function bootstrap() {
    await connectDB();
    startTaskSubscriber();

    // Free/single-service deployments can opt into embedded workers. Larger
    // deployments should keep this false and run the dedicated worker process.
    const localWorkers = env.EMBEDDED_WORKERS
        ? [
              startSourcingWorker(),
              startScoringWorker(),
              startOutreachWorker(),
              startInterviewAnalysisWorker(),
          ]
        : [];

    if (env.EMBEDDED_WORKERS) void resumeLostTasks();

    let heartbeatTimer: NodeJS.Timeout | undefined;
    if (env.EMBEDDED_WORKERS) {
        const heartbeat = async () => {
            await redis
                .setex('worker:heartbeat', 45, new Date().toISOString())
                .catch(error => logger.warn('Worker heartbeat failed', { error: error.message }));
        };
        await heartbeat();
        heartbeatTimer = setInterval(() => void heartbeat(), 15_000);
    }

    const app = createApp();
    const server = app.listen(env.PORT, () => {
        logger.info(`🚀  API server running on http://localhost:${env.PORT}`);
        logger.info(`📚  Swagger docs at http://localhost:${env.PORT}/api/docs`);
        logger.info(`⚙️   Bull Board at http://localhost:${env.PORT}/admin/queues`);
        logger.info(`🌿  Environment: ${env.NODE_ENV}`);
    });

    const shutdown = async (signal: string) => {
        logger.info(`${signal} received — shutting down gracefully`);

        if (heartbeatTimer) {
            clearInterval(heartbeatTimer);
            await redis.del('worker:heartbeat');
        }

        server.close(async () => {
            await Promise.allSettled(localWorkers.map(worker => worker.close()));
            await disconnectDB();
            logger.info('✅  Server shut down cleanly');
            process.exit(0);
        });

        setTimeout(() => {
            logger.error('Forced shutdown after timeout');
            process.exit(1);
        }, 10_000);
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('uncaughtException', err => {
        logger.error('Uncaught Exception', { error: err.message, stack: err.stack });
        process.exit(1);
    });
    process.on('unhandledRejection', reason => {
        // A dropped database or Redis call is not a reason to stop serving everyone.
        logger.error('Unhandled Rejection', {
            reason: reason instanceof Error ? (reason.stack ?? reason.message) : String(reason),
        });
    });
}

bootstrap().catch(error => {
    logger.error('Startup failed', {
        reason: error instanceof Error ? error.stack : String(error),
    });
    process.exit(1);
});
