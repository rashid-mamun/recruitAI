import mongoose, { Schema } from 'mongoose';
import type { IJobDocument, JobType, JobStatus } from '@/types';

const JobSchema = new Schema<IJobDocument>(
    {
        organizationId: {
            type: Schema.Types.ObjectId,
            ref: 'Organization',
            default: null,
            index: true,
        },
        title: {
            type: String,
            required: [true, 'Job title is required'],
            trim: true,
            maxlength: [200, 'Title must be under 200 characters'],
        },
        description: {
            type: String,
            required: [true, 'Job description is required'],
            trim: true,
        },
        requirements: {
            type: [String],
            default: [],
        },
        location: {
            type: String,
            required: [true, 'Location is required'],
            trim: true,
        },
        type: {
            type: String,
            enum: ['full-time', 'part-time', 'contract', 'internship'] satisfies JobType[],
            default: 'full-time',
        },
        status: {
            type: String,
            enum: ['active', 'paused', 'closed'] satisfies JobStatus[],
            default: 'active',
        },
        sourcingQueries: {
            type: [String],
            default: [],
        },
        /** Shown on the careers page, where anyone can apply. */
        isPublic: { type: Boolean, default: false },
        publishedAt: { type: Date, default: null },
        publishedBy: { type: String, default: null },
        deletedAt: {
            type: Date,
            default: null,
        },
    },
    {
        timestamps: true,
        toJSON: { virtuals: true },
        toObject: { virtuals: true },
    }
);

JobSchema.index({ status: 1 });
JobSchema.index({ organizationId: 1, status: 1, createdAt: -1 });
JobSchema.index({ createdAt: -1 });
JobSchema.index({ title: 'text', description: 'text' });

JobSchema.pre(/^find/, function (this: mongoose.Query<unknown, IJobDocument>) {
    // Archived roles stay out of every query that does not ask for them.
    if (this.getFilter().deletedAt === undefined) this.where({ deletedAt: null });
});

export const Job = mongoose.model<IJobDocument>('Job', JobSchema);
