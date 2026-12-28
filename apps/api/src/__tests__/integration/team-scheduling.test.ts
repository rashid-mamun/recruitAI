import request from 'supertest';
import { createApp } from '@/app';
import { env } from '@/config/env';
import { Job } from '@/modules/jobs/job.model';
import { Candidate } from '@/modules/candidates/candidate.model';
import { Interview } from '@/modules/interviews/interview.model';
import { Notification } from '@/modules/notifications/notification.model';
import { Membership } from '@/modules/organizations/membership.model';
import { Organization } from '@/modules/organizations/organization.model';
import { sendTransactionalEmail } from '@/services/email.service';
import * as emailService from '@/services/email.service';
import { calendarFile } from '@/modules/communications/calendar';

const app = createApp();
const sendMail = jest.mocked(sendTransactionalEmail);
const password = 'Password123!';
let counter = 0;

async function register(name: string, extra: object = {}) {
    counter += 1;
    const email = `person-${counter}@example.com`;
    const response = await request(app)
        .post('/api/auth/register')
        .send({ name, email, password, ...extra });
    return {
        response,
        email,
        token: response.body.data?.token as string,
        userId: response.body.data?.user.id as string,
        organizationId: response.body.data?.user.defaultOrganizationId as string,
    };
}

const call = (token: string, method: 'get' | 'post' | 'patch' | 'delete', url: string, body = {}) =>
    request(app)[method](url).set('Authorization', `Bearer ${token}`).send(body);

describe('Team invites', () => {
    it('lets a new person join the workspace from the link, without a second workspace', async () => {
        const owner = await register('Owner');
        const invite = await call(owner.token, 'post', '/api/organizations/current/invites', {
            email: 'New.Person@example.com',
            role: 'recruiter',
        });
        expect(invite.status).toBe(201);
        expect(invite.body.data.inviteUrl).toBe(
            `${env.FRONTEND_URL}/invite#${invite.body.data.inviteToken}`
        );
        const { inviteToken } = invite.body.data;

        const preview = await request(app)
            .post('/api/public/invites/preview')
            .send({ token: inviteToken });
        expect(preview.body.data).toMatchObject({
            role: 'recruiter',
            email: 'new.person@example.com',
            hasAccount: false,
        });

        const wrong = await register('Someone Else', { inviteToken });
        expect(wrong.response.body.code).toBe('INVITE_EMAIL_MISMATCH');

        const joined = await register('New Person', {
            inviteToken,
            email: 'new.person@example.com',
        });
        expect(joined.response.status).toBe(201);
        expect(joined.organizationId).toBe(owner.organizationId);
        expect(await Organization.countDocuments({})).toBe(1);
        expect(await Membership.countDocuments({ userId: joined.userId })).toBe(1);

        const again = await call(owner.token, 'post', '/api/organizations/current/invites', {
            email: 'new.person@example.com',
            role: 'viewer',
        });
        expect([again.status, again.body.code]).toEqual([409, 'ALREADY_MEMBER']);
        const used = await request(app)
            .post('/api/public/invites/preview')
            .send({ token: inviteToken });
        expect(used.status).toBe(400);
    });
});

describe('Interview scheduling', () => {
    async function setup() {
        const owner = await register('Owner');
        const interviewer = await register('Nadia Interviewer');
        await Membership.create({
            organizationId: owner.organizationId,
            userId: interviewer.userId,
            role: 'interviewer',
            status: 'active',
        });
        const job = await Job.create({
            organizationId: owner.organizationId,
            title: 'Backend Engineer',
            description: 'Build services',
            location: 'Dhaka',
        });
        const candidate = await Candidate.create({
            organizationId: owner.organizationId,
            jobId: job._id,
            name: 'Rahim Uddin',
            email: 'rahim@example.com',
            status: 'interested',
        });
        const scheduledAt = new Date(Date.now() + 48 * 60 * 60 * 1000);
        const create = (extra: object = {}) =>
            call(owner.token, 'post', '/api/interviews', {
                jobId: job._id.toString(),
                candidateId: candidate._id.toString(),
                title: 'Technical interview',
                scheduledAt,
                durationMinutes: 45,
                interviewerIds: [interviewer.userId],
                location: 'https://meet.example.com/abc',
                timezone: 'Asia/Dhaka',
                ...extra,
            });
        return { owner, interviewer, candidate, scheduledAt, create };
    }

    it('schedules, moves the candidate, warns about clashes and lists names', async () => {
        const { owner, candidate, scheduledAt, create } = await setup();
        const first = await create();
        expect(first.body.data).toMatchObject({
            status: 'scheduled',
            candidateName: 'Rahim Uddin',
            jobTitle: 'Backend Engineer',
            interviewers: [{ name: 'Nadia Interviewer' }],
        });
        expect(first.body.clashes).toEqual([]);
        expect((await Candidate.findById(candidate._id).lean())?.status).toBe('scheduling');

        const second = await create({ scheduledAt: new Date(scheduledAt.getTime() + 30 * 60_000) });
        expect(second.body.clashes).toHaveLength(1);
        expect(second.body.clashes[0].interviewers).toEqual(['Nadia Interviewer']);
        const third = await create({ scheduledAt: new Date(scheduledAt.getTime() + 90 * 60_000) });
        expect(third.body.clashes).toHaveLength(0);

        const upcoming = await call(owner.token, 'get', '/api/interviews?when=upcoming');
        expect(upcoming.body.data.map((item: any) => item._id)).toEqual([
            first.body.data._id,
            second.body.data._id,
            third.body.data._id,
        ]);
        const today = await call(owner.token, 'get', '/api/today');
        expect(today.body.data.interviews).toHaveLength(3);
        expect(today.body.data.setup).toEqual({ roles: 1, candidates: 1 });

        const stranger = await register('Stranger');
        expect((await create({ interviewerIds: [stranger.userId] })).status).toBe(400);
    });

    it('emails the candidate and interviewers in local time, and sends updates and cancellations', async () => {
        const { owner, interviewer, create } = await setup();
        sendMail.mockResolvedValue({ provider: 'smtp', messageId: 'm1' });
        const id = (await create({ scheduledAt: '2027-03-01T09:30:00Z' })).body.data._id;

        const invite = await call(owner.token, 'post', `/api/interviews/${id}/invite`);
        expect(invite.body.data.sent).toBe(true);
        expect(sendMail.mock.calls.map(([mail]) => mail.to)).toEqual([
            'rahim@example.com',
            interviewer.email,
        ]);
        const [mail] = sendMail.mock.calls[0];
        expect(mail.replyTo).toBe(owner.email);
        expect(mail.text).toContain('Monday, 1 March 2027 at 15:30 (Asia/Dhaka)');
        expect(mail.text).toContain('https://meet.example.com/abc');
        expect(mail.attachments![0].content).toContain('METHOD:REQUEST');
        expect(
            await Notification.countDocuments({
                recipientUserId: interviewer.userId,
                type: 'interview',
            })
        ).toBe(1);

        const moved = await call(owner.token, 'patch', `/api/interviews/${id}`, {
            scheduledAt: '2027-03-02T09:30:00Z',
        });
        expect(moved.body.data).toMatchObject({ inviteOutdated: true, durationMinutes: 45 });
        await call(owner.token, 'post', `/api/interviews/${id}/invite`);
        expect(sendMail.mock.calls[2][0].subject).toBe('Updated interview: Backend Engineer');
        expect(sendMail.mock.calls[2][0].attachments![0].content).toContain('SEQUENCE:2');

        const cancelled = await call(owner.token, 'post', `/api/interviews/${id}/cancel`);
        expect(cancelled.body.data.notified).toBe(true);
        expect(sendMail.mock.calls[4][0].attachments![0].content).toContain('METHOD:CANCEL');
        const late = await call(owner.token, 'post', `/api/interviews/${id}/invite`);
        expect(late.status).toBe(409);
        sendMail.mockResolvedValue({ provider: 'preview' });
    });

    it('says so when the email server refuses the invite', async () => {
        const { owner, create } = await setup();
        const id = (await create()).body.data._id;
        sendMail.mockRejectedValueOnce(new Error('mailbox unavailable'));
        const invite = await call(owner.token, 'post', `/api/interviews/${id}/invite`);
        expect([invite.status, invite.body.code]).toEqual([502, 'EMAIL_DELIVERY_FAILED']);
        expect((await Interview.findById(id).lean())?.inviteSentAt).toBeNull();
    });

    it('refuses to analyse an interview without a transcript', async () => {
        const { owner, create } = await setup();
        const id = (await create()).body.data._id;
        const response = await call(owner.token, 'post', `/api/interviews/${id}/analyze`);
        expect(response.status).toBe(400);
        expect((await Interview.findById(id).lean())?.status).toBe('scheduled');
    });
});

it('restores an archived role with its candidates', async () => {
    const owner = await register('Owner');
    const job = await Job.create({
        organizationId: owner.organizationId,
        title: 'Designer',
        description: 'Design things',
        location: 'Remote',
    });
    await call(owner.token, 'delete', `/api/jobs/${job._id}`);
    expect((await call(owner.token, 'get', '/api/jobs')).body.data).toHaveLength(0);
    const archived = await call(owner.token, 'get', '/api/jobs?archived=true');
    expect(archived.body.data).toHaveLength(1);
    expect((await call(owner.token, 'post', `/api/jobs/${job._id}/restore`)).status).toBe(200);
    expect((await call(owner.token, 'get', '/api/jobs')).body.data).toHaveLength(1);
});

it('says when email is not set up instead of pretending to send a test', async () => {
    const owner = await register('Owner');
    const status = await call(owner.token, 'get', '/api/integrations');
    expect(status.body.data).toEqual({
        email: false,
        ai: true,
        candidateSearch: 'sample',
        payments: false,
    });
    const test = await call(owner.token, 'post', '/api/integrations/email/test');
    expect(test.body.code).toBe('EMAIL_NOT_CONFIGURED');

    jest.mocked(emailService.isEmailDeliveryConfigured).mockReturnValueOnce(true);
    const sent = await call(owner.token, 'post', '/api/integrations/email/test');
    expect(sent.body.data).toEqual({ sentTo: owner.email });
});

it('writes calendar lines that every calendar can read', () => {
    const file = calendarFile({
        uid: '1',
        title: 'Interview, round 1',
        start: new Date('2027-03-01T09:30:00Z'),
        end: new Date('2027-03-01T10:15:00Z'),
        description: `${'দীর্ঘ বিবরণ '.repeat(20)}\nLine two`,
        location: 'Room 1; floor 2',
        organizer: { name: 'A "B"\r\nX', email: 'a@example.com' },
        attendees: [],
        sequence: 1,
    });
    expect(file).toContain('DTSTART:20270301T093000Z');
    expect(file).toContain('SUMMARY:Interview\\, round 1');
    expect(file).toContain('LOCATION:Room 1\\; floor 2');
    for (const line of file.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
});
