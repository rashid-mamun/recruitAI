import request from 'supertest';
import { createApp } from '@/app';
import { User } from '@/modules/auth/user.model';
import { Candidate } from '@/modules/candidates/candidate.model';
import { Message } from '@/modules/candidates/message.model';
import { StageChange } from '@/modules/candidates/stage-change.model';
import { Comment } from '@/modules/collaboration/comment.model';
import { EmailDelivery } from '@/modules/communications/email-delivery.model';
import { HiringDecision } from '@/modules/decisions/hiring-decision.model';
import { Interview } from '@/modules/interviews/interview.model';
import { Job } from '@/modules/jobs/job.model';
import { Offer } from '@/modules/offers/offer.model';
import { Membership } from '@/modules/organizations/membership.model';
import { Organization } from '@/modules/organizations/organization.model';

const app = createApp();
const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(Date.now() - days * DAY);
let counter = 0;

type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';
const call = (token: string, method: Method, url: string, body: object = {}) =>
    request(app)[method](url).set('Authorization', `Bearer ${token}`).send(body);

async function register(name: string) {
    counter += 1;
    const email = `views-${counter}@example.com`;
    const { body } = await request(app)
        .post('/api/auth/register')
        .send({ name, email, password: 'Password123!' });
    return {
        email,
        token: body.data.token as string,
        userId: body.data.user.id as string,
        organizationId: body.data.user.defaultOrganizationId as string,
    };
}

async function join(organizationId: string, role: 'viewer' | 'interviewer') {
    const account = await register(role);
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

async function workspace() {
    const owner = await register('Owner');
    const { organizationId } = owner;
    const job = await Job.create({
        organizationId,
        title: 'QA Engineer',
        description: 'Test systems',
        location: 'Remote',
        requirements: ['Testing'],
    });
    const add = async (name: string, extra: object = {}) => {
        counter += 1;
        return Candidate.create({
            organizationId,
            jobId: job._id,
            name,
            email: `person-${counter}@example.com`,
            linkedinUrl: `https://linkedin.com/in/views-${counter}`,
            source: 'manual',
            ...extra,
        });
    };
    const plan = (candidate: { _id: any }, extra: object = {}) =>
        Interview.create({
            organizationId,
            jobId: job._id,
            candidateId: candidate._id,
            title: 'First talk',
            status: 'scheduled',
            ...extra,
        } as any) as Promise<any>;
    return { ...owner, job, add, plan };
}

const names = (items: Array<{ name: string }>) => items.map(item => item.name).sort();

describe('Today', () => {
    it('lists only people who still wait for an answer, the oldest first', async () => {
        const { token, job, add } = await workspace();
        const say = (candidate: { _id: unknown }, role: 'ai' | 'candidate', days: number) =>
            Message.collection.insertOne({
                jobId: job._id,
                candidateId: candidate._id as never,
                role,
                content: `Said ${days} days ago`,
                status: role === 'ai' ? 'sent' : 'responded',
                sentAt: role === 'ai' ? ago(days) : null,
                createdAt: ago(days),
            });
        const [old, recent, answered] = await Promise.all([
            add('Old', { status: 'responded' }),
            add('Recent', { status: 'interested' }),
            add('Answered', { status: 'responded' }),
        ]);
        await add('New');
        await Promise.all([
            say(old, 'candidate', 4),
            say(old, 'ai', 6),
            say(recent, 'candidate', 1),
            say(answered, 'candidate', 3),
            say(answered, 'ai', 2),
        ]);
        const { replied } = (await call(token, 'get', '/api/today')).body.data;
        expect(replied.total).toBe(2);
        expect((await call(token, 'get', '/api/today/count')).body.data.count).toBe(2);
        expect(replied.items.map((item: any) => [item.name, item.reply, item.jobTitle])).toEqual([
            ['Old', 'Said 4 days ago', 'QA Engineer'],
            ['Recent', 'Said 1 days ago', 'QA Engineer'],
        ]);
    });

    it('counts new applications and people who wait too long, and shows how far each role is', async () => {
        const { token, organizationId, add } = await workspace();
        await add('Fresh', { appliedAt: new Date() });
        await add('Earlier', { appliedAt: ago(3) });
        await add('Slow', { status: 'contacted', stageSince: ago(9), contactedAt: ago(9) });
        await add('Rejected', { status: 'rejected', stageSince: ago(20) });
        const { body } = await call(token, 'get', '/api/today');
        expect(body.data).toMatchObject({ newApplications: 1, waitingLong: 1 });
        expect(body.data.roles.items[0]).toMatchObject({
            people: 3,
            steps: { new: 2, talking: 1, interview: 0, hired: 0 },
            waitingLong: 1,
        });

        const interviewer = await join(organizationId, 'interviewer');
        const mine = (await call(interviewer.token, 'get', '/api/today')).body.data;
        for (const key of ['replied', 'roles', 'newApplications', 'waitingLong']) {
            expect(mine[key]).toBeUndefined();
        }
    });
});

describe('Candidate lists', () => {
    it('finds recent applications and long waits, together with a stage and a search', async () => {
        const { token, job, add } = await workspace();
        await add('Rahim Fresh', { appliedAt: new Date(), resumeText: 'Private resume words' });
        await add('Karim Fresh', { appliedAt: new Date(), status: 'scored' });
        await add('Rahim Slow', { status: 'contacted', stageSince: ago(10) });
        await add('Rahim Closed', { status: 'rejected', stageSince: ago(10) });
        const list = async (query: string) =>
            (await call(token, 'get', `/api/candidates?${query}`)).body.data;

        expect(names(await list('appliedDays=1'))).toEqual(['Karim Fresh', 'Rahim Fresh']);
        expect(names(await list('appliedDays=1&status=scored'))).toEqual(['Karim Fresh']);
        expect(names(await list('appliedDays=1&search=rahim'))).toEqual(['Rahim Fresh']);
        expect(names(await list('waitingDays=7'))).toEqual(['Rahim Slow']);
        expect((await call(token, 'get', '/api/candidates?waitingDays=x')).status).toBe(400);

        const [person] = await list('search=rahim%20fresh');
        expect(person.resumeText).toBeUndefined();
        const inRole = await call(token, 'get', `/api/jobs/${job._id}/candidates`);
        expect(JSON.stringify(inRole.body)).not.toContain('Private resume words');
    });

    it('shows the interview that comes next on the role board', async () => {
        const { token, job, add, plan } = await workspace();
        const person = await add('Rahim', { status: 'scheduling' });
        await add('Karim');
        await plan(person, { scheduledAt: new Date(Date.now() + 5 * DAY) });
        const first = await plan(person, { scheduledAt: new Date(Date.now() + DAY) });
        await plan(person, { scheduledAt: ago(3) });
        await plan(person, { scheduledAt: new Date(Date.now() + 1000), status: 'cancelled' });
        const { data } = (await call(token, 'get', `/api/jobs/${job._id}/candidates`)).body;
        const next = Object.fromEntries(data.map((item: any) => [item.name, item.nextInterview]));
        expect(next.Rahim._id).toBe(String(first._id));
        expect(next.Karim).toBeNull();
    });
});

describe('Timeline', () => {
    it('keeps a stage move that follows a note', async () => {
        const { token, add } = await workspace();
        const person = await add('Rahim', { status: 'contacted' });
        const url = `/api/candidates/${person._id}`;
        await call(token, 'post', `/api/collaboration/candidate/${person._id}/comments`, {
            body: 'Not a fit',
        });
        expect((await call(token, 'patch', url, { status: 'rejected' })).status).toBe(200);
        const { events } = (await call(token, 'get', `${url}/timeline`)).body.data;
        const kinds = events.map((event: any) => event.kind);
        expect(kinds).toEqual(expect.arrayContaining(['note', 'stage']));
    });

    it('tells the whole story to a recruiter and less to others', async () => {
        const { token, userId, organizationId, job, add, plan } = await workspace();
        const interviewer = await join(organizationId, 'interviewer');
        const viewer = await join(organizationId, 'viewer');
        const person = await add('Rahim', { status: 'rejected', createdAt: ago(20) });
        const about = { organizationId, jobId: job._id, candidateId: person._id };
        await Promise.all([
            Message.create({
                jobId: job._id,
                candidateId: person._id,
                role: 'candidate',
                content: 'My salary wish is private',
            }),
            StageChange.collection.insertOne({
                ...about,
                organizationId: job.organizationId,
                from: 'interested',
                to: 'rejected',
                createdAt: ago(1),
            } as never),
            Offer.create({
                ...about,
                title: 'QA Engineer',
                letter: 'Dear Rahim',
                createdBy: userId,
                status: 'declined',
                sentAt: ago(3),
                respondedAt: ago(2),
                note: 'Another job',
            }),
            ...(['team', 'private'] as const).map(visibility =>
                Comment.create({
                    organizationId,
                    resourceType: 'candidate',
                    resourceId: person._id,
                    body: `A ${visibility} note`,
                    visibility,
                    createdBy: userId,
                    createdByName: 'Owner',
                })
            ),
            ...[
                { subject: 'Hello Rahim', body: 'Choose here: https://x.test/book#secret-key' },
                { subject: 'Your offer from Acme: QA', body: 'https://x.test/offer#old-key' },
                { subject: 'You accepted: QA at Acme', body: 'Dear Rahim', offerId: job._id },
            ].map(email =>
                EmailDelivery.create({
                    ...about,
                    ...email,
                    to: 'rahim@example.com',
                    status: 'sent',
                    provider: 'smtp',
                    sentBy: userId,
                    sentAt: ago(6),
                })
            ),
            plan(person, { scheduledAt: ago(5), status: 'completed', title: 'Not theirs' }),
            plan(person, {
                scheduledAt: ago(4),
                status: 'completed',
                title: 'Theirs',
                interviewerIds: [interviewer.userId],
            }),
        ]);
        const read = async (reader: string) => {
            const response = await call(reader, 'get', `/api/candidates/${person._id}/timeline`);
            expect(response.status).toBe(200);
            const { events, closedFrom } = response.body.data;
            const kinds = new Set(events.map((event: any) => event.kind));
            return { events, closedFrom, kinds, text: JSON.stringify(events) };
        };

        const full = await read(token);
        expect(full.closedFrom).toBe('interested');
        expect([...full.kinds]).toEqual(
            expect.arrayContaining(['reply', 'offer_sent', 'offer_declined', 'interview_held'])
        );
        const times = full.events.map((event: any) => new Date(event.at).getTime());
        expect(times).toEqual([...times].sort((a, b) => b - a));

        const viewed = await read(viewer.token);
        expect(viewed.kinds.has('offer_sent')).toBe(false);
        expect(viewed.text).not.toContain('A private note');
        expect(viewed.text).toContain('Hello Rahim');
        expect(viewed.text).not.toMatch(/Your offer|You accepted/);
        expect(full.text).toMatch(/Your offer/);
        const emails = async (reader: string) =>
            JSON.stringify(
                (await call(reader, 'get', `/api/candidates/${person._id}/email-deliveries`)).body
            );
        expect(await emails(token)).toContain('old-key');
        const seen = await emails(viewer.token);
        expect(seen).toContain('Hello Rahim');
        expect(seen).not.toMatch(/old-key|secret-key|You accepted/);

        const decisions = `/api/jobs/${job._id}/decisions`;
        await HiringDecision.create({
            ...about,
            decision: 'offer',
            reason: 'Offer sent: QA Engineer',
            decidedBy: userId,
        });
        expect((await call(token, 'get', decisions)).body.data).toHaveLength(1);
        expect((await call(viewer.token, 'get', decisions)).body.data).toHaveLength(0);

        const asked = await read(interviewer.token);
        for (const kind of ['reply', 'offer_sent', 'offer_declined', 'stage']) {
            expect(asked.kinds.has(kind)).toBe(false);
        }
        expect(asked.text).toContain('Theirs');
        expect(asked.text).not.toContain('Not theirs');

        const stranger = await register('Stranger');
        const other = await call(stranger.token, 'get', `/api/candidates/${person._id}/timeline`);
        expect(other.status).toBe(404);
    });
});

describe('Company look', () => {
    const png = Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        Buffer.from('picture'),
    ]).toString('base64');
    const CURRENT = '/api/organizations/current';

    it('keeps settings that were not sent, and never lets one bad value reset the rest', async () => {
        const { token, organizationId } = await workspace();
        const save = (careers: object) => call(token, 'patch', CURRENT, { careers });
        await save({ about: 'We make tools.', colour: '#2B3A8C', showSteps: false });
        await save({ headline: 'Work with us' });
        const { slug } = (await Organization.findById(organizationId).lean())!;
        const page = async () => (await request(app).get(`/api/public/careers/${slug}`)).body.data;
        expect(await page()).toMatchObject({
            headline: 'Work with us',
            about: 'We make tools.',
            showSteps: false,
            brand: { colour: '#2b3a8c', logo: null },
        });
        for (const colour of ['red', '#12345', 'url(x)']) {
            expect((await save({ colour })).status).toBe(400);
        }
        await Organization.updateOne(
            { _id: organizationId },
            { $set: { 'settings.careers.colour': 'broken' } }
        );
        expect(await page()).toMatchObject({
            about: 'We make tools.',
            brand: { colour: '#0f6b4f' },
        });
    });

    it('takes a picture as logo, shows it to everyone and forgets the old one', async () => {
        const { token, organizationId } = await workspace();
        const { slug } = (await Organization.findById(organizationId).lean())!;
        const upload = (contentBase64: string, by = token) =>
            call(by, 'put', `${CURRENT}/logo`, { contentBase64 });
        const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64');
        const large = Buffer.concat([Buffer.from(png, 'base64'), Buffer.alloc(1024 * 1024)]);
        expect((await upload(svg)).status).toBe(400);
        expect((await upload(large.toString('base64'))).status).toBe(400);
        const viewer = await join(organizationId, 'viewer');
        expect((await upload(png, viewer.token)).status).toBe(403);

        const first = (await upload(png)).body.data;
        expect(first.logo).toContain(`/careers/${slug}/logo/`);
        // Where the file is kept stays on the server.
        expect(first.settings.careers.logo).toBeUndefined();
        const mine = await call(token, 'get', '/api/organizations');
        expect(JSON.stringify(mine.body)).not.toContain('"provider"');
        const shown = await request(app).get(first.logo);
        expect(shown.status).toBe(200);
        expect(shown.headers['content-type']).toContain('image/png');
        expect(shown.headers['cache-control']).toContain('immutable');

        // Other settings do not remove the logo.
        await call(token, 'patch', CURRENT, { careers: { about: 'Hello' } });
        const page = await request(app).get(`/api/public/careers/${slug}`);
        expect(page.body.data.brand.logo).toBe(first.logo);

        const second = (await upload(png)).body.data;
        expect((await request(app).get(first.logo)).status).toBe(404);
        expect((await request(app).get(second.logo)).status).toBe(200);
        const removed = await call(token, 'delete', `${CURRENT}/logo`);
        expect(removed.body.data.logo).toBeNull();
        expect((await request(app).get(second.logo)).status).toBe(404);
    });
});
