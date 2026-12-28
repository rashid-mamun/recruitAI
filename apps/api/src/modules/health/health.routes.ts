import { Router, Request, Response, IRouter } from 'express';
import mongoose from 'mongoose';
import { redis } from '@/config/redis';
import { env } from '@/config/env';

const router: IRouter = Router();

/**
 * @swagger
 * tags:
 *   name: Health
 *   description: System health and readiness checks
 */

/**
 * @swagger
 * /api/health:
 *   get:
 *     summary: Basic health check
 *     tags: [Health]
 *     responses:
 *       200:
 *         description: System is healthy
 */
function livenessPayload() {
    return {
        success: true,
        data: {
            status: 'ok',
            uptime: process.uptime(),
            environment: env.NODE_ENV,
            timestamp: new Date().toISOString(),
        },
    };
}

/** Redis commands wait for a reconnect, so without this a readiness check would hang. */
function withTimeout<T>(work: Promise<T>, ms = 2000): Promise<T> {
    let timer: NodeJS.Timeout;
    const timeout = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('Timed out')), ms);
    });
    return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

router.get('/', (_req: Request, res: Response) => {
    res.json(livenessPayload());
});

router.get('/live', (_req: Request, res: Response) => {
    res.json(livenessPayload());
});

router.get('/ready', async (_req: Request, res: Response) => {
    const checks = {
        mongodb: false,
        redis: false,
        worker: false,
    };

    try {
        checks.mongodb = mongoose.connection.readyState === 1;
    } catch {
        checks.mongodb = false;
    }

    try {
        const pong = await withTimeout(redis.ping());
        checks.redis = pong === 'PONG';
        checks.worker = Boolean(await withTimeout(redis.get('worker:heartbeat')));
    } catch {
        checks.redis = false;
    }

    const allHealthy =
        checks.mongodb && checks.redis && (env.NODE_ENV !== 'production' || checks.worker);

    res.status(allHealthy ? 200 : 503).json({
        success: allHealthy,
        data: {
            status: allHealthy ? 'ready' : 'not_ready',
            checks,
            uptime: process.uptime(),
            environment: env.NODE_ENV,
            timestamp: new Date().toISOString(),
        },
    });
});

export { router as healthRouter };
