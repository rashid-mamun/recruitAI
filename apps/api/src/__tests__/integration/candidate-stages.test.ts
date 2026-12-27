import request from 'supertest';
import { Worker } from 'bullmq';
import { createApp } from '@/app';
import { Job } from '@/modules/jobs/job.model';
import { Candidate } from '@/modules/candidates/candidate.model';
import { Message } from '@/modules/candidates/message.model';
import { sendTransactionalEmail } from '@/services/email.service';
import { createTask } from '@/modules/tasks/task.service';
import { startScoringWorker } from '@/workers/scoring.worker';
import { startOutreachWorker } from '@/workers/outreach.worker';
import type { CandidateStatus } from '@/types';

jest.mock('@/services/ai/ai.factory', () => ({
    AiFactory: {
        getProvider: () => {
            throw new Error('No AI provider in tests');
        },
    },
}));

const app = createApp();

describe('Candidate stages', () => {
    let auth: { Authorization: string };
    let organizationId: string;
    let jobId: string;

    beforeEach(async () => {
        const res = await request(app)
            .post('/api/auth/register')
            .send({
                name: 'Stage Tester',
                email: `stage-${Date.now()}@example.com`,
                password: 'Password123!',
            });
        auth = { Authorization: `Bearer ${res.body.data.token}` };
        organizationId = res.body.data.user.defaultOrganizationId;
        const job = await Job.create({
            organizationId,
            title: 'Engineer',
            description: 'Build product features.',
            location: 'Remote',
            requirements: ['React'],
        });
        jobId = job._id.toString();
    });

    const addCandidate = async (status: CandidateStatus) =>
        (
            await Candidate.create({
                organizationId,
                jobId,
                name: 'Nadia Islam',
                email: 'nadia@example.com',
                headline: 'React engineer',
                linkedinUrl: `https://linkedin.com/in/nadia-${status}`,
                source: 'manual',
                status,
            })
        )._id.toString();
    const stageOf = async (id: string) => (await Candidate.findById(id).lean())?.status;

    async function runWorker(
        start: () => Worker,
        type: 'scoring' | 'outreach',
        candidateId: string
    ) {
        (Worker as unknown as jest.Mock).mockImplementation(() => ({ on: jest.fn() }));
        start();
        const process = (Worker as unknown as jest.Mock).mock.calls.at(-1)[1];
        const task = await createTask({ type, organizationId, jobId, candidateId });
        await process({
            id: '1',
            data: { taskId: task._id.toString(), candidateId, jobId, forceRefresh: true },
            updateProgress: jest.fn(),
        });
    }

    it('scoring moves a new candidate forward but never moves anyone back', async () => {
        const fresh = await addCandidate('sourced');
        const interested = await addCandidate('interested');
        await runWorker(startScoringWorker, 'scoring', fresh);
        await runWorker(startScoringWorker, 'scoring', interested);

        expect(await stageOf(fresh)).toBe('scored');
        expect(await stageOf(interested)).toBe('interested');
        expect((await Candidate.findById(interested).lean())?.score?.value).toBeDefined();
    });

    it('outreach is a draft until the recruiter says it was sent', async () => {
        const id = await addCandidate('scored');
        await runWorker(startOutreachWorker, 'outreach', id);
        await runWorker(startOutreachWorker, 'outreach', id);

        const drafts = await Message.find({ candidateId: id }).lean();
        expect(drafts).toHaveLength(1);
        expect(drafts[0]).toMatchObject({ status: 'pending', role: 'ai', sentAt: null });
        expect(await stageOf(id)).toBe('scored');

        const sent = await request(app)
            .post(`/api/candidates/${id}/messages/${drafts[0]._id}/sent`)
            .set(auth);
        expect(sent.status).toBe(200);
        expect(sent.body.data.status).toBe('sent');
        expect(await stageOf(id)).toBe('contacted');
    });

    it('email moves the stage only when it is delivered, and never back', async () => {
        const scored = await addCandidate('scored');
        const hired = await addCandidate('hired');
        const send = (id: string) =>
            request(app)
                .post(`/api/candidates/${id}/emails`)
                .set(auth)
                .send({ subject: 'Hello', body: 'About the role' });

        expect((await send(scored)).body.data.status).toBe('preview');
        expect(await stageOf(scored)).toBe('scored');

        jest.mocked(sendTransactionalEmail).mockResolvedValueOnce({ provider: 'smtp' });
        await send(scored);
        expect(await stageOf(scored)).toBe('contacted');

        jest.mocked(sendTransactionalEmail).mockResolvedValueOnce({ provider: 'smtp' });
        await send(hired);
        expect(await stageOf(hired)).toBe('hired');
    });

    it('a logged reply cannot undo a hire and returns no made-up scheduling link', async () => {
        const id = await addCandidate('hired');
        const res = await request(app)
            .post(`/api/candidates/${id}/responses`)
            .set(auth)
            .send({ message: 'I am not interested' });
        expect(res.body.data).toMatchObject({
            intent: 'not_interested',
            candidateStatus: 'hired',
        });
        expect(res.body.data).not.toHaveProperty('schedulingLink');
        expect(await stageOf(id)).toBe('hired');
    });
});
