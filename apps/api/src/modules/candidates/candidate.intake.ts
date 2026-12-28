import mongoose from 'mongoose';
import { parse } from 'csv-parse/sync';
import { Candidate } from './candidate.model';
import { scoreCandidate } from './candidate.service';
import { parseResume } from './resume-parser';
import { newCandidateSchema, type CreateCandidateDto, type NewCandidate } from './candidate.schema';
import { assertRoom } from '@/modules/organizations/plan-limits';
import { Job } from '@/modules/jobs/job.model';
import { logger } from '@/config/logger';
import { extractDocumentText } from '@/modules/files/document-text';
import { assertResumeFile, uploadFile } from '@/modules/files/file.service';
import { ConflictError, NotFoundError, ValidationError } from '@/middleware/errorHandler';
import type { ICandidate } from '@/types';

interface Actor {
    organizationId: string;
    userId: string;
}

interface ResumeFile {
    filename: string;
    mimeType: string;
    contentBase64: string;
}

export const MAX_IMPORT_ROWS = 500;

/** Read a resume without saving anything, so the form can be filled in from it. */
export async function readResume(file: ResumeFile) {
    const buffer = Buffer.from(file.contentBase64, 'base64');
    assertResumeFile(file.mimeType, buffer);
    const text = await extractDocumentText(file.mimeType, buffer);
    return { draft: parseResume(text), readable: text.trim().length > 0 };
}

export async function createCandidate(dto: CreateCandidateDto, actor: Actor): Promise<ICandidate> {
    const { jobId, resume, score, ...details } = dto;
    await findJob(jobId, actor.organizationId);
    await assertRoom(actor.organizationId, 'candidates');
    if (resume) assertResumeFile(resume.mimeType, Buffer.from(resume.contentBase64, 'base64'));

    const known = await findExisting(jobId, actor.organizationId, [details]);
    if (matchExisting(known, details)) {
        throw new ConflictError(
            'This person is already in this role. Open their profile instead.',
            'CANDIDATE_EXISTS'
        );
    }

    const candidate = await Candidate.create(newRecord(details, jobId, actor));
    const id = candidate._id.toString();
    if (resume) {
        try {
            await uploadFile(
                {
                    ...resume,
                    ownerType: 'candidate',
                    ownerId: id,
                    kind: 'resume',
                    extractedText: '',
                },
                actor.userId,
                actor.organizationId
            );
        } catch (error) {
            // Saving a person without the resume they were given would hide the failure.
            await Candidate.deleteOne({ _id: id });
            throw error;
        }
    }
    if (score) await queueScores([id], actor.organizationId);
    return (await Candidate.findById(id).lean()) as unknown as ICandidate;
}

export interface ImportRow {
    line: number;
    name: string;
    email: string;
    status: 'ready' | 'duplicate' | 'invalid';
    problem?: string;
}

/** Check a CSV, and add the good rows unless it is only a preview. */
export async function importCandidates(
    jobId: string,
    dto: { csv: string; preview: boolean; score: boolean },
    actor: Actor
): Promise<{ rows: ImportRow[]; ready: number; added: number; ignoredColumns: string[] }> {
    await findJob(jobId, actor.organizationId);
    const { records, ignoredColumns } = readCsv(dto.csv);

    const parsed = records.map(({ line, values }) => ({
        line,
        values,
        result: newCandidateSchema.safeParse(values),
    }));
    const people = parsed.flatMap(row => (row.result.success ? [row.result.data] : []));
    const known = await findExisting(jobId, actor.organizationId, people);

    const accepted: NewCandidate[] = [];
    const rows = parsed.map(({ line, values, result }): ImportRow => {
        const row = { line, name: values.name ?? '', email: values.email ?? '' };
        if (!result.success) {
            return { ...row, status: 'invalid', problem: result.error.errors[0].message };
        }
        if (matchExisting(known, result.data)) {
            return { ...row, status: 'duplicate', problem: 'Already in this role' };
        }
        if (matchExisting(accepted, result.data)) {
            return { ...row, status: 'duplicate', problem: 'Listed twice in this file' };
        }
        accepted.push(result.data);
        return { ...row, status: 'ready' };
    });

    if (dto.preview || accepted.length === 0) {
        return { rows, ready: accepted.length, added: 0, ignoredColumns };
    }
    await assertRoom(actor.organizationId, 'candidates', accepted.length);
    const created = await Candidate.insertMany(
        accepted.map(person =>
            newRecord({ ...person, source: person.source || 'import' }, jobId, actor)
        )
    );
    if (dto.score) {
        await queueScores(
            created.map(candidate => candidate._id.toString()),
            actor.organizationId
        );
    }
    return { rows, ready: accepted.length, added: created.length, ignoredColumns };
}

const COLUMNS: Record<string, keyof NewCandidate> = {
    name: 'name',
    fullname: 'name',
    candidatename: 'name',
    email: 'email',
    emailaddress: 'email',
    phone: 'phone',
    phonenumber: 'phone',
    mobile: 'phone',
    title: 'currentTitle',
    jobtitle: 'currentTitle',
    currenttitle: 'currentTitle',
    company: 'currentCompany',
    currentcompany: 'currentCompany',
    location: 'location',
    city: 'location',
    linkedin: 'linkedinUrl',
    linkedinurl: 'linkedinUrl',
    github: 'githubUrl',
    githuburl: 'githubUrl',
    portfolio: 'portfolioUrl',
    website: 'portfolioUrl',
    skills: 'skills',
    experience: 'experience',
    source: 'source',
    notes: 'notes',
    tags: 'tags',
};

function readCsv(csv: string) {
    let table: Array<{ record: string[]; info: { lines: number } }>;
    try {
        table = parse(csv, {
            bom: true,
            delimiter: [',', ';', '\t'],
            info: true,
            relax_column_count: true,
            skip_empty_lines: true,
            trim: true,
        }) as any;
    } catch {
        throw new ValidationError('This file could not be read. Save it as CSV and try again.');
    }
    const [header, ...body] = table;
    const fields = (header?.record ?? []).map(
        title => COLUMNS[title.toLowerCase().replace(/[^a-z]/g, '')]
    );
    if (!fields.includes('name')) {
        throw new ValidationError('The first row must have a column called Name.');
    }
    if (body.length === 0) throw new ValidationError('There are no people in this file.');
    if (body.length > MAX_IMPORT_ROWS) {
        throw new ValidationError(`Import at most ${MAX_IMPORT_ROWS} people at a time.`);
    }

    const records = body.map(({ record, info }) => {
        const values: Record<string, any> = {};
        fields.forEach((field, index) => {
            const value = record[index];
            if (!field || !value) return;
            values[field] = field === 'skills' || field === 'tags' ? splitList(value) : value;
        });
        return { line: info.lines, values };
    });
    return {
        records,
        ignoredColumns: header.record.filter((title, index) => title && !fields[index]),
    };
}

const splitList = (value: string) =>
    value
        .split(/[,;|]/)
        .map(item => item.trim())
        .filter(Boolean);

async function findJob(jobId: string, organizationId: string) {
    const job = await Job.findOne({ _id: jobId, organizationId }).select('_id').lean();
    if (!job) throw new NotFoundError('Job');
}

type Identity = { email?: string | null; linkedinUrl?: string };

function findExisting(jobId: string, organizationId: string, people: Identity[]) {
    const emails = people.flatMap(person => person.email || []);
    const profiles = people.flatMap(person => person.linkedinUrl || []);
    return Candidate.find({
        organizationId,
        jobId,
        $or: [{ email: { $in: emails } }, { linkedinUrl: { $in: profiles } }],
    })
        .select('email linkedinUrl')
        .lean();
}

const matchExisting = (known: Identity[], person: Identity) =>
    known.some(
        other =>
            (person.email && other.email === person.email) ||
            (person.linkedinUrl && other.linkedinUrl === person.linkedinUrl)
    );

function newRecord(details: NewCandidate, jobId: string, actor: Actor) {
    return {
        ...details,
        email: details.email || null,
        // Left out when empty, because the unique index only covers real links.
        linkedinUrl: details.linkedinUrl || undefined,
        headline:
            details.headline ||
            [details.currentTitle, details.currentCompany].filter(Boolean).join(' at '),
        source: details.source || 'manual',
        status: 'new' as const,
        organizationId: new mongoose.Types.ObjectId(actor.organizationId),
        jobId: new mongoose.Types.ObjectId(jobId),
        ownerUserId: actor.userId,
        lastActivityAt: new Date(),
    };
}

/** The people are already saved, so a queue problem must not look like a failed save. */
export async function queueScores(candidateIds: string[], organizationId: string) {
    try {
        for (const id of candidateIds) await scoreCandidate(id, false, organizationId);
    } catch (error) {
        logger.error('Could not queue scoring for new candidates', {
            error: error instanceof Error ? error.message : String(error),
        });
    }
}
