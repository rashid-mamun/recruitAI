import type { Types } from 'mongoose';
import { Interview } from '@/modules/interviews/interview.model';

const HOURS = 60 * 60 * 1000;

/** The interview that comes next for each person, in one query for the whole page. */
export async function withNextInterview<T extends { _id: Types.ObjectId }>(people: T[]) {
    const interviews = await Interview.find({
        candidateId: { $in: people.map(person => person._id) },
        $or: [
            // One that started a moment ago is still the one to look at.
            { status: 'scheduled', scheduledAt: { $gte: new Date(Date.now() - 6 * HOURS) } },
            { status: 'draft', scheduledAt: null },
        ],
    })
        .select('candidateId scheduledAt')
        .lean();
    const next = new Map<string, { _id: unknown; scheduledAt: Date | null }>();
    const at = (item?: { scheduledAt?: Date | null }) => item?.scheduledAt?.getTime() ?? Infinity;
    for (const { _id, candidateId, scheduledAt } of interviews) {
        const known = next.get(String(candidateId));
        const item = { _id, scheduledAt: scheduledAt ?? null };
        if (!known || at(item) < at(known)) next.set(String(candidateId), item);
    }
    return people.map(person => ({
        ...person,
        nextInterview: next.get(String(person._id)) ?? null,
    }));
}
