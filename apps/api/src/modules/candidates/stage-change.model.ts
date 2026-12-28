import mongoose, { Schema } from 'mongoose';
import type { CandidateStatus } from '@/types';

export interface IStageChange {
    organizationId: mongoose.Types.ObjectId | null;
    jobId: mongoose.Types.ObjectId;
    candidateId: mongoose.Types.ObjectId;
    from: CandidateStatus;
    to: CandidateStatus;
    /** Time spent in `from`. Unknown for people added before stages were tracked. */
    hours: number | null;
    createdAt: Date;
}

const StageChangeSchema = new Schema<IStageChange>(
    {
        organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', default: null },
        jobId: { type: Schema.Types.ObjectId, ref: 'Job', required: true },
        candidateId: { type: Schema.Types.ObjectId, ref: 'Candidate', required: true, index: true },
        from: { type: String, required: true },
        to: { type: String, required: true },
        hours: { type: Number, default: null },
    },
    { timestamps: { createdAt: true, updatedAt: false } }
);
StageChangeSchema.index({ organizationId: 1, jobId: 1, createdAt: -1 });

export const StageChange = mongoose.model<IStageChange>('StageChange', StageChangeSchema);
