import mongoose, { Schema } from 'mongoose';
import bcrypt from 'bcrypt';
import type { IUserDocument, UserRole } from '@/types';

const UserSchema = new Schema<IUserDocument>(
    {
        email: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true,
        },
        password: {
            type: String,
            required: function (this: IUserDocument) {
                return this.authProvider !== 'google';
            },
            select: false,
        },
        authProvider: {
            type: String,
            enum: ['email', 'google'],
            default: 'email',
        },
        googleId: {
            type: String,
            sparse: true,
            index: true,
        },
        name: {
            type: String,
            required: true,
        },
        role: {
            type: String,
            enum: ['admin', 'recruiter'] satisfies UserRole[],
            default: 'recruiter',
        },
        defaultOrganizationId: {
            type: Schema.Types.ObjectId,
            ref: 'Organization',
            default: null,
            index: true,
        },
        emailVerified: {
            type: Boolean,
            default: false,
        },
        /** Only set for accounts that were asked to confirm, so older accounts are never blocked. */
        verificationSentAt: { type: Date, default: null },
        failedLoginAttempts: {
            type: Number,
            default: 0,
        },
        lockedUntil: {
            type: Date,
            default: null,
            index: true,
        },
        resetPasswordTokenHash: {
            type: String,
            default: null,
            select: false,
            index: true,
        },
        resetPasswordExpiresAt: {
            type: Date,
            default: null,
            select: false,
        },
    },
    {
        timestamps: true,
    }
);

UserSchema.pre<IUserDocument>('save', async function () {
    if (!this.isModified('password') || !this.password) return;
    this.password = await bcrypt.hash(this.password, 10);
});

UserSchema.methods.comparePassword = async function (candidatePassword: string): Promise<boolean> {
    return bcrypt.compare(candidatePassword, this.password);
};

export const User = mongoose.model<IUserDocument>('User', UserSchema);
