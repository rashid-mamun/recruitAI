import request from 'supertest';
import { createApp } from '@/app';
import { env } from '@/config/env';
import { User } from '@/modules/auth/user.model';
import { Membership } from '@/modules/organizations/membership.model';
import { Job } from '@/modules/jobs/job.model';
import { Candidate } from '@/modules/candidates/candidate.model';
import { Message } from '@/modules/candidates/message.model';
import { Interview } from '@/modules/interviews/interview.model';
import { TranscriptSegment } from '@/modules/interviews/transcript-segment.model';
import { EmailDelivery } from '@/modules/communications/email-delivery.model';
import { HiringDecision } from '@/modules/decisions/hiring-decision.model';
import { Comment } from '@/modules/collaboration/comment.model';
import { FileAsset } from '@/modules/files/file-asset.model';
import { AuditLog } from '@/modules/audit/audit-log.model';
import { Notification } from '@/modules/notifications/notification.model';
import * as storage from '@/modules/files/storage.provider';

const app = createApp();
let counter = 0;

async function register(name: string) {
    counter += 1;
    const email = `access-${counter}@example.com`;
    const { body } = await request(app)
        .post('/api/auth/register')
        .send({ name, email, password: 'Password123!', role: 'recruiter' });
    return {
        email,
        token: body.data.token as string,
        refreshToken: body.data.refreshToken as string,
        userId: body.data.user.id as string,
        organizationId: body.data.user.defaultOrganizationId as string,
    };
}

async function join(organizationId: string, role: 'viewer' | 'interviewer', name: string) {
    const account = await register(name);
    await Membership.create({ organizationId, userId: account.userId, role, status: 'active' });
    await User.updateOne(
        { _id: account.userId },
        { $set: { defaultOrganizationId: organizationId } }
    );
    const login = await request(app)
        .post('/api/auth/login')
        .send({ email: account.email, password: 'Password123!' });
    return { ...account, token: login.body.data.token as string };
}

const call = (token: string, method: 'get' | 'post' | 'patch' | 'delete', url: string, body = {}) =>
    request(app)[method](url).set('Authorization', `Bearer ${token}`).send(body);

async function seedCandidate(organizationId: string, name: string, extra = {}) {
    counter += 1;
    const job = await Job.create({
        organizationId,
        title: 'QA Engineer',
        description: 'Test systems',
        location: 'Remote',
        requirements: ['Testing'],
    });
    const candidate = await Candidate.create({
        organizationId,
        jobId: job._id,
        name,
        email: `person-${counter}@example.com`,
        linkedinUrl: `https://linkedin.com/in/person-${counter}`,
        source: 'manual',
        ...extra,
    });
    return { job, candidate, id: candidate._id.toString() };
}

describe('Sessions', () => {
    it('ends access as soon as the person signs out', async () => {
        const user = await register('Leaver');
        expect((await call(user.token, 'get', '/api/auth/me')).status).toBe(200);
        await call(user.token, 'post', '/api/auth/logout', { refreshToken: user.refreshToken });
        const after = await call(user.token, 'get', '/api/auth/me');
        expect(after.status).toBe(401);
        expect(after.body.code).toBe('INVALID_SESSION');
    });

    it('keeps the current access token working after a refresh', async () => {
        const user = await register('Refresher');
        const refreshed = await request(app)
            .post('/api/auth/refresh')
            .send({ refreshToken: user.refreshToken });
        expect(refreshed.status).toBe(200);
        expect((await call(user.token, 'get', '/api/auth/me')).status).toBe(200);
        expect((await call(refreshed.body.data.token, 'get', '/api/auth/me')).status).toBe(200);
    });

    it('does not accept a token in the address', async () => {
        const user = await register('Link Sharer');
        const response = await request(app).get(`/api/jobs?token=${user.token}`);
        expect(response.status).toBe(401);
    });
});

describe('Roles', () => {
    it('limits interviewers to their own interviews and candidates', async () => {
        const owner = await register('Owner');
        const interviewer = await join(owner.organizationId, 'interviewer', 'Interviewer');
        const mine = await seedCandidate(owner.organizationId, 'Assigned Person');
        const other = await seedCandidate(owner.organizationId, 'Other Person');
        const interview = await Interview.create({
            organizationId: owner.organizationId,
            jobId: mine.job._id,
            candidateId: mine.id,
            title: 'Assigned interview',
            interviewerIds: [interviewer.userId],
        });
        const get = async (url: string) => (await call(interviewer.token, 'get', url)).status;

        expect(await get(`/api/candidates/${mine.id}`)).toBe(200);
        expect(await get(`/api/collaboration/candidate/${mine.id}/comments`)).toBe(200);
        expect(await get(`/api/interviews/${interview._id}`)).toBe(200);
        expect(await get('/api/jobs')).toBe(200);

        for (const url of [
            `/api/candidates/${other.id}`,
            `/api/CANDIDATES/${other.id}/`,
            '/api/candidates',
            '/api/candidates?search=x',
            `/api/candidates/${mine.id}/export`,
            `/api/jobs/${mine.job._id}/candidates`,
            `/api/collaboration/candidate/${other.id}/comments`,
            `/api/files?ownerType=candidate&ownerId=${other.id}`,
            '/api/search?q=person',
            '/api/analytics',
            '/api/audit-logs',
        ]) {
            expect([url, await get(url)]).toEqual([url, 403]);
        }
        const patch = await call(interviewer.token, 'patch', `/api/candidates/${mine.id}`, {
            status: 'hired',
        });
        expect(patch.status).toBe(403);
        const remove = await call(interviewer.token, 'delete', `/api/interviews/${interview._id}`);
        expect(remove.status).toBe(403);
    });

    it('lets viewers read, but not export or change', async () => {
        const owner = await register('Owner');
        const viewer = await join(owner.organizationId, 'viewer', 'Viewer');
        const { id } = await seedCandidate(owner.organizationId, 'Seen Person');
        expect((await call(viewer.token, 'get', `/api/candidates/${id}`)).status).toBe(200);
        for (const url of [`/api/candidates/${id}/export`, `/api/candidates/${id}/Export/`]) {
            expect((await call(viewer.token, 'get', url)).status).toBe(403);
        }
        expect((await call(viewer.token, 'delete', `/api/candidates/${id}`)).status).toBe(403);
    });

    it('shows a private comment only to its author, with their name', async () => {
        const owner = await register('Note Writer');
        const viewer = await join(owner.organizationId, 'viewer', 'Viewer');
        const { id } = await seedCandidate(owner.organizationId, 'Discussed Person');
        const url = `/api/collaboration/candidate/${id}/comments`;
        const created = await call(owner.token, 'post', url, {
            body: 'Salary is too high',
            visibility: 'private',
        });
        expect(created.body.data).toMatchObject({
            createdBy: owner.userId,
            createdByName: 'Note Writer',
        });
        expect((await call(owner.token, 'get', url)).body.data).toHaveLength(1);
        expect((await call(viewer.token, 'get', url)).body.data).toHaveLength(0);
        const audit = await AuditLog.findOne({ action: 'comment.created' }).lean();
        expect(JSON.stringify(audit)).not.toContain('Salary');
    });
});

describe('Candidate privacy', () => {
    async function seedHistory() {
        const owner = await register('Owner');
        const { organizationId } = owner;
        const { job, candidate, id } = await seedCandidate(organizationId, 'Private Person');
        const link = { organizationId, jobId: job._id, candidateId: candidate._id };
        const interview = await Interview.create({ ...link, title: 'Interview' });
        await Promise.all([
            Message.create({ ...link, content: 'Hello', role: 'candidate' }),
            EmailDelivery.create({
                ...link,
                to: 'private@example.com',
                subject: 'Hi',
                body: 'Hi',
                provider: 'preview',
                status: 'preview',
                sentBy: owner.userId,
            }),
            HiringDecision.create({
                ...link,
                decision: 'hold',
                reason: 'Later',
                decidedBy: owner.userId,
            }),
            TranscriptSegment.create({
                interviewId: interview._id,
                text: 'Private answer',
            }),
            Comment.create({
                organizationId,
                resourceType: 'interview',
                resourceId: interview._id,
                body: 'Private Person did well',
            }),
            FileAsset.create({
                organizationId,
                ownerType: 'interview',
                ownerId: interview._id,
                kind: 'audio',
                filename: 'a.mp3',
                mimeType: 'audio/mpeg',
                size: 3,
                checksum: 'abc',
                storageKey: 'interview-audio-key',
                storageProvider: 'local',
                uploadedBy: owner.userId,
            }),
        ]);
        await call(owner.token, 'patch', `/api/candidates/${id}`, { notes: 'Private Person note' });
        return { owner, id, interview };
    }
    const remaining = () =>
        Promise.all(
            [
                Message,
                Interview,
                EmailDelivery,
                HiringDecision,
                TranscriptSegment,
                Comment,
                FileAsset,
            ].map(model => (model as any).countDocuments({}))
        );

    it('exports and then removes everything, including interview audio and history', async () => {
        const deleted: string[] = [];
        jest.spyOn(storage, 'getStorageProvider').mockReturnValue({
            delete: async (key: string) => void deleted.push(key),
        } as any);
        const { owner, id } = await seedHistory();

        const exported = await call(owner.token, 'get', `/api/candidates/${id}/export`);
        for (const key of ['emails', 'decisions', 'transcriptSegments', 'comments', 'files']) {
            expect([key, exported.body.data[key].length]).toEqual([key, 1]);
        }

        expect((await call(owner.token, 'delete', `/api/candidates/${id}`)).status).toBe(204);
        expect(await remaining()).toEqual([0, 0, 0, 0, 0, 0, 0]);
        expect(deleted).toEqual(['interview-audio-key']);
        const history = await AuditLog.find({ resourceId: id }).lean();
        expect(history.map(entry => entry.action)).toEqual(
            expect.arrayContaining(['candidate.updated', 'candidate.exported'])
        );
        expect(JSON.stringify(history)).not.toContain('Private Person');
        jest.restoreAllMocks();
    });

    it('keeps the candidate when a stored file cannot be deleted, so it can be retried', async () => {
        jest.spyOn(storage, 'getStorageProvider').mockReturnValue({
            delete: async () => Promise.reject(new Error('storage is down')),
        } as any);
        const { owner, id } = await seedHistory();
        const response = await call(owner.token, 'delete', `/api/candidates/${id}`);
        expect(response.status).toBe(502);
        expect(response.body.code).toBe('STORAGE_DELETE_FAILED');
        expect(await Candidate.countDocuments({ _id: id })).toBe(1);
        expect(await FileAsset.countDocuments({})).toBe(1);
        jest.restoreAllMocks();
    });

    it('does not contact someone who withdrew consent', async () => {
        const owner = await register('Owner');
        const { id, job } = await seedCandidate(owner.organizationId, 'Quiet Person', {
            consentStatus: 'withdrawn',
        });
        const outreach = await call(owner.token, 'post', `/api/candidates/${id}/outreach`, {
            jobId: job._id.toString(),
        });
        expect(outreach.status).toBe(409);
        expect(outreach.body.error).toContain('withdrew consent');
    });
});

describe('Lists and totals', () => {
    it('leaves out candidates of a deleted role and records who deleted it', async () => {
        const owner = await register('Owner');
        const kept = await seedCandidate(owner.organizationId, 'Kept Person', {
            status: 'hired',
            score: { value: 80 },
        });
        const gone = await seedCandidate(owner.organizationId, 'Gone Person');
        expect((await call(owner.token, 'delete', `/api/jobs/${gone.job._id}`)).status).toBe(200);

        const list = await call(owner.token, 'get', '/api/candidates');
        const names = (list.body.candidates ?? list.body.data).map((item: any) => item.name);
        expect(names).toEqual(['Kept Person']);
        const stats = await call(owner.token, 'get', '/api/stats/global');
        expect(stats.body.data).toMatchObject({ totalCandidates: 1, hired: 1, avgScore: 80 });
        const jobs = await call(owner.token, 'get', '/api/jobs');
        expect(jobs.body.data[0]).toMatchObject({
            _id: kept.job._id.toString(),
            candidateCount: 1,
            stats: { hired: 1, topScore: 80 },
        });
        expect(await AuditLog.countDocuments({ action: 'job.deleted' })).toBe(1);
    });

    it('treats search text literally and records the hire date', async () => {
        const owner = await register('Owner');
        const { id } = await seedCandidate(owner.organizationId, 'Ana (Dhaka)');
        const found = await call(owner.token, 'get', '/api/candidates?search=%28Dhaka');
        expect(found.status).toBe(200);
        expect((found.body.candidates ?? found.body.data).length).toBe(1);
        const hired = await call(owner.token, 'patch', `/api/candidates/${id}`, {
            status: 'hired',
        });
        expect(hired.body.data.hiredAt).toBeTruthy();
    });
});

describe('Bad requests', () => {
    it('answers 400 or 413 instead of 500', async () => {
        const owner = await register('Owner');
        const badId = await call(owner.token, 'get', '/api/jobs/not-an-id');
        expect([badId.status, badId.body.code]).toEqual([400, 'INVALID_ID']);
        const badJson = await request(app)
            .post('/api/auth/login')
            .set('Content-Type', 'application/json')
            .send('{"email":');
        expect([badJson.status, badJson.body.code]).toEqual([400, 'INVALID_JSON']);
        const tooLarge = await request(app)
            .post('/api/auth/login')
            .send({ email: 'x'.repeat(9_000_000) });
        expect([tooLarge.status, tooLarge.body.code]).toEqual([413, 'PAYLOAD_TOO_LARGE']);
    });

    it('says candidate search is not set up instead of adding sample people', async () => {
        const owner = await register('Owner');
        const { job } = await seedCandidate(owner.organizationId, 'Someone');
        const before = { ...env };
        Object.assign(env, {
            SOURCING_PROVIDER: undefined,
            SERPER_API_KEY: undefined,
            NODE_ENV: 'production',
        });
        const response = await call(owner.token, 'post', `/api/jobs/${job._id}/sourcing-tasks`, {});
        Object.assign(env, before);
        expect([response.status, response.body.code]).toEqual([503, 'SOURCING_NOT_CONFIGURED']);
    });
});

describe('Workspace name', () => {
    it('can be changed by the owner, and only by someone who manages the workspace', async () => {
        const owner = await register('Namer');
        const url = '/api/organizations/current';
        const renamed = await call(owner.token, 'patch', url, { name: '  Bright Hiring ' });
        expect(renamed.status).toBe(200);
        expect((await call(owner.token, 'get', url)).body.data.name).toBe('Bright Hiring');
        expect(await AuditLog.countDocuments({ action: 'organization.renamed' })).toBe(1);

        for (const role of ['viewer', 'interviewer'] as const) {
            const member = await join(owner.organizationId, role, `The ${role}`);
            const refused = await call(member.token, 'patch', url, { name: 'Mine now' });
            expect(refused.status).toBe(403);
        }
        expect((await call(owner.token, 'patch', url, { name: ' ' })).status).toBe(400);
        expect((await call(owner.token, 'get', url)).body.data.name).toBe('Bright Hiring');
    });
});

describe('Being told about new work', () => {
    it('tells an interviewer once, and never the person who planned it', async () => {
        const owner = await register('Planner');
        const interviewer = await join(owner.organizationId, 'interviewer', 'Asker');
        const person = await seedCandidate(owner.organizationId, 'New Person');
        const created = await call(owner.token, 'post', '/api/interviews', {
            jobId: person.job._id,
            candidateId: person.id,
            title: 'First talk',
            interviewerIds: [owner.userId, interviewer.userId],
        });
        expect(created.status).toBe(201);
        const saved = await call(owner.token, 'patch', `/api/interviews/${created.body.data._id}`, {
            interviewerIds: [owner.userId, interviewer.userId],
            title: 'Second name',
        });
        expect(saved.status).toBe(200);
        const told = await Notification.find({ type: 'interview_assigned' }).lean();
        expect(told.map(item => String(item.recipientUserId))).toEqual([interviewer.userId]);
        expect(told[0].link).toBe(`/interviews/${created.body.data._id}`);
    });

    it('tells a colleague who is asked for a review', async () => {
        const owner = await register('Asker');
        const viewer = await join(owner.organizationId, 'viewer', 'Reviewer');
        const person = await seedCandidate(owner.organizationId, 'Reviewed Person');
        const asked = await call(
            owner.token,
            'post',
            `/api/collaboration/candidate/${person.id}/reviews`,
            { note: 'Please look', assignedTo: viewer.userId }
        );
        expect(asked.status).toBe(201);
        const list = await call(viewer.token, 'get', '/api/notifications');
        expect(list.body.data).toHaveLength(1);
        expect(list.body.data[0].link).toContain(person.id);
    });
});
