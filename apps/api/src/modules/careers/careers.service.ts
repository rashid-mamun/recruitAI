import mongoose from 'mongoose';
import { Candidate } from '@/modules/candidates/candidate.model';
import { queueScores } from '@/modules/candidates/candidate.intake';
import { parseResume } from '@/modules/candidates/resume-parser';
import { extractDocumentText } from '@/modules/files/document-text';
import { assertResumeFile, uploadFile } from '@/modules/files/file.service';
import { Job } from '@/modules/jobs/job.model';
import { Organization } from '@/modules/organizations/organization.model';
import { brandOf, careersSettings } from '@/modules/organizations/workspace-settings';
import { User } from '@/modules/auth/user.model';
import { notifyRecruiters } from '@/modules/notifications/notification.service';
import { AUTOMATIC, emailCandidate } from '@/modules/communications/communication.service';
import { recordAuditLog } from '@/modules/audit/audit.service';
import { NotFoundError } from '@/middleware/errorHandler';
import { logger } from '@/config/logger';
import { isEmailDeliveryConfigured } from '@/services/email.service';
import type { ApplicationDto } from './careers.schema';

const OPEN = { isPublic: true, status: 'active' as const, deletedAt: null };
const DAY = 24 * 60 * 60 * 1000;

async function findWorkspace(slug: string) {
    const organization = await Organization.findOne({
        slug: slug.toLowerCase(),
        status: 'active',
    }).lean();
    if (!organization) throw new NotFoundError('Careers page');
    return organization;
}

/** Only what a visitor needs. The rest of the workspace stays private. */
const publicRole = (job: any) => ({
    _id: job._id.toString(),
    title: job.title,
    location: job.location,
    type: job.type,
    publishedAt: job.publishedAt ?? job.createdAt,
});

export async function getCareersPage(slug: string) {
    const organization = await findWorkspace(slug);
    const jobs = await Job.find({ ...OPEN, organizationId: organization._id })
        .sort({ publishedAt: -1 })
        .limit(200)
        .lean();
    const { headline, about, showSteps } = careersSettings(organization as any);
    return {
        name: organization.name,
        headline,
        about,
        showSteps,
        brand: brandOf(organization),
        roles: jobs.map(publicRole),
    };
}

async function findOpenRole(slug: string, jobId: string) {
    const organization = await findWorkspace(slug);
    const job = mongoose.isValidObjectId(jobId)
        ? await Job.findOne({ ...OPEN, _id: jobId, organizationId: organization._id }).lean()
        : null;
    if (!job) throw new NotFoundError('Role');
    return { organization, job };
}

export async function getOpenRole(slug: string, jobId: string) {
    const { organization, job } = await findOpenRole(slug, jobId);
    return {
        ...publicRole(job),
        company: organization.name,
        about: careersSettings(organization as any).about,
        brand: brandOf(organization),
        description: job.description,
        requirements: job.requirements,
    };
}

/**
 * Save an application. The answer is the same for everyone, so nobody can use
 * the form to find out who is already known here.
 */
export async function apply(slug: string, jobId: string, dto: ApplicationDto): Promise<void> {
    if (dto.website) return;
    const { organization, job } = await findOpenRole(slug, jobId);
    const { resume, message, email } = dto;
    const buffer = Buffer.from(resume.contentBase64, 'base64');
    assertResumeFile(resume.mimeType, buffer);
    const read = parseResume(await extractDocumentText(resume.mimeType, buffer));
    const organizationId = organization._id.toString();

    const known = await Candidate.findOne({ organizationId, jobId, email });
    // The same person pressing the button twice, or a script sending the form again and again.
    if (known?.appliedAt && Date.now() - known.appliedAt.getTime() < DAY) return;

    const now = new Date();
    const linkedinUrl = dto.linkedinUrl || read.linkedinUrl || '';
    // A link that someone else in this role already has would be refused by the database.
    const linkTaken =
        linkedinUrl &&
        (await Candidate.exists({ organizationId, jobId, linkedinUrl, email: { $ne: email } }));
    const details = {
        phone: dto.phone || read.phone || '',
        linkedinUrl: linkTaken ? undefined : linkedinUrl || undefined,
        portfolioUrl: dto.portfolioUrl,
        githubUrl: read.githubUrl || '',
        currentTitle: read.currentTitle || '',
        skills: read.skills ?? [],
        experience: read.experience || '',
    };
    const application = {
        appliedAt: now,
        lastActivityAt: now,
        consentStatus: 'granted' as const,
        sourceDetails: { ...(known?.sourceDetails ?? {}), message, consentAt: now },
    };

    let candidate = known;
    if (known) {
        // Someone the team already added. What the team wrote stays, and gaps are filled in.
        const gaps = Object.entries(details).filter(
            ([field, value]) =>
                value?.length && !(known.get(field) as string | string[] | undefined)?.length
        );
        await Candidate.updateOne(
            { _id: known._id },
            { $set: { ...Object.fromEntries(gaps), ...application } }
        );
    } else {
        candidate = await Candidate.create({
            ...details,
            ...application,
            name: dto.name,
            email,
            headline: details.currentTitle,
            source: 'careers',
            status: 'new',
            organizationId: organization._id,
            jobId: job._id,
            ownerUserId: job.publishedBy ?? null,
        });
    }
    const id = candidate!._id.toString();
    try {
        await uploadFile(
            { ...resume, ownerType: 'candidate', ownerId: id, kind: 'resume', extractedText: '' },
            null,
            organizationId
        );
    } catch (error) {
        // Without the resume there is no application, so the person has to be able to try again.
        if (known) await Candidate.updateOne({ _id: id }, { $set: { appliedAt: null } });
        else await Candidate.deleteOne({ _id: id });
        throw error;
    }

    // The application is safe now. None of the rest may turn it into an error for the applicant.
    const results = await Promise.allSettled([
        queueScores([id], organizationId),
        notifyRecruiters({
            organizationId,
            type: 'application',
            message: `${dto.name} applied for ${job.title}`,
            link: `/candidates/${id}`,
        }),
        recordAuditLog({
            organizationId,
            action: 'candidate.applied',
            resourceType: 'candidate',
            resourceId: id,
        }),
        thankApplicant(id, organization, job),
    ]);
    for (const result of results) {
        if (result.status === 'rejected') {
            logger.error('Could not finish a step after an application', {
                error: String(result.reason),
            });
        }
    }
}

async function thankApplicant(candidateId: string, organization: any, job: any) {
    // Nothing would be sent, and nobody asked for a preview.
    if (!isEmailDeliveryConfigured() || !careersSettings(organization).confirmApplications) return;
    const [candidate, publisher] = await Promise.all([
        Candidate.findById(candidateId).lean(),
        job.publishedBy ? User.findById(job.publishedBy).select('email').lean() : null,
    ]);
    await emailCandidate({
        candidate: candidate!,
        subject: `We received your application: ${job.title}`,
        body: `Hello ${candidate!.name},\n\nThank you for applying for ${job.title} at ${organization.name}. We have your resume and will read it.\n\nWe will write to this address when there is news.\n\n${organization.name}`,
        fromName: organization.name,
        replyTo: publisher?.email,
        sentBy: AUTOMATIC,
    });
}
