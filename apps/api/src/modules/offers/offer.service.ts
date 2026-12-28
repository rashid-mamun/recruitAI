import { Offer, type IOffer } from './offer.model';
import { Candidate } from '@/modules/candidates/candidate.model';
import { Job } from '@/modules/jobs/job.model';
import { Organization } from '@/modules/organizations/organization.model';
import { brandOf } from '@/modules/organizations/workspace-settings';
import { User } from '@/modules/auth/user.model';
import { HiringDecision } from '@/modules/decisions/hiring-decision.model';
import {
    AUTOMATIC,
    assertMayContact,
    emailCandidate,
} from '@/modules/communications/communication.service';
import { notifyPeople } from '@/modules/notifications/notification.service';
import { recordAuditLog } from '@/modules/audit/audit.service';
import { AppError, ConflictError, NotFoundError, ValidationError } from '@/middleware/errorHandler';
import { isEmailDeliveryConfigured } from '@/services/email.service';
import { logger } from '@/config/logger';
import { linkKey, readLinkKey, webUrl } from '@/utils/signed-link';
import type { CreateOfferDto, UpdateOfferDto } from './offer.schema';

const isExpired = (offer: Pick<IOffer, 'status' | 'expiresAt'>) =>
    offer.status === 'open' && Boolean(offer.expiresAt) && offer.expiresAt!.getTime() < Date.now();

const offerUrl = (id: unknown) => webUrl(`/offer#${linkKey('offer', String(id))}`);

const present = (offer: any) => ({
    ...offer,
    expired: isExpired(offer),
    url: offer.status === 'draft' ? null : offerUrl(offer._id),
});

export async function listOffers(candidateId: string, organizationId: string) {
    const known = await Candidate.exists({ _id: candidateId, organizationId });
    if (!known) throw new NotFoundError('Candidate');
    const offers = await Offer.find({ candidateId, organizationId }).sort({ createdAt: -1 }).lean();
    return offers.map(present);
}

export async function createOffer(
    candidateId: string,
    organizationId: string,
    userId: string,
    dto: CreateOfferDto
) {
    const candidate = await Candidate.findOne({ _id: candidateId, organizationId }).lean();
    if (!candidate) throw new NotFoundError('Candidate');
    const current = await Offer.find({
        candidateId,
        organizationId,
        status: { $in: ['draft', 'open'] },
    }).lean();
    if (current.some(offer => !isExpired(offer))) {
        throw new ConflictError(
            'This candidate already has an offer. Finish or withdraw it first.'
        );
    }
    const offer = await Offer.create({
        ...dto,
        candidateId,
        organizationId,
        jobId: candidate.jobId,
        createdBy: userId,
    });
    return present(offer.toObject());
}

async function findOffer(id: string, organizationId: string) {
    const offer = await Offer.findOne({ _id: id, organizationId }).lean();
    if (!offer) throw new NotFoundError('Offer');
    return offer;
}

export async function updateOffer(id: string, organizationId: string, dto: UpdateOfferDto) {
    await findOffer(id, organizationId);
    // The candidate may be reading a sent offer, so it never changes under them.
    const offer = await Offer.findOneAndUpdate(
        { _id: id, organizationId, status: 'draft' },
        { $set: dto },
        { returnDocument: 'after', runValidators: true }
    ).lean();
    if (!offer) throw new ConflictError('A sent offer cannot be changed. Withdraw it first.');
    return present(offer);
}

export async function deleteOffer(id: string, organizationId: string) {
    await findOffer(id, organizationId);
    const { deletedCount } = await Offer.deleteOne({ _id: id, organizationId, status: 'draft' });
    if (!deletedCount) throw new ConflictError('Only a draft can be deleted.');
}

/** Open the offer for the candidate. By email, or only as a link to share by hand. */
export async function sendOffer(
    id: string,
    organizationId: string,
    userId: string,
    byEmail: boolean
) {
    const offer = await findOffer(id, organizationId);
    if (!['draft', 'open'].includes(offer.status)) {
        throw new ConflictError('This offer is already closed.');
    }
    if (offer.expiresAt && offer.expiresAt.getTime() < Date.now()) {
        throw new ValidationError('The last day to answer has passed.');
    }
    const [candidate, organization, sender] = await Promise.all([
        Candidate.findOne({ _id: offer.candidateId, organizationId }).lean(),
        Organization.findById(organizationId).select('name').lean(),
        User.findById(userId).select('email').lean(),
    ]);
    if (!candidate) throw new NotFoundError('Candidate');
    assertMayContact(candidate);

    let emailed = false;
    if (byEmail) {
        if (!candidate.email) throw new ValidationError('Candidate does not have an email address');
        if (!isEmailDeliveryConfigured()) {
            throw new AppError(
                'Email is not set up on this server. Copy the link instead.',
                503,
                'EMAIL_NOT_CONFIGURED'
            );
        }
        const delivery = await emailCandidate({
            candidate,
            subject: `Your offer from ${organization?.name ?? 'us'}: ${offer.title}`,
            body: `Hello ${candidate.name},\n\nWe are happy to offer you the role of ${offer.title}. Read the offer and give your answer here:\n${offerUrl(id)}\n\nIf you have questions, reply to this email.\n\n${organization?.name ?? ''}`,
            fromName: organization?.name,
            replyTo: sender?.email,
            sentBy: userId,
            offerId: String(id),
        });
        if (delivery.status === 'failed') {
            throw new AppError(
                'The email could not be sent. Copy the link and send it yourself, or try again.',
                502,
                'EMAIL_DELIVERY_FAILED'
            );
        }
        emailed = true;
    }

    const updated = await Offer.findOneAndUpdate(
        { _id: id, organizationId, status: { $in: ['draft', 'open'] } },
        {
            $set: {
                status: 'open',
                sentAt: offer.sentAt ?? new Date(),
                emailed: emailed || offer.emailed,
            },
        },
        { returnDocument: 'after' }
    ).lean();
    if (!updated) throw new ConflictError('This offer is already closed.');
    if (offer.status === 'draft') {
        await decide(offer, 'offer', `Offer sent: ${offer.title}`, userId);
        await Candidate.updateOne(
            { _id: offer.candidateId, organizationId },
            { $set: { lastActivityAt: new Date() } }
        );
    }
    return present(updated);
}

export async function withdrawOffer(id: string, organizationId: string) {
    await findOffer(id, organizationId);
    const offer = await Offer.findOneAndUpdate(
        { _id: id, organizationId, status: 'open' },
        { $set: { status: 'withdrawn' } },
        { returnDocument: 'after' }
    ).lean();
    if (!offer) throw new ConflictError('Only an offer waiting for an answer can be withdrawn.');
    return present(offer);
}

const decide = (offer: IOffer, decision: 'offer' | 'hired', reason: string, userId: string) =>
    HiringDecision.create({
        organizationId: offer.organizationId,
        jobId: offer.jobId,
        candidateId: offer.candidateId,
        decision,
        reason,
        decidedBy: userId,
    });

// ---- The candidate's side, opened with the link and without signing in.

async function findByKey(key: string) {
    const link = readLinkKey('offer', key);
    const offer = link && (await Offer.findById(link.id).lean());
    if (!offer || offer.status === 'draft') {
        throw new AppError('This link does not work any more.', 404, 'OFFER_NOT_FOUND');
    }
    return offer;
}

export async function viewOffer(key: string) {
    const offer = await findByKey(key);
    const [candidate, organization] = await Promise.all([
        Candidate.findById(offer.candidateId).select('name').lean(),
        Organization.findById(offer.organizationId).select('name slug settings').lean(),
    ]);
    if (!candidate) throw new AppError('This link does not work any more.', 404, 'OFFER_NOT_FOUND');
    const state = isExpired(offer) ? 'expired' : offer.status;
    const base = {
        state,
        company: organization?.name ?? '',
        brand: organization && brandOf(organization),
        title: offer.title,
    };
    // The terms of a withdrawn or expired offer no longer stand, so they are not shown.
    if (state === 'withdrawn' || state === 'expired') return base;
    return {
        ...base,
        candidateName: candidate.name,
        salary: offer.salary,
        startDate: offer.startDate,
        expiresAt: offer.expiresAt,
        letter: offer.letter,
        respondedAt: offer.respondedAt,
        respondedName: offer.respondedName,
    };
}

export async function answerOffer(
    key: string,
    answer: { accept: true; name: string } | { accept: false; note: string }
) {
    const found = await findByKey(key);
    const now = new Date();
    // One step, so two clicks or a withdrawal at the same moment cannot both count.
    const offer = await Offer.findOneAndUpdate(
        {
            _id: found._id,
            status: 'open',
            $or: [{ expiresAt: null }, { expiresAt: { $gte: now } }],
        },
        {
            $set: {
                status: answer.accept ? 'accepted' : 'declined',
                respondedAt: now,
                respondedName: answer.accept ? answer.name : '',
                note: answer.accept ? '' : answer.note,
            },
        },
        { returnDocument: 'after' }
    ).lean();
    if (!offer) {
        throw new ConflictError('This offer cannot be answered any more.', 'OFFER_CLOSED');
    }

    await Candidate.updateOne(
        { _id: offer.candidateId },
        {
            $set: {
                status: answer.accept ? 'hired' : 'not_interested',
                lastActivityAt: now,
                ...(answer.accept ? { hiredAt: now } : {}),
            },
        }
    );
    // The answer is saved. A failing email or notice must not look like a failed answer.
    const results = await Promise.allSettled([
        answer.accept
            ? decide(offer, 'hired', `Accepted the offer: ${offer.title}`, offer.createdBy)
            : null,
        tellTeam(offer, answer.accept),
        recordAuditLog({
            organizationId: offer.organizationId.toString(),
            action: answer.accept ? 'offer.accepted' : 'offer.declined',
            resourceType: 'candidate',
            resourceId: offer.candidateId.toString(),
        }),
        answer.accept ? sendCopy(offer) : null,
    ]);
    for (const result of results) {
        if (result.status === 'rejected') {
            logger.error('Could not finish a step after an offer was answered', {
                error: String(result.reason),
            });
        }
    }
    return viewOffer(key);
}

async function tellTeam(offer: IOffer, accepted: boolean) {
    const [candidate, job] = await Promise.all([
        Candidate.findById(offer.candidateId).select('name ownerUserId').lean(),
        Job.findById(offer.jobId).select('title').lean(),
    ]);
    await notifyPeople([offer.createdBy, candidate?.ownerUserId], null, {
        organizationId: offer.organizationId.toString(),
        type: accepted ? 'offer_accepted' : 'offer_declined',
        message: `${candidate?.name} ${accepted ? 'accepted' : 'declined'} the offer for ${job?.title ?? offer.title}`,
        link: `/candidates/${offer.candidateId}`,
    });
}

async function sendCopy(offer: IOffer) {
    if (!isEmailDeliveryConfigured()) return;
    const [candidate, organization, sender] = await Promise.all([
        Candidate.findById(offer.candidateId).lean(),
        Organization.findById(offer.organizationId).select('name').lean(),
        User.findById(offer.createdBy).select('email').lean(),
    ]);
    if (!candidate?.email) return;
    await emailCandidate({
        candidate,
        subject: `You accepted: ${offer.title} at ${organization?.name ?? ''}`,
        body: `Hello ${candidate.name},\n\nThank you. We have your answer, and here is a copy of what you accepted.\n\n${offer.letter}\n\nAccepted by ${offer.respondedName}.\n\n${organization?.name ?? ''}`,
        fromName: organization?.name,
        replyTo: sender?.email,
        sentBy: AUTOMATIC,
        offerId: String(offer._id),
    });
}
