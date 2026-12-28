import { Interview } from './interview.model';
import { findClashes, markScheduling } from './interview.service';
import { Candidate } from '@/modules/candidates/candidate.model';
import { Job } from '@/modules/jobs/job.model';
import { Organization } from '@/modules/organizations/organization.model';
import { brandOf } from '@/modules/organizations/workspace-settings';
import { User } from '@/modules/auth/user.model';
import {
    assertMayContact,
    emailCandidate,
    sendInterviewInvite,
} from '@/modules/communications/communication.service';
import { notifyPeople } from '@/modules/notifications/notification.service';
import { readableTime } from '@/modules/communications/calendar';
import { AppError, ConflictError, NotFoundError, ValidationError } from '@/middleware/errorHandler';
import { logger } from '@/config/logger';
import { linkKey, readLinkKey, webUrl } from '@/utils/signed-link';
import type { IInterview } from '@/types';

const bookingUrl = (interviewId: string) => webUrl(`/book#${linkKey('booking', interviewId)}`);

/** The link where the candidate chooses a time, and the email that carries it. */
export async function shareBookingLink(
    interviewId: string,
    organizationId: string,
    userId: string,
    send: boolean
) {
    const interview = await Interview.findOne({ _id: interviewId, organizationId }).lean();
    if (!interview) throw new NotFoundError('Interview');
    if (interview.status !== 'draft' || interview.scheduledAt) {
        throw new ConflictError('This interview already has a time.');
    }
    if (!futureTimes(interview.proposedTimes).length) {
        throw new ValidationError('Add at least one time that is still to come.');
    }
    const [candidate, job, organization, sender] = await Promise.all([
        Candidate.findOne({ _id: interview.candidateId, organizationId }).lean(),
        Job.findOne({ _id: interview.jobId, organizationId }).lean(),
        Organization.findById(organizationId).select('name').lean(),
        User.findById(userId).select('email').lean(),
    ]);
    if (!candidate) throw new NotFoundError('Candidate');
    if (!job) throw new NotFoundError('Job');
    assertMayContact(candidate);

    const url = bookingUrl(interviewId);
    await Interview.updateOne({ _id: interviewId }, { $set: { bookingBy: userId } });
    if (!send) return { url, sent: false };

    if (!candidate.email) throw new ValidationError('Candidate does not have an email address');
    const delivery = await emailCandidate({
        candidate,
        subject: `Choose a time for your interview: ${job.title}`,
        body: `Hello ${candidate.name},\n\nWe would like to talk with you about ${job.title}. Choose the time that suits you best:\n${url}\n\nYou will get a confirmation with a calendar file.\n\n${organization?.name ?? ''}`,
        fromName: organization?.name,
        replyTo: sender?.email,
        sentBy: userId,
        interviewId,
    });
    if (delivery.status === 'failed') {
        throw new AppError(
            'The email could not be sent. Copy the link and send it yourself, or try again.',
            502,
            'EMAIL_DELIVERY_FAILED'
        );
    }
    const sent = delivery.status === 'sent';
    if (sent) {
        await Interview.updateOne(
            { _id: interviewId },
            { $set: { bookingSentAt: new Date(), bookingNote: '' } }
        );
    }
    return { url, sent };
}

const futureTimes = (times: Date[] = []) =>
    times
        .filter(time => new Date(time).getTime() > Date.now())
        .sort((a, b) => new Date(a).getTime() - new Date(b).getTime());

async function findBooking(key: string) {
    const link = readLinkKey('booking', key);
    const interview = link && (await Interview.findById(link.id).lean());
    // Without `bookingBy` nobody has shared this link.
    if (!interview?.bookingBy) {
        throw new AppError('This link does not work any more.', 404, 'BOOKING_NOT_FOUND');
    }
    return interview as unknown as IInterview;
}

const isOpen = (interview: IInterview) => interview.status === 'draft' && !interview.scheduledAt;

const clashesAt = (interview: IInterview, scheduledAt: Date) =>
    findClashes(
        { ...interview, scheduledAt, status: 'scheduled' },
        interview.organizationId!.toString()
    );

export async function viewBooking(key: string) {
    const interview = await findBooking(key);
    const [candidate, job, organization] = await Promise.all([
        Candidate.findById(interview.candidateId).select('name').lean(),
        Job.findById(interview.jobId).select('title').lean(),
        Organization.findById(interview.organizationId).select('name slug settings').lean(),
    ]);
    if (!candidate || !job) {
        throw new AppError('This link does not work any more.', 404, 'BOOKING_NOT_FOUND');
    }
    const planned = interview.status === 'scheduled' && interview.scheduledAt;
    const times: Date[] = [];
    if (isOpen(interview)) {
        for (const time of futureTimes(interview.proposedTimes)) {
            // Someone else may have taken the interviewer's time since the link was sent.
            if ((await clashesAt(interview, time)).length === 0) times.push(time);
        }
    }
    return {
        state: planned ? 'planned' : isOpen(interview) ? 'open' : 'closed',
        company: organization?.name ?? '',
        brand: organization && brandOf(organization),
        role: job.title,
        candidateName: candidate.name,
        durationMinutes: interview.durationMinutes || 60,
        location: planned ? (interview.location ?? '') : '',
        scheduledAt: planned ? interview.scheduledAt : null,
        times,
        noteSent: Boolean(interview.bookingNote),
    };
}

export async function chooseTime(key: string, time: Date) {
    const interview = await findBooking(key);
    const gone = () =>
        new ConflictError('This time is not free any more. Choose another one.', 'TIME_TAKEN');
    if (!isOpen(interview)) {
        throw new ConflictError('This interview already has a time.', 'ALREADY_PLANNED');
    }
    if (time.getTime() < Date.now() || (await clashesAt(interview, time)).length) throw gone();

    // One step, so two tabs or two clicks cannot both book.
    const booked = await Interview.findOneAndUpdate(
        { _id: interview._id, status: 'draft', scheduledAt: null, proposedTimes: time },
        { $set: { scheduledAt: time, status: 'scheduled', bookingNote: '' } },
        { returnDocument: 'after' }
    ).lean();
    if (!booked) throw gone();

    await markScheduling(interview.candidateId.toString());
    const organizationId = interview.organizationId!.toString();
    const candidate = await Candidate.findById(interview.candidateId).select('name').lean();
    let invited = false;
    try {
        await notifyPeople([interview.bookingBy], null, {
            organizationId,
            type: 'interview_booked',
            message: `${candidate?.name} chose ${readableTime(time, interview.timezone || 'UTC')}`,
            link: `/interviews/${interview._id}`,
        });
        invited = (await sendInterviewInvite(organizationId, interview.bookingBy!, interview._id))
            .sent;
    } catch (error) {
        // The time is booked. The team sees "Not invited" and can send the invite again.
        logger.error('Could not send the invite after a booking', {
            error: error instanceof Error ? error.message : String(error),
        });
    }
    return { scheduledAt: time, invited };
}

/** None of the times suit the candidate. */
export async function askForOtherTimes(key: string, note: string) {
    const interview = await findBooking(key);
    if (!isOpen(interview)) {
        throw new ConflictError('This interview already has a time.', 'ALREADY_PLANNED');
    }
    await Interview.updateOne({ _id: interview._id }, { $set: { bookingNote: note } });
    const candidate = await Candidate.findById(interview.candidateId).select('name').lean();
    await notifyPeople([interview.bookingBy], null, {
        organizationId: interview.organizationId!.toString(),
        type: 'booking_note',
        message: `${candidate?.name} needs other interview times`,
        link: `/interviews/${interview._id}`,
    });
}
