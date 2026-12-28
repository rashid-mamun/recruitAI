import fs from 'fs';
import path from 'path';
import request from 'supertest';
import { createApp } from '@/app';
import { env } from '@/config/env';
import { AuditLog } from '@/modules/audit/audit-log.model';
import { User } from '@/modules/auth/user.model';
import { Candidate } from '@/modules/candidates/candidate.model';
import { StageChange } from '@/modules/candidates/stage-change.model';
import { EmailDelivery } from '@/modules/communications/email-delivery.model';
import { HiringDecision } from '@/modules/decisions/hiring-decision.model';
import { FileAsset } from '@/modules/files/file-asset.model';
import { Interview } from '@/modules/interviews/interview.model';
import { Notification } from '@/modules/notifications/notification.model';
import { Offer } from '@/modules/offers/offer.model';
import { Membership } from '@/modules/organizations/membership.model';
import { Organization } from '@/modules/organizations/organization.model';
import { linkKey } from '@/utils/signed-link';
import * as emailService from '@/services/email.service';

const app = createApp();
const configured = jest.mocked(emailService.isEmailDeliveryConfigured);
const sendMail = jest.mocked(emailService.sendTransactionalEmail);
const HOUR = 60 * 60 * 1000;
let counter = 0;

const resume = {
    filename: 'rahim.pdf',
    mimeType: 'application/pdf',
    contentBase64: fs
        .readFileSync(path.join(__dirname, '../fixtures/resume.pdf'))
        .toString('base64'),
};

/** From here on this server can send email. */
function turnEmailOn() {
    configured.mockReturnValue(true);
    sendMail.mockResolvedValue({ provider: 'smtp', messageId: 'm1' });
}

afterEach(() => {
    configured.mockReturnValue(false);
    sendMail.mockResolvedValue({ provider: 'preview' });
});

type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';
const call = (token: string, method: Method, url: string, body: object = {}) =>
    request(app)[method](url).set('Authorization', `Bearer ${token}`).send(body);
const open = (url: string, body: object) => request(app).post(`/api/public${url}`).send(body);

async function workspace() {
    counter += 1;
    const { body } = await request(app)
        .post('/api/auth/register')
        .send({ name: 'Owner', email: `owner-${counter}@example.com`, password: 'Password123!' });
    const token = body.data.token as string;
    const userId = body.data.user.id as string;
    const organizationId = body.data.user.defaultOrganizationId as string;
    const job = await call(token, 'post', '/api/jobs', {
        title: 'Backend Engineer',
        description: 'Build and run the services behind our product.',
        requirements: ['Node.js'],
        location: 'Dhaka',
    });
    const { slug } = (await Organization.findById(organizationId).lean())!;
    return { token, userId, organizationId, jobId: job.body.data._id as string, slug };
}

async function addCandidate(
    space: Awaited<ReturnType<typeof workspace>>,
    extra: object = { email: 'rahim@example.com' }
) {
    const response = await call(space.token, 'post', '/api/candidates', {
        jobId: space.jobId,
        name: 'Rahim Uddin',
        ...extra,
    });
    return response.body.data._id as string;
}

const keyOf = (url: string) => url.split('#')[1];

describe('Careers page', () => {
    const application = {
        name: 'Rahim Uddin',
        email: 'Rahim@Example.com',
        message: 'I have built APIs for five years.',
        resume,
        consent: true,
    };

    it('shows only published, open roles and no private details', async () => {
        const space = await workspace();
        const page = () => request(app).get(`/api/public/careers/${space.slug}`);
        const role = () =>
            request(app).get(`/api/public/careers/${space.slug}/jobs/${space.jobId}`);
        expect((await page()).body.data.roles).toEqual([]);
        expect((await role()).status).toBe(404);

        const url = `/api/jobs/${space.jobId}`;
        await call(space.token, 'put', `${url}/publication`, { isPublic: true });
        expect((await page()).body.data.roles).toHaveLength(1);
        const shown = (await role()).body.data;
        expect(shown).toMatchObject({ title: 'Backend Engineer', requirements: ['Node.js'] });
        expect(Object.keys(shown)).not.toEqual(expect.arrayContaining(['organizationId']));
        expect(shown.publishedBy).toBeUndefined();

        await call(space.token, 'patch', url, { status: 'paused' });
        expect((await role()).status).toBe(404);
        const other = await workspace();
        expect(
            (await request(app).get(`/api/public/careers/${other.slug}/jobs/${space.jobId}`)).status
        ).toBe(404);
    });

    it('turns an application into a candidate, tells recruiters and thanks the person', async () => {
        const space = await workspace();
        await call(space.token, 'put', `/api/jobs/${space.jobId}/publication`, { isPublic: true });
        turnEmailOn();
        const url = `/careers/${space.slug}/jobs/${space.jobId}/apply`;
        expect((await open(url, { ...application, consent: false })).status).toBe(400);
        expect((await open(url, { ...application, name: 'Win www.spam.com' })).status).toBe(400);

        const sent = await open(url, application);
        expect([sent.status, sent.body.data]).toEqual([200, { received: true }]);
        const [candidate] = await Candidate.find({}).lean();
        expect(candidate).toMatchObject({
            email: 'rahim@example.com',
            source: 'careers',
            status: 'new',
            consentStatus: 'granted',
        });
        expect(candidate.appliedAt).toBeTruthy();
        // A thank-you is not the team getting in touch.
        expect(candidate.contactedAt).toBeFalsy();
        expect(await FileAsset.countDocuments({ ownerId: candidate._id, kind: 'resume' })).toBe(1);
        expect(await Notification.countDocuments({ type: 'application' })).toBe(1);
        expect(await EmailDelivery.findOne({}).lean()).toMatchObject({
            sentBy: 'automatic',
            status: 'sent',
            to: 'rahim@example.com',
        });

        // Sending it again looks the same from outside and changes nothing.
        expect((await open(url, application)).body.data).toEqual({ received: true });
        expect(await Candidate.countDocuments({})).toBe(1);
        expect(sendMail).toHaveBeenCalledTimes(1);
    });

    it('keeps what the team wrote when a known person applies, and ignores bots', async () => {
        const space = await workspace();
        const id = await addCandidate(space, { email: 'rahim@example.com', phone: '01700000000' });
        await call(space.token, 'put', `/api/jobs/${space.jobId}/publication`, { isPublic: true });
        const url = `/careers/${space.slug}/jobs/${space.jobId}/apply`;
        await open(url, { ...application, email: 'bot@example.com', website: 'http://spam' });
        await open(url, { ...application, phone: '01911111111', portfolioUrl: 'rahim.dev' });
        expect(await Candidate.countDocuments({})).toBe(1);
        expect(await Candidate.findById(id).lean()).toMatchObject({
            phone: '01700000000',
            portfolioUrl: 'https://rahim.dev',
            source: 'manual',
        });
    });

    it('can stop the thank-you email in the workspace settings', async () => {
        const space = await workspace();
        await call(space.token, 'put', `/api/jobs/${space.jobId}/publication`, { isPublic: true });
        const saved = await call(space.token, 'patch', '/api/organizations/current', {
            careers: { about: 'We build tools.', confirmApplications: false },
        });
        expect(saved.status).toBe(200);
        const other = await workspace();
        const rename = (slug: string) =>
            call(space.token, 'patch', '/api/organizations/current', { slug });
        expect((await rename(other.slug)).status).toBe(409);
        expect((await rename('a b')).status).toBe(400);
        expect((await rename('our-tools')).status).toBe(200);
        space.slug = 'our-tools';
        turnEmailOn();
        await open(`/careers/${space.slug}/jobs/${space.jobId}/apply`, application);
        expect(sendMail).not.toHaveBeenCalled();
        const page = await request(app).get(`/api/public/careers/${space.slug}`);
        expect(page.body.data.about).toBe('We build tools.');
    });
});

describe('Candidate chooses the interview time', () => {
    const first = new Date(Date.now() + 24 * HOUR);
    const second = new Date(Date.now() + 48 * HOUR);

    async function setup() {
        const space = await workspace();
        const candidateId = await addCandidate(space);
        const interview = await call(space.token, 'post', '/api/interviews', {
            jobId: space.jobId,
            candidateId,
            title: 'First talk',
            durationMinutes: 45,
            interviewerIds: [space.userId],
            proposedTimes: [first, second],
        });
        const id = interview.body.data._id as string;
        return { ...space, candidateId, id };
    }

    it('books one of the offered times once and sends the invite', async () => {
        const space = await setup();
        turnEmailOn();
        const early = await open('/bookings/view', { key: linkKey('booking', space.id) });
        expect(early.status).toBe(404);

        const link = await call(space.token, 'post', `/api/interviews/${space.id}/booking-link`, {
            send: true,
        });
        expect(link.body.data.sent).toBe(true);
        expect(sendMail.mock.calls[0][0].text).toContain(link.body.data.url);
        const key = keyOf(link.body.data.url);

        const view = await open('/bookings/view', { key });
        expect(view.body.data).toMatchObject({ state: 'open', role: 'Backend Engineer' });
        expect(view.body.data.times).toEqual([first.toISOString(), second.toISOString()]);

        const other = new Date(Date.now() + 5 * HOUR);
        expect((await open('/bookings/choose', { key, time: other })).body.code).toBe('TIME_TAKEN');
        const answers = await Promise.all([
            open('/bookings/choose', { key, time: first }),
            open('/bookings/choose', { key, time: second }),
        ]);
        expect(answers.map(answer => answer.status).sort()).toEqual([200, 409]);
        const saved = await Interview.findById(space.id).lean();
        expect(saved).toMatchObject({ status: 'scheduled' });
        expect(saved!.inviteSentAt).toBeTruthy();
        expect((await Candidate.findById(space.candidateId).lean())!.status).toBe('scheduling');
        expect(await Notification.countDocuments({ type: 'interview_booked' })).toBe(1);
        expect((await open('/bookings/view', { key })).body.data.state).toBe('planned');
    });

    it('hides times the interviewer lost since, and passes on a note', async () => {
        const space = await setup();
        const link = await call(space.token, 'post', `/api/interviews/${space.id}/booking-link`);
        expect(link.body.data.sent).toBe(false);
        const key = keyOf(link.body.data.url);
        await Interview.create({
            organizationId: space.organizationId,
            jobId: space.jobId,
            candidateId: space.candidateId,
            title: 'Busy',
            status: 'scheduled',
            scheduledAt: first,
            durationMinutes: 60,
            interviewerIds: [space.userId],
        });
        const view = await open('/bookings/view', { key });
        expect(view.body.data.times).toEqual([second.toISOString()]);
        expect((await open('/bookings/choose', { key, time: first })).status).toBe(409);

        expect((await open('/bookings/other-times', { key, note: 'Only Sundays' })).status).toBe(
            200
        );
        expect((await Interview.findById(space.id).lean())!.bookingNote).toBe('Only Sundays');
        expect(await Notification.countDocuments({ type: 'booking_note' })).toBe(1);
        // New times answer the note.
        await call(space.token, 'patch', `/api/interviews/${space.id}`, {
            proposedTimes: [second],
        });
        expect(await Interview.findById(space.id).lean()).toMatchObject({
            bookingNote: '',
            bookingSentAt: null,
        });
    });

    it('refuses changed keys and keys made for something else', async () => {
        const space = await setup();
        const link = await call(space.token, 'post', `/api/interviews/${space.id}/booking-link`);
        const key = keyOf(link.body.data.url);
        for (const bad of [
            `${key}x`,
            linkKey('offer', space.id),
            `${space.id}.0.aaaaaaaaaaaaaaaa`,
        ]) {
            expect((await open('/bookings/view', { key: bad })).status).toBe(404);
        }
    });
});

describe('Offers', () => {
    const offer = {
        title: 'Backend Engineer',
        salary: 'BDT 120,000 a month',
        letter: 'We would be glad to have you in the team from January.',
    };

    async function setup() {
        const space = await workspace();
        const candidateId = await addCandidate(space);
        const base = `/api/candidates/${candidateId}/offers`;
        const created = await call(space.token, 'post', base, offer);
        expect(created.body.data).toMatchObject({ status: 'draft', url: null });
        return { ...space, candidateId, base, id: created.body.data._id as string };
    }

    it('goes from draft to accepted, once, and marks the candidate as hired', async () => {
        const space = await setup();
        expect((await call(space.token, 'post', space.base, offer)).status).toBe(409);
        expect((await open('/offers/view', { key: linkKey('offer', space.id) })).status).toBe(404);
        turnEmailOn();
        const sent = await call(space.token, 'post', `/api/offers/${space.id}/send`);
        expect(sent.body.data).toMatchObject({ status: 'open', emailed: true });
        const changed = await call(space.token, 'patch', `/api/offers/${space.id}`, {
            salary: '1',
        });
        expect(changed.status).toBe(409);

        const key = keyOf(sent.body.data.url);
        expect((await open('/offers/view', { key })).body.data).toMatchObject({
            state: 'open',
            salary: offer.salary,
        });
        expect((await open('/offers/accept', { key, name: '' })).status).toBe(400);
        const answers = await Promise.all([
            open('/offers/accept', { key, name: 'Rahim Uddin' }),
            open('/offers/decline', { key }),
        ]);
        expect(answers.map(answer => answer.status).sort()).toEqual([200, 409]);
    });

    it('records an accepted offer everywhere it matters', async () => {
        const space = await setup();
        const { body } = await call(space.token, 'post', `/api/offers/${space.id}/send`, {
            email: false,
        });
        turnEmailOn();
        const key = keyOf(body.data.url);
        const answer = await open('/offers/accept', { key, name: 'Rahim Uddin' });
        expect(answer.body.data).toMatchObject({ state: 'accepted', respondedName: 'Rahim Uddin' });
        expect(await Candidate.findById(space.candidateId).lean()).toMatchObject({
            status: 'hired',
            hiredAt: expect.any(Date),
        });
        expect((await HiringDecision.find({}).lean()).map(item => item.decision).sort()).toEqual([
            'hired',
            'offer',
        ]);
        expect(await Notification.countDocuments({ type: 'offer_accepted' })).toBe(1);
        expect(await AuditLog.countDocuments({ action: 'offer.accepted' })).toBe(1);
        expect(sendMail.mock.calls[0][0].text).toContain(offer.letter);
    });

    it('cannot be answered after it is withdrawn or its last day passed', async () => {
        const space = await setup();
        const send = () =>
            call(space.token, 'post', `/api/offers/${space.id}/send`, { email: false });
        const key = keyOf((await send()).body.data.url);
        await Offer.updateOne({ _id: space.id }, { $set: { expiresAt: new Date(Date.now() - 1) } });
        const expired = (await open('/offers/view', { key })).body.data;
        expect(expired.state).toBe('expired');
        expect(expired.salary).toBeUndefined();
        expect((await open('/offers/accept', { key, name: 'Rahim' })).body.code).toBe(
            'OFFER_CLOSED'
        );
        // An expired offer does not stand in the way of a new one.
        expect((await call(space.token, 'post', space.base, offer)).status).toBe(201);

        await Offer.updateOne({ _id: space.id }, { $set: { expiresAt: null } });
        expect((await call(space.token, 'post', `/api/offers/${space.id}/withdraw`)).status).toBe(
            200
        );
        expect((await open('/offers/accept', { key, name: 'Rahim' })).status).toBe(409);
        expect((await send()).status).toBe(409);
    });

    it('is hidden from viewers and other workspaces', async () => {
        const space = await setup();
        const other = await workspace();
        expect((await call(other.token, 'get', space.base)).status).toBe(404);
        expect((await call(other.token, 'delete', `/api/offers/${space.id}`)).status).toBe(404);
        await Membership.updateOne({ userId: space.userId }, { $set: { role: 'viewer' } });
        expect((await call(space.token, 'get', space.base)).status).toBe(403);
    });
});

describe('Email verification', () => {
    it('holds back new accounts until they open the link', async () => {
        turnEmailOn();
        const space = await workspace();
        const [{ verifyUrl }] = jest.mocked(emailService.sendVerificationEmail).mock.calls[0];
        const publish = () =>
            call(space.token, 'put', `/api/jobs/${space.jobId}/publication`, { isPublic: true });
        expect((await publish()).body.code).toBe('EMAIL_NOT_VERIFIED');
        const me = () => call(space.token, 'get', '/api/auth/me');
        expect((await me()).body.data.needsVerification).toBe(true);
        const again = await call(space.token, 'post', '/api/auth/verify-email/send');
        expect(again.body.code).toBe('VERIFICATION_JUST_SENT');

        const old = linkKey('verify-email', space.userId, Date.now() - 1);
        const verify = (key: string) => request(app).post('/api/auth/verify-email').send({ key });
        expect((await verify(old)).status).toBe(400);
        expect((await verify(keyOf(verifyUrl))).status).toBe(200);
        expect((await me()).body.data.needsVerification).toBe(false);
        expect((await publish()).status).toBe(200);
    });

    it('never blocks accounts made before email was set up', async () => {
        const space = await workspace();
        turnEmailOn();
        expect(await User.findById(space.userId).lean()).toMatchObject({ emailVerified: false });
        const publish = await call(space.token, 'put', `/api/jobs/${space.jobId}/publication`, {
            isPublic: true,
        });
        expect(publish.status).toBe(200);
    });
});

describe('Plan limits', () => {
    const provider = env.BILLING_PROVIDER;
    afterEach(() => {
        env.BILLING_PROVIDER = provider;
    });

    it('apply only when people can pay to raise them', async () => {
        const space = await workspace();
        const add = (title: string) =>
            call(space.token, 'post', '/api/jobs', {
                title,
                description: 'A role we would like to fill soon.',
                requirements: ['Care'],
                location: 'Dhaka',
            });
        await add('Second role');
        await add('Third role');
        expect((await add('Fourth role')).status).toBe(201);
        env.BILLING_PROVIDER = 'stripe';
        const refused = await add('Fifth role');
        expect([refused.status, refused.body.code]).toEqual([402, 'PLAN_LIMIT']);
        // Roles above the limit stay open and can still be edited.
        const edit = { status: 'active', location: 'Remote' };
        expect((await call(space.token, 'patch', `/api/jobs/${space.jobId}`, edit)).status).toBe(
            200
        );
        const status = await call(space.token, 'get', '/api/billing/status');
        expect(status.body.data.usage).toContainEqual({ key: 'roles', used: 4, limit: 3 });
    });
});

describe('Stage report', () => {
    it('shows who waits where, and how long others took to move on', async () => {
        const space = await workspace();
        const id = await addCandidate(space);
        await Candidate.collection.updateOne(
            { _id: (await Candidate.findById(id))!._id },
            { $set: { stageSince: new Date(Date.now() - 48 * HOUR) } }
        );
        await call(space.token, 'patch', `/api/candidates/${id}`, { status: 'interested' });
        const [change] = await StageChange.find({}).lean();
        expect(change).toMatchObject({ from: 'new', to: 'interested' });
        await call(space.token, 'patch', `/api/candidates/${id}`, { status: 'interested' });
        expect(await StageChange.countDocuments({})).toBe(1);

        const { body } = await call(space.token, 'get', '/api/analytics/stages');
        const row = (status: string) => body.data.find((item: any) => item.status === status);
        expect(row('new')).toMatchObject({ people: 0, movedOn: 1, averageDaysToMove: 2 });
        expect(row('interested')).toMatchObject({ people: 1, longest: { candidateId: id } });
    });
});
