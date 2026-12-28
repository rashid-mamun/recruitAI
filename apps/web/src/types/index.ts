export interface User {
    id: string;
    name: string;
    email: string;
    role?: string;
    /** Still has to open the link we emailed. */
    needsVerification?: boolean;
    workspaceRole?: 'owner' | 'admin' | 'recruiter' | 'interviewer' | 'viewer';
    defaultOrganizationId?: string | null;
    organization?: {
        _id: string;
        name: string;
        slug: string;
        plan: 'free' | 'pro' | 'enterprise';
        status: 'active' | 'suspended';
        /** Where the logo is, if there is one. */
        logo?: string | null;
        settings?: { careers?: Partial<CareersSettings> };
    } | null;
}

/** What the public careers page of a workspace shows and does. */
export interface CareersSettings {
    headline: string;
    about: string;
    colour: string;
    showSteps: boolean;
    confirmApplications: boolean;
}

/** How a company looks on the pages candidates open. */
export interface Brand {
    colour: string;
    logo: string | null;
}

export interface Organization {
    _id: string;
    name: string;
    slug: string;
    plan: 'free' | 'pro' | 'enterprise';
    status: 'active' | 'suspended';
    subscriptionStatus?: 'none' | 'trialing' | 'active' | 'past_due' | 'canceled';
    currentPeriodEnd?: string | null;
}

export interface Membership {
    _id: string;
    organizationId: string;
    userId?: string;
    role: 'owner' | 'admin' | 'recruiter' | 'interviewer' | 'viewer';
    status: 'active' | 'invited' | 'disabled';
    invitedEmail?: string | null;
    user?: { id: string; name: string; email: string } | null;
    createdAt: string;
    updatedAt: string;
}

export interface InvitePreview {
    workspaceName: string;
    role: Membership['role'];
    email: string;
    hasAccount: boolean;
}

/** What is connected on the server. */
export interface Integrations {
    email: boolean;
    ai: boolean;
    candidateSearch: 'sample' | 'live' | 'off';
    payments: boolean;
}

// ─── Enums──
export type JobType = 'full-time' | 'part-time' | 'contract' | 'internship';
export type JobStatus = 'active' | 'paused' | 'closed';

export type CandidateStatus =
    | 'sourced'
    | 'scored'
    | 'contacted'
    | 'responded'
    | 'scheduling'
    | 'rejected'
    | 'new'
    | 'interested'
    | 'hired'
    | 'not_interested';

export type TaskType = 'sourcing' | 'scoring' | 'outreach' | 'interview_analysis';
export type TaskStatus = 'queued' | 'processing' | 'completed' | 'failed';

export type MessageChannel = 'email' | 'linkedin';
export type MessageStatus = 'pending' | 'sent' | 'failed' | 'replied';
export type IntentType = 'interested' | 'not_interested' | 'maybe';

// ─── Job────
export interface Job {
    _id: string;
    title: string;
    description: string;
    requirements: string[];
    location: string;
    type: JobType;
    status: JobStatus;
    /** On the careers page, as long as the role is active. */
    isPublic?: boolean;
    sourcingQueries: string[];
    candidateCount?: number;
    stats?: {
        new?: number;
        scored?: number;
        contacted?: number;
        replied?: number;
        interested?: number;
        scheduling?: number;
        hired?: number;
        steps?: RoleSteps;
        topScore?: number | null;
        avgScore?: number | null;
    };
    createdAt: string;
    updatedAt: string;
}

export interface JobStats {
    sourced: number;
    scored: number;
    contacted: number;
    responded: number;
    interested: number;
    not_interested: number;
    neutral: number;
    hired: number;
    responseRate: number;
    interestRate: number;
    avgScore: number;
    topScore: number | null;
    avgResponseTimeHours: number;
}

// ─── Candidate Score ──
export interface CandidateScore {
    value: number;
    reasoning: string;
    strengths: string[];
    weaknesses: string[];
    cachedAt: string;
    source?: 'ai' | 'fallback';
}

// ─── Candidate
export interface Candidate {
    _id: string;
    jobId: string;
    name: string;
    email?: string | null;
    phone?: string;
    currentCompany?: string;
    currentTitle?: string;
    linkedinUrl?: string;
    headline: string;
    summary: string;
    skills: string[];
    experience: string;
    location: string;
    source: string;
    status: CandidateStatus;
    score?: CandidateScore;
    /** When they came into their current stage. */
    stageSince?: string;
    /** Only in lists. No time means the candidate has not chosen one. */
    nextInterview?: { _id: string; scheduledAt: string | null } | null;
    /** Set when they applied on the careers page. */
    appliedAt?: string | null;
    scoredAt?: string;
    contactedAt?: string;
    respondedAt?: string;
    hiredAt?: string;
    outreachMessages: string[];
    tags?: string[];
    notes?: string;
    starred?: boolean;
    resumeFileId?: string | null;
    resumeText?: string;
    portfolioUrl?: string;
    githubUrl?: string;
    sourceDetails?: Record<string, unknown>;
    consentStatus?: 'unknown' | 'granted' | 'withdrawn';
    privacyRegion?: string;
    ownerUserId?: string | null;
    assignedRecruiterIds?: string[];
    lastActivityAt?: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface FileAsset {
    _id: string;
    ownerType: 'candidate' | 'interview' | 'report' | 'general';
    ownerId?: string | null;
    kind: 'resume' | 'transcript' | 'audio' | 'report' | 'other';
    filename: string;
    mimeType: string;
    size: number;
    checksum: string;
    storageProvider?: 'local' | 's3' | 'cloudinary';
    scanStatus?: 'pending' | 'clean' | 'infected' | 'skipped';
    scanDetails?: string;
    extractedText?: string;
    uploadedBy?: string | null;
    createdAt: string;
    updatedAt: string;
}

export type InterviewType = 'screening' | 'technical' | 'behavioral' | 'system_design' | 'final';
export type InterviewStatus =
    | 'draft'
    | 'scheduled'
    | 'completed'
    | 'analyzing'
    | 'analysis_ready'
    | 'reviewed'
    | 'cancelled';

export interface TranscriptSegment {
    _id: string;
    interviewId: string;
    speaker: string;
    speakerRole: 'candidate' | 'interviewer' | 'unknown';
    text: string;
    createdAt: string;
    updatedAt: string;
}

export interface Interview {
    _id: string;
    jobId: string;
    candidateId: string;
    title: string;
    round: string;
    type: InterviewType;
    status: InterviewStatus;
    scheduledAt?: string | null;
    durationMinutes?: number | null;
    interviewerNames: string[];
    interviewerIds?: string[];
    location?: string;
    timezone?: string;
    /** Times the candidate can choose from. */
    proposedTimes?: string[];
    bookingSentAt?: string | null;
    /** What the candidate wrote when no time suited them. */
    bookingNote?: string;
    /** The time or place changed after the candidate was invited. */
    inviteOutdated?: boolean;
    candidateName?: string | null;
    candidateHasEmail?: boolean;
    jobTitle?: string | null;
    interviewers?: Array<{ id: string; name: string }>;
    transcriptFileId?: string | null;
    audioFileId?: string | null;
    notes: string;
    transcriptText?: string;
    analysisId?: string | null;
    calendarEventUrl?: string | null;
    inviteSentAt?: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface InterviewAnalysis {
    _id: string;
    interviewId: string;
    candidateId: string;
    jobId: string;
    status: 'processing' | 'completed' | 'failed';
    executiveSummary: string;
    technicalSignals: string[];
    behavioralSignals: string[];
    communicationSignals: string[];
    riskFlags: string[];
    evidence: Array<{ label: string; quote: string; speaker?: string }>;
    recommendation: 'strong_yes' | 'yes' | 'maybe' | 'no';
    confidence: number;
    aiModel: string;
    source: 'ai' | 'fallback';
    error?: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface ScorecardCompetency {
    id: string;
    name: string;
    description: string;
    weight: number;
}

export interface JobScorecard {
    _id: string;
    jobId: string;
    name: string;
    competencies: ScorecardCompetency[];
    passingScore: number;
    createdAt: string;
    updatedAt: string;
}

export interface ScorecardTemplate {
    _id: string;
    name: string;
    roleFamily: string;
    competencies: ScorecardCompetency[];
    passingScore: number;
    createdAt: string;
    updatedAt: string;
}

export interface EvaluationCompetencyScore {
    competencyId: string;
    name: string;
    score: number;
    weight: number;
    rationale: string;
    evidence: string[];
    humanOverrideScore?: number | null;
    humanOverrideReason?: string | null;
}

export interface Evaluation {
    _id: string;
    jobId: string;
    candidateId: string;
    scorecardId: string;
    overallScore: number;
    recommendation: 'strong_yes' | 'yes' | 'maybe' | 'no';
    competencyScores: EvaluationCompetencyScore[];
    summary: string;
    source: 'ai' | 'fallback';
    reviewStatus?: 'pending' | 'reviewed';
    reviewedBy?: string | null;
    reviewedAt?: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface CandidateComparison {
    scorecard: JobScorecard;
    candidates: Array<{
        candidate: Candidate;
        /** Null until someone evaluates the candidate. */
        evaluation: Evaluation | null;
    }>;
}

export interface CandidateReport {
    _id: string;
    jobId: string;
    candidateId: string;
    evaluationId?: string | null;
    title: string;
    status: 'generated' | 'archived';
    executiveSummary: string;
    scorecardSnapshot: EvaluationCompetencyScore[];
    interviewHighlights: string[];
    strengths: string[];
    risks: string[];
    recommendation: 'strong_yes' | 'yes' | 'maybe' | 'no';
    overallScore: number;
    reportMarkdown: string;
    generatedBy?: string | null;
    humanReviewStatus?: 'pending' | 'reviewed';
    reviewedBy?: string | null;
    createdAt: string;
    updatedAt: string;
}

export type CollaborationResourceType = 'candidate' | 'interview' | 'evaluation' | 'report';

export interface Comment {
    _id: string;
    resourceType: CollaborationResourceType;
    resourceId: string;
    body: string;
    visibility: 'team' | 'private';
    createdBy?: string | null;
    createdByName?: string;
    createdAt: string;
    updatedAt: string;
}

export interface Review {
    _id: string;
    resourceType: CollaborationResourceType;
    resourceId: string;
    status: 'open' | 'approved' | 'changes_requested' | 'rejected';
    decision?: 'strong_yes' | 'yes' | 'maybe' | 'no' | null;
    note: string;
    assignedTo?: string | null;
    createdBy?: string | null;
    reviewedBy?: string | null;
    reviewedAt?: string | null;
    dueAt?: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface AuditLog {
    _id: string;
    actorUserId?: string | null;
    action: string;
    resourceType: string;
    resourceId?: string | null;
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
    createdAt: string;
}

// ─── Task───
export interface Task {
    _id: string;
    type: TaskType;
    jobId?: string;
    candidateId?: string;
    status: TaskStatus;
    progress: number;
    result?: Record<string, unknown>;
    error?: string;
    attempts: number;
    createdAt: string;
    completedAt?: string;
}

// ─── Message
export interface Message {
    _id: string;
    candidateId: string;
    jobId: string;
    content: string;
    role: 'ai' | 'candidate' | 'system';
    channel: MessageChannel;
    status: MessageStatus;
    source?: 'ai' | 'fallback';
    intent?: IntentType;
    intentConfidence?: number;
    sentAt?: string;
    repliedAt?: string;
    createdAt: string;
}

export interface TimelineEvent {
    id: string;
    kind:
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
    at: string;
    text?: string;
    by?: string;
    stage?: CandidateStatus;
    score?: number;
    byAi?: boolean;
    when?: string | null;
}

export interface CandidateTimeline {
    /** Newest first. */
    events: TimelineEvent[];
    stages: Partial<Record<CandidateStatus, string>>;
    /** The stage a closed person was in before. */
    closedFrom: CandidateStatus | null;
}

// ─── Notification ────
export interface AppNotification {
    _id: string;
    type: string;
    message: string;
    link?: string;
    read: boolean;
    createdAt: string;
}

// ─── API Response Shapes ───────────
export interface ApiSuccess<T> {
    success: true;
    data: T;
}

export interface PaginatedResponse<T> {
    data: T[];
    pagination: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
    };
}

export interface HiringAnalytics {
    totals: { jobs: number; candidates: number; interviews: number };
    responseRate: number;
    interviewCompletionRate: number;
    averageScore: number;
    timeToShortlistHours: number | null;
    scoreDistribution: { range: string; count: number }[];
    funnel: Record<string, number>;
    sourceQuality: {
        source: string;
        candidates: number;
        hired: number;
        averageScore: number;
        hireRate: number;
    }[];
    decisionCounts: Record<string, number>;
}

/** People waiting in one stage now, and how long others spent there. */
export interface StageReportRow {
    status: CandidateStatus;
    people: number;
    averageDays: number | null;
    longest: { candidateId: string; name: string; days: number } | null;
    movedOn: number;
    averageDaysToMove: number | null;
}

export interface Offer {
    _id: string;
    candidateId: string;
    jobId: string;
    title: string;
    salary: string;
    startDate?: string | null;
    expiresAt?: string | null;
    letter: string;
    status: 'draft' | 'open' | 'accepted' | 'declined' | 'withdrawn';
    /** Open, but the last day to answer has passed. */
    expired: boolean;
    emailed: boolean;
    sentAt?: string | null;
    respondedAt?: string | null;
    respondedName: string;
    note: string;
    /** The candidate's private link. A draft has none. */
    url: string | null;
    createdAt: string;
}

// ─── Pages for candidates ───────────
export interface OpenRoleSummary {
    _id: string;
    title: string;
    location: string;
    type: JobType;
    publishedAt: string;
}

export interface CareersInfo {
    name: string;
    headline: string;
    about: string;
    showSteps: boolean;
    brand: Brand;
    roles: OpenRoleSummary[];
}

export interface OpenRole extends OpenRoleSummary {
    company: string;
    brand: Brand;
    about: string;
    description: string;
    requirements: string[];
}

export interface Booking {
    state: 'open' | 'planned' | 'closed';
    company: string;
    brand: Brand | null;
    role: string;
    candidateName: string;
    durationMinutes: number;
    location: string;
    scheduledAt: string | null;
    times: string[];
    noteSent: boolean;
}

export interface OfferView {
    state: 'open' | 'accepted' | 'declined' | 'withdrawn' | 'expired';
    company: string;
    brand: Brand | null;
    title: string;
    salary?: string;
    startDate?: string | null;
    expiresAt?: string | null;
    letter?: string;
    respondedAt?: string | null;
    respondedName?: string;
}

export interface HiringDecision {
    _id: string;
    jobId: string;
    candidateId: string;
    decision: 'shortlist' | 'hold' | 'reject' | 'offer' | 'hired';
    reason: string;
    decidedBy: string;
    approvedBy?: string | null;
    createdAt: string;
}

export interface CommunicationTemplate {
    _id: string;
    name: string;
    kind: 'outreach' | 'rejection' | 'interview_invite';
    subject: string;
    body: string;
    createdAt: string;
    updatedAt: string;
}

export interface EmailDelivery {
    _id: string;
    candidateId: string;
    jobId: string;
    interviewId?: string | null;
    to: string;
    subject: string;
    body: string;
    status: 'preview' | 'sent' | 'delivered' | 'failed' | 'replied';
    provider: 'smtp' | 'brevo' | 'preview';
    /** A person's id, or `automatic`. */
    sentBy: string;
    sentAt?: string | null;
    deliveredAt?: string | null;
    repliedAt?: string | null;
    createdAt: string;
}

/** Another interview at the same time for the same candidate or interviewer. */
export interface Clash {
    _id: string;
    title: string;
    candidateName: string | null;
    scheduledAt: string;
    interviewers: string[];
}

type TodayPerson = Pick<
    Candidate,
    '_id' | 'name' | 'jobId' | 'status' | 'currentTitle' | 'lastActivityAt' | 'createdAt'
> & { jobTitle: string | null; score?: { value: number } };

export interface TodayGroup<T = TodayPerson> {
    items: T[];
    total: number;
}

/** How far the people still in the running are. Each is in one of these. */
export type RoleSteps = Record<'new' | 'talking' | 'interview' | 'hired', number>;

export interface TodayRole {
    _id: string;
    title: string;
    people: number;
    steps: RoleSteps;
    waitingLong: number;
}

export interface TodayData {
    interviews: Interview[];
    toReview: Array<Interview & { candidateScore?: number | null }>;
    toReviewTotal: number;
    reviews: Review[];
    /** Interviewers do not get the rest. */
    toSend?: TodayGroup;
    /** People waiting for an answer, longest first. */
    replied?: TodayGroup<TodayPerson & { reply: string | null; repliedAt: string }>;
    toContact?: TodayGroup;
    waiting?: TodayGroup;
    newApplications?: number;
    waitingLong?: number;
    roles?: { items: TodayRole[]; total: number };
    setup?: { roles: number; candidates: number };
}

export interface ImportResult {
    rows: Array<{
        line: number;
        name: string;
        email: string;
        status: 'ready' | 'duplicate' | 'invalid';
        problem?: string;
    }>;
    ready: number;
    added: number;
    ignoredColumns: string[];
}
