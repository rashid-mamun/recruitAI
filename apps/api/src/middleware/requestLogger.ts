import { Request, Response, NextFunction } from 'express';
import { randomUUID } from 'crypto';
import { logger } from '@/config/logger';
import { recordRequest } from '@/services/metrics.service';

declare global {
    // Express exposes its request type for extension only through this namespace.
    // eslint-disable-next-line @typescript-eslint/no-namespace
    namespace Express {
        interface Request {
            correlationId: string;
            startTime: number;
        }
    }
}

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
    req.correlationId = (req.headers['x-correlation-id'] as string) ?? randomUUID();
    req.startTime = Date.now();

    res.setHeader('x-correlation-id', req.correlationId);

    res.on('finish', () => {
        const duration = Date.now() - req.startTime;
        const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
        recordRequest(req.method, req.route?.path ?? req.originalUrl, res.statusCode, duration);

        logger[level](`${req.method} ${req.originalUrl} ${res.statusCode}`, {
            correlationId: req.correlationId,
            method: req.method,
            path: req.originalUrl,
            statusCode: res.statusCode,
            durationMs: duration,
            userAgent: req.headers['user-agent'],
        });
    });

    next();
}
