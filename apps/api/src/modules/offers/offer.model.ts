import mongoose, { Schema } from 'mongoose';

export type OfferStatus = 'draft' | 'open' | 'accepted' | 'declined' | 'withdrawn';

export interface IOffer {
    _id: mongoose.Types.ObjectId;
    organizationId: mongoose.Types.ObjectId;
    jobId: mongoose.Types.ObjectId;
    candidateId: mongoose.Types.ObjectId;
    title: string;
    salary: string;
    startDate: Date | null;
    /** The last moment the candidate can answer. */
    expiresAt: Date | null;
    letter: string;
    status: OfferStatus;
    /** Whether we emailed it, or someone shared the link by hand. */
    emailed: boolean;
    sentAt: Date | null;
    respondedAt: Date | null;
    /** The name typed to accept. */
    respondedName: string;
    /** Why the candidate said no. */
    note: string;
    createdBy: string;
    createdAt: Date;
    updatedAt: Date;
}

const OfferSchema = new Schema<IOffer>(
    {
        organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
        jobId: { type: Schema.Types.ObjectId, ref: 'Job', required: true },
        candidateId: { type: Schema.Types.ObjectId, ref: 'Candidate', required: true, index: true },
        title: { type: String, required: true, trim: true },
        salary: { type: String, default: '', trim: true },
        startDate: { type: Date, default: null },
        expiresAt: { type: Date, default: null },
        letter: { type: String, required: true },
        status: {
            type: String,
            enum: ['draft', 'open', 'accepted', 'declined', 'withdrawn'] satisfies OfferStatus[],
            default: 'draft',
        },
        emailed: { type: Boolean, default: false },
        sentAt: { type: Date, default: null },
        respondedAt: { type: Date, default: null },
        respondedName: { type: String, default: '' },
        note: { type: String, default: '' },
        createdBy: { type: String, required: true },
    },
    { timestamps: true }
);
OfferSchema.index({ organizationId: 1, candidateId: 1, createdAt: -1 });

export const Offer = mongoose.model<IOffer>('Offer', OfferSchema);
