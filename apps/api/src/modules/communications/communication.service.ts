import { env } from '@/config/env';
import { Candidate } from '@/modules/candidates/candidate.model';
import { BEFORE_CONTACTED } from '@/modules/candidates/candidate.stage';
import { Job } from '@/modules/jobs/job.model';
import { Organization } from '@/modules/organizations/organization.model';
import { AppError, ConflictError, NotFoundError, ValidationError } from '@/middleware/errorHandler';
import { User } from '@/modules/auth/user.model';
import { createNotification } from '@/modules/notifications/notification.service';
import { calendarFile, googleCalendarUrl, readableTime, type CalendarEvent } from './calendar';
import { sendTransactionalEmail } from '@/services/email.service';
import { CommunicationTemplate } from './communication-template.model';
import { EmailDelivery } from './email-delivery.model';
import { Interview } from '@/modules/interviews/interview.model';

export async function listTemplates(organizationId: string) {
    return CommunicationTemplate.find({ organizationId }).sort({ kind: 1, name: 1 }).lean();
}
export async function saveTemplate(organizationId: string, userId: string, dto: any, id?: string) {
    if (id) {
        const value = await CommunicationTemplate.findOneAndUpdate(
            { _id: id, organizationId },
            { $set: dto },
            { returnDocument: 'after', runValidators: true }
        ).lean();
        if (!value) throw new NotFoundError('Template');
        return value;
    }
    return (
        await CommunicationTemplate.create({ ...dto, organizationId, createdBy: userId })
    ).toJSON();
}
export async function deleteTemplate(organizationId: string, id: string) {
    const result = await CommunicationTemplate.deleteOne({ _id: id, organizationId });
    if (!result.deletedCount) throw new NotFoundError('Template');
}
export async function sendCandidateEmail(
    organizationId: string,
    userId: string,
    candidateId: string,
    dto: { templateId?: string; subject?: string; body?: string },
    interviewId?: string
) {
    const candidate = await Candidate.findOne({ _id: candidateId, organizationId }).lean();
    if (!candidate) throw new NotFoundError('Candidate');
    if (!candidate.email) throw new ValidationError('Candidate does not have an email address');
    assertMayContact(candidate);
    const [job, organization, sender] = await Promise.all([
        Job.findOne({ _id: candidate.jobId, organizationId }).lean(),
        Organization.findById(organizationId).select('name').lean(),
        User.findById(userId).select('email').lean(),
    ]);
    if (!job) throw new NotFoundError('Job');
    const template = dto.templateId
        ? await CommunicationTemplate.findOne({ _id: dto.templateId, organizationId }).lean()
        : null;
    if (dto.templateId && !template) throw new NotFoundError('Template');
    const variables: Record<string, string> = {
        candidateName: candidate.name,
        jobTitle: job.title,
        companyName: organization?.name ?? '',
    };
    const subject = render(template?.subject ?? dto.subject!, variables);
    const body = render(template?.body ?? dto.body!, variables);
    const delivery = await emailCandidate({
        candidate,
        subject,
        body,
        fromName: organization?.name,
        replyTo: sender?.email,
        sentBy: userId,
        interviewId,
        templateId: template?._id.toString(),
    });
    // A preview or a failed email never reached the candidate, so it does not count as contact.
    if (delivery.status === 'sent') {
        const now = new Date();
        await Candidate.updateOne(
            { _id: candidateId, organizationId },
            { $set: { contactedAt: now, lastActivityAt: now } }
        );
        await Candidate.updateOne(
            { _id: candidateId, organizationId, status: { $in: BEFORE_CONTACTED } },
            { $set: { status: 'contacted' } }
        );
    }
    return delivery;
}

/** Written by the app itself, such as a thank-you for applying. */
export const AUTOMATIC = 'automatic';

/** Email a candidate and keep a record in their conversation, also when it fails. */
export async function emailCandidate(input: {
    candidate: { _id: unknown; organizationId?: unknown; jobId: unknown; email?: string | null };
    subject: string;
    body: string;
    fromName?: string;
    replyTo?: string;
    sentBy: string;
    interviewId?: string;
    offerId?: string;
    templateId?: string;
}) {
    const { candidate, subject, body } = input;
    const record = {
        organizationId: candidate.organizationId,
        candidateId: candidate._id,
        jobId: candidate.jobId,
        interviewId: input.interviewId ?? null,
        offerId: input.offerId ?? null,
        templateId: input.templateId ?? null,
        to: candidate.email!,
        subject,
        body,
        sentBy: input.sentBy,
    };
    let result: Record<string, unknown>;
    try {
        const sent = await sendTransactionalEmail({
            to: candidate.email!,
            subject,
            html: textHtml(body),
            text: body,
            fromName: input.fromName,
            replyTo: input.replyTo,
        });
        result = {
            status: sent.provider === 'preview' ? 'preview' : 'sent',
            provider: sent.provider,
            providerMessageId: sent.messageId ?? null,
            sentAt: new Date(),
        };
    } catch (error) {
        result = {
            status: 'failed',
            provider: env.EMAIL_DELIVERY_MODE,
            error: error instanceof Error ? error.message : String(error),
        };
    }
    return (await EmailDelivery.create({ ...record, ...result } as any)).toJSON();
}

/** Emails without an offer. Those sent before `offerId` existed are known by their words. */
export const WITHOUT_OFFERS = {
    offerId: null,
    subject: { $not: /^(Your offer from |You accepted: )/ },
    body: { $not: /\/offer#/ },
};

/** A viewer reads the conversation, but gets no offer and no link that acts for the candidate. */
export async function listDeliveries(organizationId: string, candidateId: string, role?: string) {
    const exists = await Candidate.exists({ _id: candidateId, organizationId });
    if (!exists) throw new NotFoundError('Candidate');
    const viewer = role === 'viewer';
    const emails = await EmailDelivery.find({
        organizationId,
        candidateId,
        ...(viewer ? WITHOUT_OFFERS : {}),
    })
        .sort({ createdAt: -1 })
        .lean();
    if (!viewer) return emails;
    return emails.map(email => ({ ...email, body: email.body.replace(/\/book#\S+/g, '/book') }));
}
export async function applyDeliveryEvent(providerMessageId: string, event: string, error?: string) {
    return EmailDelivery.findOneAndUpdate(
        { providerMessageId },
        {
            $set: {
                status: event,
                error: error ?? null,
                ...(event === 'delivered' ? { deliveredAt: new Date() } : {}),
                ...(event === 'replied' ? { repliedAt: new Date() } : {}),
            },
        },
        { returnDocument: 'after' }
    ).lean();
}
type InterviewMail = Awaited<ReturnType<typeof loadInterviewMail>>;

/** Everything an interview email needs, checked before anything is sent. */
async function loadInterviewMail(organizationId: string, userId: string, interviewId: string) {
    const interview = await Interview.findOne({ _id: interviewId, organizationId }).lean();
    if (!interview) throw new NotFoundError('Interview');
    const [candidate, job, organization, sender, interviewers] = await Promise.all([
        Candidate.findOne({ _id: interview.candidateId, organizationId }).lean(),
        Job.findOne({ _id: interview.jobId, organizationId }).lean(),
        Organization.findById(organizationId).select('name').lean(),
        User.findById(userId).select('name email').lean(),
        User.find({ _id: { $in: interview.interviewerIds ?? [] } })
            .select('name email')
            .lean(),
    ]);
    if (!candidate) throw new NotFoundError('Candidate');
    if (!job) throw new NotFoundError('Job');
    return { interview, candidate, job, organization, sender: sender!, interviewers };
}

function interviewEvent(mail: InterviewMail, sequence: number, cancelled = false): CalendarEvent {
    const { interview, candidate, job, organization, sender, interviewers } = mail;
    const start = new Date(interview.scheduledAt!);
    return {
        uid: interview._id.toString(),
        title: `${interview.title}: ${job.title}`,
        start,
        end: new Date(start.getTime() + (interview.durationMinutes || 60) * 60_000),
        description: [
            `${candidate.name}, ${job.title}`,
            organization?.name,
            interviewers.length && `With ${interviewers.map(person => person.name).join(', ')}`,
            interview.location && `Where: ${interview.location}`,
        ]
            .filter(Boolean)
            .join('\n'),
        location: interview.location ?? '',
        organizer: { name: sender.name, email: sender.email },
        attendees: [candidate, ...interviewers].flatMap(person =>
            person.email ? [{ name: person.name, email: person.email }] : []
        ),
        sequence,
        cancelled,
    };
}

/** Email the candidate and record it, then tell the interviewers in the app and by email. */
async function deliverInterviewMail(
    mail: InterviewMail,
    event: CalendarEvent,
    message: { subject: string; body: string; notice: string }
) {
    const { interview, candidate, job, organization, sender, interviewers } = mail;
    const organizationId = interview.organizationId!.toString();
    const email = (to: string, body: string) =>
        sendTransactionalEmail({
            to,
            subject: message.subject,
            html: textHtml(body),
            text: body,
            fromName: organization?.name,
            replyTo: sender.email,
            attachments: [
                {
                    filename: 'interview.ics',
                    content: calendarFile(event),
                    contentType: `text/calendar; method=${event.cancelled ? 'CANCEL' : 'REQUEST'}`,
                },
            ],
        });
    const record = {
        organizationId,
        candidateId: candidate._id,
        jobId: job._id,
        interviewId: interview._id,
        to: candidate.email!,
        subject: message.subject,
        body: message.body,
        sentBy: sender._id.toString(),
    };

    let sent: Awaited<ReturnType<typeof sendTransactionalEmail>>;
    try {
        sent = await email(candidate.email!, message.body);
    } catch (error) {
        await EmailDelivery.create({
            ...record,
            status: 'failed',
            provider: env.EMAIL_DELIVERY_MODE,
            error: error instanceof Error ? error.message : String(error),
        });
        throw new AppError(
            'The email could not be sent. Check the address, or try again in a moment.',
            502,
            'EMAIL_DELIVERY_FAILED'
        );
    }
    const delivery = await EmailDelivery.create({
        ...record,
        status: sent.provider !== 'preview' ? 'sent' : 'preview',
        provider: sent.provider,
        providerMessageId: sent.messageId ?? null,
        sentAt: new Date(),
    });
    // The candidate has the email by now, so a problem here must not look like a failed invite.
    await Promise.allSettled(
        interviewers.flatMap(person => [
            createNotification({
                organizationId,
                recipientUserId: person._id.toString(),
                type: 'interview',
                message: message.notice,
                link: `/interviews/${interview._id}`,
            }),
            ...(sent.provider !== 'preview' ? [email(person.email, message.notice)] : []),
        ])
    );
    return delivery.toJSON();
}

export async function sendInterviewInvite(
    organizationId: string,
    userId: string,
    interviewId: string
) {
    const mail = await loadInterviewMail(organizationId, userId, interviewId);
    const { interview, candidate, job } = mail;
    if (!interview.scheduledAt)
        throw new ValidationError('Schedule the interview before sending an invite');
    if (!['draft', 'scheduled'].includes(interview.status)) {
        throw new ConflictError('This interview is already over or was cancelled.');
    }
    if (new Date(interview.scheduledAt) < new Date()) {
        throw new ValidationError('This time has passed. Choose a new time first.');
    }
    if (!candidate.email) throw new ValidationError('Candidate does not have an email address');
    assertMayContact(candidate);

    const updated = Boolean(interview.inviteSentAt);
    const sequence = (interview.inviteSequence ?? 0) + 1;
    const event = interviewEvent(mail, sequence);
    const calendarEventUrl = googleCalendarUrl(event);
    const when = readableTime(event.start, interview.timezone || 'UTC');
    const body = [
        `Hello ${candidate.name},`,
        updated
            ? `The details of your interview for ${job.title} have changed.`
            : `You are invited to an interview for ${job.title}.`,
        [
            `When: ${when}`,
            `How long: ${interview.durationMinutes || 60} minutes`,
            interview.location && `Where: ${interview.location}`,
        ]
            .filter(Boolean)
            .join('\n'),
        `Add it to Google Calendar: ${calendarEventUrl}`,
        'If this time does not suit you, reply to this email.',
    ].join('\n\n');
    const delivery = await deliverInterviewMail(mail, event, {
        subject: `${updated ? 'Updated interview' : 'Interview invitation'}: ${job.title}`,
        body,
        notice: `Interview with ${candidate.name} for ${job.title}: ${when}`,
    });

    // A preview never reached anyone, so it does not count as an invitation.
    const sent = delivery.provider !== 'preview';
    await Interview.updateOne(
        { _id: interviewId, organizationId },
        {
            $set: {
                status: 'scheduled',
                calendarEventUrl,
                ...(sent
                    ? { inviteSentAt: new Date(), inviteOutdated: false, inviteSequence: sequence }
                    : {}),
            },
        }
    );
    return { delivery, calendarEventUrl, sent };
}

export async function cancelInterview(organizationId: string, userId: string, interviewId: string) {
    const mail = await loadInterviewMail(organizationId, userId, interviewId);
    const { interview, candidate, job } = mail;
    if (!['draft', 'scheduled'].includes(interview.status)) {
        throw new ConflictError('Only an interview that has not happened yet can be cancelled.');
    }
    await Interview.updateOne(
        { _id: interviewId, organizationId },
        { $set: { status: 'cancelled' } }
    );

    // Nobody was invited, so there is nobody to tell.
    if (!interview.inviteSentAt || !interview.scheduledAt || !candidate.email) {
        return { notified: false };
    }
    const when = readableTime(new Date(interview.scheduledAt), interview.timezone || 'UTC');
    const event = interviewEvent(mail, (interview.inviteSequence ?? 0) + 1, true);
    try {
        const delivery = await deliverInterviewMail(mail, event, {
            subject: `Interview cancelled: ${job.title}`,
            body: `Hello ${candidate.name},\n\nYour interview for ${job.title} on ${when} is cancelled.`,
            notice: `Cancelled: interview with ${candidate.name} for ${job.title}, ${when}`,
        });
        return { notified: delivery.provider !== 'preview' };
    } catch {
        return { notified: false };
    }
}

export function assertMayContact(candidate: { consentStatus?: string | null }) {
    if (candidate.consentStatus === 'withdrawn') {
        throw new ConflictError('This candidate withdrew consent and cannot be contacted.');
    }
}
function render(value: string, variables: Record<string, string>) {
    return value.replace(/{{\s*(\w+)\s*}}/g, (_match, key: string) => variables[key] ?? '');
}
function textHtml(value: string) {
    // Links in our own messages have to open with a click.
    const text = value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/https?:\/\/[^\s<]+/g, link => `<a href="${link}">${link}</a>`);
    return `<div style="font-family:Arial,sans-serif;white-space:pre-wrap">${text}</div>`;
}
