import fs from 'fs';
import path from 'path';
import request from 'supertest';
import { createApp } from '@/app';
import { Job } from '@/modules/jobs/job.model';
import { Candidate } from '@/modules/candidates/candidate.model';
import { FileAsset } from '@/modules/files/file-asset.model';
import { scoringQueue } from '@/queues';

const app = createApp();
let token: string;
let jobId: string;

beforeEach(async () => {
    const { body } = await request(app)
        .post('/api/auth/register')
        .send({
            name: 'Recruiter',
            email: `r-${Date.now()}@example.com`,
            password: 'Password123!',
        });
    token = body.data.token;
    const job = await Job.create({
        organizationId: body.data.user.defaultOrganizationId,
        title: 'Backend Engineer',
        description: 'Build services',
        location: 'Dhaka',
    });
    jobId = job._id.toString();
});

const post = (url: string, body: object) =>
    request(app).post(url).set('Authorization', `Bearer ${token}`).send(body);

const resume = {
    filename: 'rahim.pdf',
    mimeType: 'application/pdf',
    contentBase64: fs
        .readFileSync(path.join(__dirname, '../fixtures/resume.pdf'))
        .toString('base64'),
};

describe('Adding candidates', () => {
    it('adds a person without a LinkedIn profile, more than once per role', async () => {
        const first = await post('/api/candidates', { jobId, name: 'Rahim Uddin' });
        expect(first.status).toBe(201);
        expect(first.body.data).toMatchObject({ status: 'new', source: 'manual', email: null });
        expect(scoringQueue.add).toHaveBeenCalledTimes(1);
        const second = await post('/api/candidates', { jobId, name: 'Karim Mia', score: false });
        expect(second.status).toBe(201);
        expect(scoringQueue.add).toHaveBeenCalledTimes(1);
    });

    it('refuses the same person twice, by email or profile link', async () => {
        await post('/api/candidates', {
            jobId,
            name: 'Rahim Uddin',
            email: 'Rahim@Example.com',
            linkedinUrl: 'linkedin.com/in/rahim/?utm=1',
        });
        const saved = await Candidate.findOne({ name: 'Rahim Uddin' }).lean();
        expect(saved).toMatchObject({
            email: 'rahim@example.com',
            linkedinUrl: 'https://linkedin.com/in/rahim',
        });
        const byEmail = await post('/api/candidates', {
            jobId,
            name: 'R. Uddin',
            email: 'rahim@example.com',
        });
        expect([byEmail.status, byEmail.body.code]).toEqual([409, 'CANDIDATE_EXISTS']);
        const byLink = await post('/api/candidates', {
            jobId,
            name: 'R. Uddin',
            linkedinUrl: 'https://linkedin.com/in/rahim',
        });
        expect(byLink.status).toBe(409);
    });

    it('reads a PDF resume, then saves it with the person', async () => {
        const read = await post('/api/candidates/read-resume', resume);
        expect(read.body.data.readable).toBe(true);
        expect(read.body.data.draft).toMatchObject({
            name: 'Rahim Uddin',
            email: 'rahim@example.com',
            phone: '+880 1711-223344',
            currentTitle: 'Senior Backend Engineer',
            linkedinUrl: 'https://linkedin.com/in/rahim-uddin',
            experience: '7 years',
            skills: expect.arrayContaining(['Node.js', 'MongoDB', 'React']),
        });
        expect(await Candidate.countDocuments({})).toBe(0);

        const created = await post('/api/candidates', { jobId, ...read.body.data.draft, resume });
        expect(created.status).toBe(201);
        expect(created.body.data.resumeText).toContain('Rahim Uddin');
        expect(await FileAsset.countDocuments({ ownerId: created.body.data._id })).toBe(1);
    });

    it('does not save a person whose resume is refused', async () => {
        const response = await post('/api/candidates', {
            jobId,
            name: 'Rahim Uddin',
            resume: { ...resume, mimeType: 'image/png' },
        });
        expect(response.status).toBe(400);
        expect(await Candidate.countDocuments({})).toBe(0);
    });
});

describe('Importing a CSV', () => {
    const csv = [
        '\uFEFFFull Name,E-mail,Email Address,Skills,LinkedIn URL,Shoe size',
        'রহিম উদ্দিন,,rahim@example.com,"React, Node.js",linkedin.com/in/rahim,42',
        'Karim Mia,,karim@example.com,,,',
        'Karim Again,,karim@example.com,,,',
        'Bad Email,,not-an-email,,,',
        ',,nobody@example.com,,,',
    ].join('\n');

    it('shows what will happen before adding anyone', async () => {
        const url = `/api/jobs/${jobId}/candidates/import`;
        const preview = await post(url, { csv, preview: true });
        expect(preview.status).toBe(200);
        expect(preview.body.data).toMatchObject({ ready: 2, added: 0 });
        expect(preview.body.data.ignoredColumns).toEqual(['Shoe size']);
        expect(
            preview.body.data.rows.map((row: any) => [row.line, row.status, row.problem])
        ).toEqual([
            [2, 'ready', undefined],
            [3, 'ready', undefined],
            [4, 'duplicate', 'Listed twice in this file'],
            [5, 'invalid', 'Email is not valid'],
            [6, 'invalid', 'Name is missing'],
        ]);
        expect(await Candidate.countDocuments({})).toBe(0);

        const saved = await post(url, { csv });
        expect(saved.body.data.added).toBe(2);
        expect(await Candidate.findOne({ email: 'rahim@example.com' }).lean()).toMatchObject({
            name: 'রহিম উদ্দিন',
            skills: ['React', 'Node.js'],
            linkedinUrl: 'https://linkedin.com/in/rahim',
            source: 'import',
        });
        const again = await post(url, { csv });
        expect(again.body.data).toMatchObject({ ready: 0, added: 0 });
    });

    it('explains a file without names', async () => {
        const response = await post(`/api/jobs/${jobId}/candidates/import`, { csv: 'a,b\n1,2' });
        expect(response.status).toBe(400);
        expect(response.body.error).toContain('column called Name');
    });
});

it('exports every matching candidate, safe to open in a spreadsheet', async () => {
    await post('/api/candidates', { jobId, name: 'Rahim Uddin', phone: '+8801711223344' });
    await post('/api/candidates', { jobId, name: 'Karim', currentTitle: '=HYPERLINK("x")' });
    const response = await request(app)
        .get('/api/candidates.csv?search=karim')
        .set('Authorization', `Bearer ${token}`);
    expect(response.status).toBe(200);
    expect(response.text.split('\r\n')).toHaveLength(2);
    expect(response.text).toContain(`"'=HYPERLINK(""x"")"`);
    expect(response.text).toContain('"Backend Engineer"');
});
