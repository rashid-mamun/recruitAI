import type { Types } from 'mongoose';
import { Candidate } from './candidate.model';
import { Message } from './message.model';
import { StageChange } from './stage-change.model';
import { Comment } from '@/modules/collaboration/comment.model';
import { AUTOMATIC, WITHOUT_OFFERS } from '@/modules/communications/communication.service';
import { EmailDelivery } from '@/modules/communications/email-delivery.model';
import { Evaluation } from '@/modules/evaluations/evaluation.model';
import { Interview } from '@/modules/interviews/interview.model';
import { Offer } from '@/modules/offers/offer.model';
import { NotFoundError } from '@/middleware/errorHandler';
import type { CandidateStatus } from '@/types';

type Kind =
    | 'added'
    | 'applied'
    | 'match'
    | 'message'
    | 'reply'
    | 'email'
    | 'automatic_email'
    | 'email_failed'
    | 'stage'
    | 'note'
    | 'interview_planned'
    | 'interview_held'
    | 'interview_cancelled'
    | 'scorecard'
    | 'scorecard_checked'
    | 'offer_sent'
    | 'offer_accepted'
    | 'offer_declined'
    | 'offer_withdrawn';

export interface TimelineEvent {
    id: string;
    kind: Kind;
    at: Date;
    /** What was said or written. */
    text?: string;
    /** Who wrote a note. */
    by?: string;
    stage?: CandidateStatus;
    score?: number;
    /** False when a score came from matching keywords. */
    byAi?: boolean;
    /** When an interview takes place. */
    when?: Date | null;
}

const LIMIT = 200;
const SOON = 10_000;
const HELD = ['completed', 'analyzing', 'analysis_ready', 'reviewed'];
/** What moves someone to another stage by itself. */
const MOVES = new Set<Kind>([
    'match',
    'message',
    'reply',
    'email',
    'interview_planned',
    'offer_accepted',
    'offer_declined',
]);
const short = (text?: string | null) =>
    text && text.length > 300 ? `${text.slice(0, 300).trimEnd()}…` : (text ?? undefined);

interface Reader {
    organizationId: string;
    userId: string;
    role?: string;
}

/** Everything that happened with one person, newest first, as far as this reader may know it. */
export async function getTimeline(candidateId: string, reader: Reader) {
    const { organizationId, userId, role } = reader;
    const person = await Candidate.findOne({ _id: candidateId, organizationId })
        .select('-resumeText')
        .lean();
    if (!person) throw new NotFoundError('Candidate');

    // The same lines as everywhere else: an interviewer gets no conversation, offer or
    // scorecard, and only a person who can make offers sees them.
    const interviewer = role === 'interviewer';
    const offersToo = !interviewer && role !== 'viewer';
    const own = { candidateId: person._id };
    const none = Promise.resolve([] as never[]);
    const newest = { createdAt: -1 as const };

    const [messages, emails, changes, comments, interviews, evaluations, offers] =
        await Promise.all([
            interviewer ? none : Message.find(own).sort(newest).limit(LIMIT).lean(),
            interviewer
                ? none
                : EmailDelivery.find({
                      ...own,
                      organizationId,
                      status: { $ne: 'preview' },
                      ...(offersToo ? {} : WITHOUT_OFFERS),
                  })
                      .select('subject status sentBy sentAt createdAt')
                      .sort(newest)
                      .limit(LIMIT)
                      .lean(),
            StageChange.find(own).sort(newest).limit(LIMIT).lean(),
            Comment.find({
                resourceType: 'candidate',
                resourceId: person._id,
                organizationId,
                $or: [{ visibility: { $ne: 'private' } }, { createdBy: userId }],
            })
                .sort(newest)
                .limit(LIMIT)
                .lean(),
            Interview.find({
                ...own,
                organizationId,
                ...(interviewer ? { interviewerIds: userId } : {}),
            })
                .select('title status scheduledAt createdAt updatedAt')
                .sort(newest)
                .limit(LIMIT)
                .lean(),
            interviewer
                ? none
                : Evaluation.find({ ...own, organizationId })
                      .select('overallScore reviewStatus reviewedAt createdAt')
                      .lean(),
            offersToo
                ? Offer.find({ ...own, organizationId, status: { $ne: 'draft' } })
                      .sort(newest)
                      .limit(LIMIT)
                      .lean()
                : none,
        ]);

    const events: TimelineEvent[] = [];
    const add = (kind: Kind, id: unknown, at: Date | null | undefined, rest = {}) => {
        if (at) events.push({ id: `${kind}-${String(id)}`, kind, at, ...rest });
    };

    if (person.appliedAt) add('applied', person._id, person.appliedAt);
    // Someone who applied was added by applying, so that is one event.
    if (!person.appliedAt || !near(person.createdAt, person.appliedAt, 60_000)) {
        add('added', person._id, person.createdAt, { text: person.source });
    }
    if (person.score?.value != null) {
        add('match', person._id, person.scoredAt ?? person.score.cachedAt, {
            score: person.score.value,
            byAi: person.score.source !== 'fallback',
        });
    }
    for (const email of emails) {
        const kind =
            email.status === 'failed'
                ? 'email_failed'
                : email.sentBy === AUTOMATIC
                  ? 'automatic_email'
                  : 'email';
        add(kind, email._id, email.sentAt ?? email.createdAt, { text: email.subject });
    }
    for (const message of messages) {
        if (message.role === 'candidate') {
            add('reply', message._id, message.createdAt, { text: short(message.content) });
        } else if (message.sentAt) {
            // A draft that was emailed is already here as that email.
            const emailed = events.some(
                event => event.kind === 'email' && near(event.at, message.sentAt, 60_000)
            );
            if (!emailed) add('message', message._id, message.sentAt);
        }
    }
    for (const comment of comments) {
        add('note', comment._id, comment.createdAt, {
            text: short(comment.body),
            by: comment.createdByName,
        });
    }
    for (const item of interviews) {
        const about = { text: item.title, when: item.scheduledAt ?? null };
        add('interview_planned', item._id, item.createdAt, about);
        if (item.status === 'cancelled') {
            add('interview_cancelled', item._id, item.updatedAt, about);
        } else if (HELD.includes(item.status)) {
            add('interview_held', item._id, item.scheduledAt ?? item.updatedAt, about);
        }
    }
    for (const item of evaluations) {
        const checked = item.reviewStatus === 'reviewed';
        add(
            checked ? 'scorecard_checked' : 'scorecard',
            item._id,
            item.reviewedAt ?? item.createdAt,
            {
                score: item.overallScore,
            }
        );
    }
    for (const offer of offers) {
        add('offer_sent', offer._id, offer.sentAt, { text: offer.title });
        if (offer.status === 'withdrawn') {
            add('offer_withdrawn', offer._id, offer.updatedAt, { text: offer.title });
        } else if (offer.status !== 'open') {
            add(
                offer.status === 'accepted' ? 'offer_accepted' : 'offer_declined',
                offer._id,
                offer.respondedAt,
                { text: short(offer.note) || offer.title }
            );
        }
    }
    if (!interviewer) {
        const causes = events.filter(event => MOVES.has(event.kind)).map(event => event.at);
        for (const change of changes) {
            // A reply that moves someone to Replied is one event, not two.
            if (causes.some(at => near(at, change.createdAt, SOON))) continue;
            add('stage', change._id, change.createdAt, { stage: change.to });
        }
    }

    events.sort((a, b) => b.at.getTime() - a.at.getTime());
    return {
        events: events.slice(0, LIMIT),
        /** When the person came into each stage they have been in, as far as it is known. */
        stages: stageDates(person, changes),
        /** The stage someone was in before they were closed. */
        closedFrom: ['not_interested', 'rejected'].includes(person.status)
            ? (changes.find(change => change.to === person.status)?.from ?? null)
            : null,
    };
}

const near = (a: Date | null | undefined, b: Date | null | undefined, within: number) =>
    Boolean(a && b) && Math.abs(a!.getTime() - b!.getTime()) <= within;

function stageDates(
    person: {
        createdAt: Date;
        scoredAt?: Date | null;
        contactedAt?: Date | null;
        respondedAt?: Date | null;
        hiredAt?: Date | null;
    },
    changes: Array<{ _id: Types.ObjectId; to: CandidateStatus; createdAt: Date }>
) {
    const dates: Partial<Record<CandidateStatus, Date>> = { new: person.createdAt };
    if (person.scoredAt) dates.scored = person.scoredAt;
    if (person.contactedAt) dates.contacted = person.contactedAt;
    if (person.respondedAt) dates.responded = person.respondedAt;
    if (person.hiredAt) dates.hired = person.hiredAt;
    // Newest first, so the last one written is the first time.
    for (const change of changes) dates[change.to] = change.createdAt;
    return dates;
}
