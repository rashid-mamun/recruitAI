import { withLogo } from '@/modules/organizations/workspace-settings';
import jwt from 'jsonwebtoken';
import axios from 'axios';
import crypto from 'crypto';
import { User } from './user.model';
import { Session } from './session.model';
import { env } from '@/config/env';
import { AppError, ConflictError } from '@/middleware/errorHandler';
import {
    acceptInvite,
    previewInvite,
    ensureDefaultOrganization,
    createDefaultOrganizationForUser,
} from '@/modules/organizations/organization.service';
import { isEmailDeliveryConfigured, sendPasswordResetEmail } from '@/services/email.service';
import { needsVerification, startVerification } from './verification';
import type { RegisterDto, LoginDto, GoogleLoginDto } from './auth.schema';
import type { IOrganization } from '@/types';
import { Membership } from '@/modules/organizations/membership.model';
import { Organization } from '@/modules/organizations/organization.model';

/**
 * User response (without password)
 */
interface UserResponse {
    id: string;
    name: string;
    email: string;
    role: string;
    /** True when the person still has to open the link we emailed. */
    needsVerification: boolean;
    defaultOrganizationId?: string | null;
    organization?: IOrganization | null;
}

interface AuthResult {
    user: UserResponse;
    token: string;
    refreshToken: string;
}

const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

interface GoogleTokenInfo {
    sub: string;
    aud: string;
    email: string;
    email_verified: 'true' | 'false' | boolean;
    name?: string;
}

const ACCESS_TOKEN_TTL = '15m';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Short-lived access token. `sid` ties it to a session, so signing out or
 * resetting the password ends access at once instead of when the token expires.
 */
function generateToken(
    userId: string,
    role: string,
    organizationId: string,
    sessionId: string
): string {
    return jwt.sign({ userId, role, organizationId, sid: sessionId }, env.JWT_SECRET, {
        expiresIn: ACCESS_TOKEN_TTL,
    });
}

/**
 * Format user for response (omit password)
 */
function formatUserResponse(user: any, organization?: IOrganization | null): UserResponse {
    return {
        id: user._id as unknown as string,
        name: user.name,
        email: user.email,
        role: user.role,
        needsVerification: needsVerification(user),
        defaultOrganizationId: user.defaultOrganizationId?.toString?.() ?? null,
        organization: withLogo(organization),
    };
}

/**
 * Register a new user
 */
export async function registerUser(
    dto: RegisterDto,
    context: { userAgent?: string; ip?: string } = {}
): Promise<AuthResult> {
    const userExists = await User.findOne({ email: dto.email });
    if (userExists) {
        throw new ConflictError('User already exists with this email');
    }

    if (dto.inviteToken) {
        const invite = await previewInvite(dto.inviteToken);
        if (invite.email !== dto.email.toLowerCase()) {
            throw new AppError(
                'This invite was sent to a different email address',
                403,
                'INVITE_EMAIL_MISMATCH'
            );
        }
    }

    const user = await User.create({
        name: dto.name,
        email: dto.email,
        password: dto.password,
        role: 'recruiter',
        // The workspace that invited them vouches for this address.
        emailVerified: Boolean(dto.inviteToken),
    });

    // Someone who was invited joins that workspace, and does not need an empty one of their own.
    if (dto.inviteToken) {
        const { organizationId } = await acceptInvite(dto.inviteToken, user._id.toString());
        const organization = await ensureDefaultOrganization(user, organizationId.toString());
        user.defaultOrganizationId = organization._id as any;
        return startSession(user, organization, context);
    }

    const organization = await createDefaultOrganizationForUser(user);
    user.defaultOrganizationId = organization._id as any;
    await startVerification(user as any);

    return startSession(user, organization, context);
}

/**
 * Login a user
 */
export async function loginUser(
    dto: LoginDto,
    context: { userAgent?: string; ip?: string } = {}
): Promise<AuthResult> {
    if (!dto.email || !dto.password) {
        throw new AppError('Please provide email and password', 400);
    }

    const user = await User.findOne({ email: dto.email }).select('+password');
    if (!user || !user.password) {
        throw new AppError('Invalid credentials', 401);
    }

    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
        throw new AppError(
            'Too many incorrect attempts. Try again in 15 minutes or reset your password.',
            423,
            'ACCOUNT_LOCKED'
        );
    }

    if (!(await user.comparePassword(dto.password))) {
        user.failedLoginAttempts = (user.failedLoginAttempts ?? 0) + 1;
        if (user.failedLoginAttempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
            user.lockedUntil = new Date(Date.now() + LOCKOUT_MS);
        }
        await user.save();
        throw new AppError('Invalid credentials', 401);
    }

    if (user.failedLoginAttempts || user.lockedUntil) {
        user.failedLoginAttempts = 0;
        user.lockedUntil = null;
        await user.save();
    }

    const organization = await ensureDefaultOrganization(user);
    return startSession(user, organization, context);
}

/**
 * Login or create a user from a verified Google ID token.
 */
export async function loginWithGoogle(
    dto: GoogleLoginDto,
    context: { userAgent?: string; ip?: string } = {}
): Promise<AuthResult> {
    if (!env.GOOGLE_CLIENT_ID) {
        throw new AppError(
            'Google sign-in is temporarily unavailable',
            503,
            'AUTH_PROVIDER_UNAVAILABLE'
        );
    }

    let profile: GoogleTokenInfo;
    try {
        const { data } = await axios.get<GoogleTokenInfo>(
            'https://oauth2.googleapis.com/tokeninfo',
            {
                params: { id_token: dto.credential },
                timeout: 5000,
            }
        );
        profile = data;
    } catch {
        throw new AppError('Unable to verify Google sign-in', 401, 'GOOGLE_AUTH_FAILED');
    }

    if (profile.aud !== env.GOOGLE_CLIENT_ID) {
        throw new AppError('Unable to verify Google sign-in', 401, 'GOOGLE_AUTH_FAILED');
    }

    if (profile.email_verified !== true && profile.email_verified !== 'true') {
        throw new AppError('Unable to verify Google sign-in', 401, 'GOOGLE_AUTH_FAILED');
    }

    const email = profile.email.toLowerCase();
    const name = profile.name || email.split('@')[0];

    let user = await User.findOne({ email });
    if (!user) {
        user = await User.create({
            name,
            email,
            authProvider: 'google',
            googleId: profile.sub,
            emailVerified: true,
            role: 'recruiter',
        });
        const organization = await createDefaultOrganizationForUser(user);
        user.defaultOrganizationId = organization._id as any;
    } else {
        if (user.authProvider !== 'google' || !user.googleId) {
            throw new ConflictError(
                'An account with this email already uses password sign-in. Sign in with email and password.',
                'AUTH_PROVIDER_CONFLICT'
            );
        }
        if (user.googleId !== profile.sub) {
            throw new AppError(
                'This Google identity does not match the existing account',
                401,
                'GOOGLE_IDENTITY_MISMATCH'
            );
        }
    }

    const organization = await ensureDefaultOrganization(user);
    return startSession(user, organization, context);
}

export async function refreshSession(
    refreshToken: string,
    context: { userAgent?: string; ip?: string } = {}
): Promise<AuthResult> {
    const nextRefreshToken = newRefreshToken();
    // Swapping the hash in one step means a refresh token can only be used once.
    const session = await Session.findOneAndUpdate(
        {
            refreshTokenHash: hashRefreshToken(refreshToken),
            revokedAt: null,
            expiresAt: { $gt: new Date() },
        },
        {
            $set: {
                refreshTokenHash: hashRefreshToken(nextRefreshToken),
                expiresAt: new Date(Date.now() + SESSION_TTL_MS),
                ...(context.userAgent ? { userAgent: context.userAgent.slice(0, 500) } : {}),
                ...(context.ip ? { ip: context.ip } : {}),
            },
        },
        { returnDocument: 'after' }
    );

    if (!session) {
        throw new AppError('Invalid refresh token', 401, 'INVALID_REFRESH_TOKEN');
    }

    const user = await User.findById(session.userId);
    if (!user) {
        throw new AppError('User not found', 404);
    }

    const organization = await ensureDefaultOrganization(
        user,
        session.organizationId?.toString() ?? null
    );
    if (session.organizationId?.toString() !== organization._id.toString()) {
        session.organizationId = organization._id as any;
        await session.save();
    }

    return {
        user: formatUserResponse(user, organization),
        token: generateToken(
            user._id.toString(),
            user.role,
            organization._id.toString(),
            session._id.toString()
        ),
        refreshToken: nextRefreshToken,
    };
}

export async function logout(refreshToken?: string, userId?: string): Promise<void> {
    if (refreshToken) {
        await Session.findOneAndUpdate(
            { refreshTokenHash: hashRefreshToken(refreshToken), revokedAt: null },
            { $set: { revokedAt: new Date() } }
        );
        return;
    }

    if (userId) {
        await Session.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
    }
}

/**
 * Email a reset link. The token must never reach the HTTP response: whoever
 * asks for a reset is not necessarily the owner of the account.
 */
export async function requestPasswordReset(email: string): Promise<void> {
    // Checked before the user lookup so the answer is the same for every address.
    if (env.NODE_ENV === 'production' && !isEmailDeliveryConfigured()) {
        throw new AppError(
            'Password reset is unavailable because email is not set up. Contact your administrator.',
            503,
            'EMAIL_NOT_CONFIGURED'
        );
    }

    const user = await User.findOne({ email: email.toLowerCase() }).select(
        '+resetPasswordTokenHash +resetPasswordExpiresAt'
    );

    if (!user) return;

    const resetToken = crypto.randomBytes(32).toString('base64url');
    user.resetPasswordTokenHash = hashRefreshToken(resetToken);
    user.resetPasswordExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
    await user.save();

    await sendPasswordResetEmail({
        email: user.email,
        name: user.name,
        resetUrl: `${env.FRONTEND_URL}/reset-password?token=${encodeURIComponent(resetToken)}`,
    });
}

export async function confirmPasswordReset(token: string, password: string): Promise<void> {
    const user = await User.findOne({
        resetPasswordTokenHash: hashRefreshToken(token),
        resetPasswordExpiresAt: { $gt: new Date() },
    }).select('+password +resetPasswordTokenHash +resetPasswordExpiresAt');

    if (!user) {
        throw new AppError('Invalid or expired reset token', 400, 'INVALID_RESET_TOKEN');
    }

    user.password = password;
    // Opening the reset link shows that the address is theirs.
    user.emailVerified = true;
    user.resetPasswordTokenHash = null;
    user.resetPasswordExpiresAt = null;
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
    await user.save();

    await Session.updateMany(
        { userId: user._id, revokedAt: null },
        { $set: { revokedAt: new Date() } }
    );
}

/**
 * Get user by ID
 */
export async function getUserById(userId: string): Promise<UserResponse> {
    const user = await User.findById(userId).lean();
    if (!user) {
        throw new AppError('User not found', 404);
    }

    const organization = await ensureDefaultOrganization(user);
    return formatUserResponse(user, organization);
}

export async function switchWorkspace(
    userId: string,
    organizationId: string,
    context: { userAgent?: string; ip?: string } = {}
): Promise<AuthResult> {
    const [user, membership, organization] = await Promise.all([
        User.findById(userId),
        Membership.findOne({ userId, organizationId, status: 'active' }).lean(),
        Organization.findOne({ _id: organizationId, status: 'active' }).lean(),
    ]);
    if (!user || !membership || !organization) {
        throw new AppError('Workspace is unavailable', 404, 'WORKSPACE_NOT_FOUND');
    }
    user.defaultOrganizationId = organization._id as any;
    await user.save();
    return startSession(user, organization as unknown as IOrganization, context);
}

async function startSession(
    user: any,
    organization: IOrganization,
    context: { userAgent?: string; ip?: string } = {}
): Promise<AuthResult> {
    const refreshToken = newRefreshToken();
    const session = await Session.create({
        userId: user._id,
        organizationId: organization._id,
        refreshTokenHash: hashRefreshToken(refreshToken),
        userAgent: context.userAgent?.slice(0, 500) ?? null,
        ip: context.ip ?? null,
        expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    });
    return {
        user: formatUserResponse(user, organization),
        token: generateToken(
            user._id.toString(),
            user.role,
            organization._id.toString(),
            session._id.toString()
        ),
        refreshToken,
    };
}

function newRefreshToken(): string {
    return crypto.randomBytes(48).toString('base64url');
}

function hashRefreshToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
}
