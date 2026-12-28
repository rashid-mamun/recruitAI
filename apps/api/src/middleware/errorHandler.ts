import { Request, Response, NextFunction } from 'express';
import { logger } from '@/config/logger';
import { ZodError } from 'zod';
import { reportUnexpectedError } from '@/services/error-monitor.service';

export class AppError extends Error {
    public readonly statusCode: number;
    public readonly code: string;
    public readonly isOperational: boolean;

    constructor(message: string, statusCode = 500, code = 'INTERNAL_ERROR') {
        super(message);
        this.statusCode = statusCode;
        this.code = code;
        this.isOperational = true;
        Error.captureStackTrace(this, this.constructor);
    }
}

export class NotFoundError extends AppError {
    constructor(resource = 'Resource') {
        super(`${resource} not found`, 404, 'NOT_FOUND');
    }
}

export class ValidationError extends AppError {
    constructor(message: string) {
        super(message, 400, 'VALIDATION_ERROR');
    }
}

export class ConflictError extends AppError {
    constructor(message: string, code = 'CONFLICT') {
        super(message, 409, code);
    }
}

export function errorHandler(err: Error, req: Request, res: Response, _next: NextFunction): void {
    if (err instanceof AppError) {
        logger.warn('Operational error', {
            code: err.code,
            message: err.message,
            path: req.path,
            method: req.method,
        });

        res.status(err.statusCode).json({
            success: false,
            error: err.message,
            code: err.code,
        });
        return;
    }

    if (err instanceof ZodError) {
        res.status(400).json({
            success: false,
            error: err.errors[0].message,
            code: 'VALIDATION_ERROR',
        });
        return;
    }

    if (err.name === 'CastError' || err.name === 'BSONError') {
        res.status(400).json({
            success: false,
            error: 'That link or ID is not valid',
            code: 'INVALID_ID',
        });
        return;
    }

    // Body parser errors: malformed JSON, or a body over the size limit.
    const { type, status } = err as Error & { type?: string; status?: number };
    if (type === 'entity.parse.failed' || type === 'entity.too.large') {
        res.status(status ?? 400).json({
            success: false,
            error:
                type === 'entity.too.large'
                    ? 'That file or text is too large'
                    : 'The request could not be read',
            code: type === 'entity.too.large' ? 'PAYLOAD_TOO_LARGE' : 'INVALID_JSON',
        });
        return;
    }

    if ((err as any).code === 11000) {
        res.status(409).json({
            success: false,
            error: 'Duplicate record. This item already exists.',
            code: 'CONFLICT',
        });
        return;
    }

    if (err.message === 'Not allowed by CORS') {
        res.status(403).json({
            success: false,
            error: 'Origin is not allowed by CORS policy',
            code: 'CORS_NOT_ALLOWED',
        });
        return;
    }

    logger.error('Unexpected error', {
        error: err.message,
        stack: err.stack,
        path: req.path,
        method: req.method,
    });
    reportUnexpectedError({
        message: err.message,
        stack: err.stack,
        correlationId: req.correlationId,
        path: req.path,
        method: req.method,
    });

    res.status(500).json({
        success: false,
        error: 'An unexpected error occurred',
        code: 'INTERNAL_ERROR',
    });
}

export const asyncHandler =
    (fn: (req: Request, res: Response, next: NextFunction) => Promise<void>) =>
    (req: Request, res: Response, next: NextFunction): void => {
        Promise.resolve(fn(req, res, next)).catch(next);
    };
