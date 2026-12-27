import type mongoose from 'mongoose';
import { Candidate } from '@/modules/candidates/candidate.model';
import { Job } from '@/modules/jobs/job.model';
import { User } from '@/modules/auth/user.model';

/** Add the names a list needs, so the page does not have to load every candidate and role. */
export async function withPeople<
    T extends { candidateId: unknown; jobId: unknown; interviewerIds?: string[] },
>(interviews: T[], organizationId: mongoose.Types.ObjectId | string) {
    const ids = (pick: (item: T) => unknown) => [
        ...new Set(interviews.map(item => String(pick(item)))),
    ];
    const userIds = [...new Set(interviews.flatMap(item => item.interviewerIds ?? []))];
    const [candidates, jobs, users] = await Promise.all([
        Candidate.find({ _id: { $in: ids(item => item.candidateId) }, organizationId })
            .select('name email')
            .lean(),
        Job.find({ _id: { $in: ids(item => item.jobId) }, organizationId })
            .select('title')
            .lean(),
        User.find({ _id: { $in: userIds } })
            .select('name')
            .lean(),
    ]);
    const lookup = <V>(items: Array<{ _id: unknown }>, value: (item: any) => V) =>
        new Map(items.map(item => [String(item._id), value(item)]));
    const people = lookup(candidates, item => item);
    const titles = lookup(jobs, item => item.title as string);
    const names = lookup(users, item => item.name as string);
    return interviews.map(item => ({
        ...item,
        candidateName: (people.get(String(item.candidateId))?.name as string) ?? null,
        candidateHasEmail: Boolean(people.get(String(item.candidateId))?.email),
        jobTitle: titles.get(String(item.jobId)) ?? null,
        interviewers: (item.interviewerIds ?? []).flatMap(id =>
            names.has(id) ? [{ id, name: names.get(id)! }] : []
        ),
    }));
}
