import mongoose, { Schema } from 'mongoose';
import type { ICandidateDocument, CandidateStatus } from '@/types';
import { StageChange } from './stage-change.model';

const CandidateSchema = new Schema<ICandidateDocument>(
    {
        organizationId: {
            type: Schema.Types.ObjectId,
            ref: 'Organization',
            default: null,
            index: true,
        },
        jobId: {
            type: Schema.Types.ObjectId,
            ref: 'Job',
            required: true,
        },
        name: {
            type: String,
            required: true,
            trim: true,
        },
        email: {
            type: String,
            trim: true,
            lowercase: true,
            default: null,
        },
        phone: { type: String, trim: true, default: '' },
        currentCompany: { type: String, trim: true, default: '' },
        currentTitle: { type: String, trim: true, default: '' },
        linkedinUrl: { type: String, trim: true },
        headline: {
            type: String,
            default: '',
            trim: true,
        },
        summary: {
            type: String,
            default: '',
        },
        skills: {
            type: [String],
            default: [],
        },
        experience: {
            type: String,
            default: '',
        },
        location: {
            type: String,
            default: '',
            trim: true,
        },
        source: {
            type: String,
            default: 'manual',
        },
        starred: {
            type: Boolean,
            default: false,
        },
        tags: {
            type: [String],
            default: [],
        },
        notes: {
            type: String,
            default: '',
        },
        resumeFileId: {
            type: Schema.Types.ObjectId,
            ref: 'FileAsset',
            default: null,
        },
        resumeText: {
            type: String,
            default: '',
        },
        portfolioUrl: { type: String, trim: true, default: '' },
        githubUrl: { type: String, trim: true, default: '' },
        sourceDetails: { type: Schema.Types.Mixed, default: {} },
        consentStatus: {
            type: String,
            enum: ['unknown', 'granted', 'withdrawn'],
            default: 'unknown',
        },
        privacyRegion: { type: String, trim: true, default: '' },
        ownerUserId: { type: String, default: null, index: true },
        assignedRecruiterIds: { type: [String], default: [] },
        lastActivityAt: { type: Date, default: null, index: true },
        status: {
            type: String,
            enum: [
                'new',
                'sourced',
                'scored',
                'contacted',
                'interested',
                'responded',
                'scheduling',
                'hired',
                'rejected',
                'not_interested',
            ] satisfies CandidateStatus[],
            default: 'new',
        },
        score: {
            value: { type: Number, min: 0, max: 100 },
            reasoning: { type: String },
            strengths: { type: [String], default: [] },
            weaknesses: { type: [String], default: [] },
            cachedAt: { type: Date },
            source: {
                type: String,
                enum: ['ai', 'fallback'],
                default: 'ai',
            },
        },
        /** When the person came into their current stage. */
        stageSince: { type: Date, default: Date.now },
        /** Set when they applied themselves on the careers page. */
        appliedAt: { type: Date, default: null },
        scoredAt: { type: Date },
        contactedAt: { type: Date },
        respondedAt: { type: Date },
        hiredAt: { type: Date },
        outreachMessages: [
            {
                type: Schema.Types.ObjectId,
                ref: 'Message',
            },
        ],
    },
    {
        timestamps: true,
        toJSON: { virtuals: true },
        toObject: { virtuals: true },
    }
);

// Only real links have to be unique. People added by hand may not have one.
CandidateSchema.index(
    { organizationId: 1, jobId: 1, linkedinUrl: 1 },
    {
        name: 'unique_profile_per_job',
        unique: true,
        partialFilterExpression: { linkedinUrl: { $gt: '' } },
    }
);
CandidateSchema.index({ jobId: 1, status: 1 });
CandidateSchema.index({ organizationId: 1, status: 1, createdAt: -1 });
CandidateSchema.index({ organizationId: 1, email: 1 }, { sparse: true });
CandidateSchema.index({ organizationId: 1, name: 1, currentCompany: 1, currentTitle: 1 });
CandidateSchema.index({ organizationId: 1, 'score.value': -1 });
CandidateSchema.index({ organizationId: 1, jobId: 1, 'score.value': -1 });
CandidateSchema.index({ createdAt: -1 });

/**
 * Note every stage change here, because people, background work and email all
 * move candidates. A change is written down only when the stage really differs.
 */
const moving = new WeakMap<object, any[]>();
const STAGE_UPDATES = ['updateOne', 'updateMany', 'findOneAndUpdate'] as const;

CandidateSchema.pre(STAGE_UPDATES as any, async function (this: mongoose.Query<any, any>) {
    const update = this.getUpdate() as Record<string, any> | null;
    const next = update?.$set?.status ?? update?.status;
    if (!next) return;
    const people = await this.model
        .find(this.getFilter())
        .select('status stageSince organizationId jobId')
        .lean();
    moving.set(
        this,
        people.filter(person => person.status !== next).map(person => ({ ...person, next }))
    );
});

CandidateSchema.post(STAGE_UPDATES as any, async function (this: mongoose.Query<any, any>) {
    const people = moving.get(this);
    if (!people?.length) return;
    const now = new Date();
    await Promise.all([
        StageChange.insertMany(
            people.map(person => ({
                organizationId: person.organizationId,
                jobId: person.jobId,
                candidateId: person._id,
                from: person.status,
                to: person.next,
                hours: person.stageSince
                    ? (now.getTime() - person.stageSince.getTime()) / 3_600_000
                    : null,
            }))
        ),
        this.model.collection.updateMany(
            { _id: { $in: people.map(person => person._id) } },
            { $set: { stageSince: now } }
        ),
    ]);
});

export const Candidate = mongoose.model<ICandidateDocument>('Candidate', CandidateSchema);
