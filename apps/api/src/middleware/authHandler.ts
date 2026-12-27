import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '@/config/env';
import { AppError } from './errorHandler';
import { Membership } from '@/modules/organizations/membership.model';
import { Session } from '@/modules/auth/session.model';
import type { MembershipRole } from '@/types';

export const protect = async (req: Request, _res: Response, next: NextFunction) => {
    try {
        const [scheme, token] = req.headers.authorization?.split(' ') ?? [];
        if (scheme !== 'Bearer' || !token) {
            throw new AppError('Not authorized to access this route', 401, 'UNAUTHENTICATED');
        }

        let decoded: jwt.JwtPayload;
        try {
            decoded = jwt.verify(token, env.JWT_SECRET) as jwt.JwtPayload;
        } catch {
            throw new AppError('Your session has expired. Sign in again.', 401, 'INVALID_TOKEN');
        }
        if (!decoded.userId || !decoded.organizationId || !decoded.sid) {
            throw new AppError('A valid workspace session is required', 401, 'INVALID_SESSION');
        }

        const [session, membership] = await Promise.all([
            Session.exists({ _id: decoded.sid, userId: decoded.userId, revokedAt: null }),
            Membership.findOne({
                userId: decoded.userId,
                organizationId: decoded.organizationId,
                status: 'active',
            }).lean(),
        ]);
        if (!session) {
            throw new AppError('You have been signed out. Sign in again.', 401, 'INVALID_SESSION');
        }
        if (!membership) {
            throw new AppError('Workspace membership is inactive', 403, 'MEMBERSHIP_INACTIVE');
        }
        (req as any).user = { ...decoded, workspaceRole: membership.role };
        next();
    } catch (error) {
        next(error);
    }
};

export const requireWorkspaceRoles =
    (...allowed: MembershipRole[]) =>
    (req: Request, _res: Response, next: NextFunction) => {
        const role = (req as any).user?.workspaceRole as MembershipRole | undefined;
        if (!role || !allowed.includes(role)) {
            return next(
                new AppError(
                    'You do not have permission for this workspace action',
                    403,
                    'FORBIDDEN'
                )
            );
        }
        next();
    };
