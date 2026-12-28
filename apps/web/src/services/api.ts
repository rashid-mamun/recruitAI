import axios from 'axios';
import { saveBlob, toUpload } from '@/utils/files';
import type {
    ApiSuccess,
    AuditLog,
    Booking,
    Candidate,
    CandidateComparison,
    CandidateReport,
    CandidateTimeline,
    CareersInfo,
    CareersSettings,
    Clash,
    CollaborationResourceType,
    Comment,
    CommunicationTemplate,
    EmailDelivery,
    Evaluation,
    FileAsset,
    HiringAnalytics,
    HiringDecision,
    ImportResult,
    Integrations,
    Interview,
    InterviewAnalysis,
    InvitePreview,
    Job,
    JobScorecard,
    JobStats,
    Membership,
    Message,
    Offer,
    OfferView,
    OpenRole,
    Organization,
    PaginatedResponse,
    Review,
    ScorecardCompetency,
    ScorecardTemplate,
    StageReportRow,
    TodayData,
    TranscriptSegment,
} from '@/types';

const TOKEN_KEY = 'recruit-ai-token';
const LEGACY_TOKEN_KEY = 'token';
const REFRESH_TOKEN_KEY = 'recruit-ai-refresh-token';

function getToken(): string | null {
    return localStorage.getItem(TOKEN_KEY) || localStorage.getItem(LEGACY_TOKEN_KEY);
}

/** Sign-in address that brings the person back to where they were. */
export function loginPath(): string {
    const here = window.location.pathname + window.location.search;
    return here === '/' || here.startsWith('/login')
        ? '/login'
        : `/login?next=${encodeURIComponent(here)}`;
}

export function handleUnauthorized() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(LEGACY_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    if (window.location.pathname !== '/login') window.location.href = loginPath();
}

export class ApiError extends Error {
    constructor(
        message: string,
        readonly status?: number,
        readonly code?: string,
    ) {
        super(message);
    }
}

function toApiError(error: any): ApiError {
    if (error instanceof ApiError) return error;
    const { status, data } = error.response ?? {};
    return new ApiError(errorMessage(error), status, data?.code);
}

function errorMessage(error: any): string {
    if (!error.response) {
        return 'The server did not answer. Check your connection and try again.';
    }
    const { status, data } = error.response;
    const isSignIn = /\/api\/auth\/(login|google)/.test(String(error.config?.url));
    if (status === 401 && !isSignIn) return 'Your session has expired. Please sign in again.';
    if (status === 429) return 'Too many tries. Wait a few minutes and try again.';
    // Our own errors carry a code and a sentence written for people.
    if (data?.code && data.code !== 'INTERNAL_ERROR' && data.error) return data.error;
    if (status === 401) return 'The email or password is wrong.';
    if (status === 404) return 'This was not found. It may have been deleted.';
    return 'Something went wrong on our side. Please try again.';
}

export const api = axios.create({
    baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000',
    // A free server sleeps when nobody uses it and takes about a minute to start again.
    timeout: 90_000,
    headers: { 'Content-Type': 'application/json' },
});

export function buildApiUrl(path: string): string {
    const baseURL = api.defaults.baseURL || window.location.origin;
    return new URL(path, baseURL).toString();
}

// ─── Request interceptor ──────────
api.interceptors.request.use(
    (config) => {
        config.headers['X-Correlation-ID'] = crypto.randomUUID();
        const token = getToken();
        if (token) config.headers['Authorization'] = `Bearer ${token}`;
        return config;
    },
    (error) => Promise.reject(error),
);

// ─── Response interceptor ─────────
let refreshPromise: Promise<string | null> | null = null;

/**
 * Get a new access token after `failedToken` was refused. A refresh token works
 * once, so tabs take turns: the first one refreshes and the rest use its result.
 */
export function refreshAccessToken(failedToken: string | null): Promise<string | null> {
    refreshPromise ??= withRefreshLock(async () => {
        const current = getToken();
        if (current && current !== failedToken) return current;

        const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY);
        if (!refreshToken) return null;
        try {
            const res = await axios.post(
                '/api/auth/refresh',
                { refreshToken },
                { baseURL: api.defaults.baseURL, timeout: 90_000 },
            );
            const { token, refreshToken: nextRefreshToken } = res.data?.data ?? res.data ?? {};
            if (!token || !nextRefreshToken) return null;
            localStorage.setItem(TOKEN_KEY, token);
            localStorage.setItem(REFRESH_TOKEN_KEY, nextRefreshToken);
            return token as string;
        } catch (error) {
            // Only a refusal ends the session. A dropped connection must not sign people out.
            if (axios.isAxiosError(error) && error.response?.status === 401) return null;
            throw error;
        }
    }).finally(() => {
        refreshPromise = null;
    });
    return refreshPromise;
}

function withRefreshLock<T>(work: () => Promise<T>): Promise<T> {
    // Web Locks needs HTTPS or localhost, and is missing in older browsers.
    return navigator.locks
        ? (navigator.locks.request('recruit-ai-refresh', work) as Promise<T>)
        : work();
}

api.interceptors.response.use(
    (response) => response,
    async (error) => {
        const originalRequest = error.config;
        const isRefreshRequest = originalRequest?.url?.includes('/api/auth/refresh');
        const isPublicAuthRequest = /\/api\/auth\/(login|register|google|password-reset)/.test(
            String(originalRequest?.url ?? ''),
        );

        if (
            error.response?.status === 401 &&
            !originalRequest?._retry &&
            !isRefreshRequest &&
            !isPublicAuthRequest
        ) {
            originalRequest._retry = true;
            const failedToken =
                String(originalRequest.headers?.Authorization ?? '').replace('Bearer ', '') || null;
            let nextToken: string | null;
            try {
                nextToken = await refreshAccessToken(failedToken);
            } catch (refreshError) {
                return Promise.reject(toApiError(refreshError));
            }
            if (nextToken) {
                originalRequest.headers = originalRequest.headers ?? {};
                originalRequest.headers.Authorization = `Bearer ${nextToken}`;
                return api(originalRequest);
            }
            handleUnauthorized();
        }
        return Promise.reject(toApiError(error));
    },
);

/** Start a sleeping server while the person is still reading or typing. */
export const wakeServer = () => void api.get('/health/live').catch(() => undefined);

type Params = Record<string, unknown>;
const get = <T>(url: string, params?: Params) =>
    api.get<ApiSuccess<T>>(url, { params }).then((r) => r.data.data);
const post = <T>(url: string, body?: unknown, timeout?: number) =>
    api.post<ApiSuccess<T>>(url, body, { timeout }).then((r) => r.data.data);
const patch = <T>(url: string, body: unknown) =>
    api.patch<ApiSuccess<T>>(url, body).then((r) => r.data.data);
const put = <T>(url: string, body: unknown) =>
    api.put<ApiSuccess<T>>(url, body).then((r) => r.data.data);
const remove = (url: string) => api.delete(url).then(() => undefined);
const getPage = <T>(url: string, params?: Params) =>
    api.get<PaginatedResponse<T>>(url, { params }).then(({ data: { data, pagination } }) => ({
        data,
        pagination,
    }));
const save = (url: string, filename: string, params?: Params) =>
    api
        .get<Blob>(url, { params, responseType: 'blob', timeout: 120_000 })
        .then((r) => saveBlob(r.data, filename));

/** Uploads on a slow connection take longer than an ordinary request. */
const UPLOAD_TIMEOUT = 180_000;

export interface StartedTask {
    taskId: string;
    status: string;
}

// ─── Today and setup ─────
/** The number next to Today in the menu. */
export const countToday = () => get<{ count: number }>('/api/today/count');
export const getToday = () => get<TodayData>('/api/today');
export const getIntegrations = () => get<Integrations>('/api/integrations');
export const sendTestEmail = () => post<{ sentTo: string }>('/api/integrations/email/test');

// ─── Roles ─────
/** Every role in the workspace. The API returns at most 100 at a time. */
export const getJobs = async (archived = false): Promise<Job[]> => {
    const jobs = new Map<string, Job>();
    let page = 1;
    let totalPages = 1;
    do {
        const result = await getPage<Job>('/api/jobs', { page, limit: 100, archived });
        result.data.forEach((job) => jobs.set(job._id, job));
        totalPages = result.pagination.totalPages;
        page += 1;
    } while (page <= totalPages);
    return [...jobs.values()];
};
export type JobInput = Pick<
    Job,
    'title' | 'description' | 'requirements' | 'location' | 'type' | 'status'
>;
export const getJob = (id: string) => get<Job>(`/api/jobs/${id}`);
export const createJob = (dto: JobInput) => post<Job>('/api/jobs', dto);
export const updateJob = (id: string, dto: Partial<JobInput>) => patch<Job>(`/api/jobs/${id}`, dto);
export const archiveJob = (id: string) => remove(`/api/jobs/${id}`);
export const restoreJob = (id: string) => post<Job>(`/api/jobs/${id}/restore`);
export const duplicateJob = (id: string) => post<Job>(`/api/jobs/${id}/duplicate`);
export const publishJob = (id: string, isPublic: boolean) =>
    put<Job>(`/api/jobs/${id}/publication`, { isPublic });
export const getJobStats = (id: string) => get<JobStats>(`/api/jobs/${id}/stats`);
export const startSourcing = (jobId: string, dto: { query?: string; limit: number }) =>
    post<StartedTask>(`/api/jobs/${jobId}/sourcing-tasks`, dto);

// ─── Candidates ─────
export interface CandidateFilters {
    jobId?: string;
    status?: string;
    minScore?: number;
    /** Applied themselves in the last so many days. */
    appliedDays?: number;
    /** In one stage for at least so many days. */
    waitingDays?: number;
    search?: string;
    sort?: string;
    page?: number;
    limit?: number;
}
export const getCandidates = (filters: CandidateFilters = {}) =>
    getPage<Candidate>('/api/candidates', { ...filters });
export const downloadCandidates = (filters: CandidateFilters) =>
    save('/api/candidates.csv', 'candidates.csv', { ...filters });

/** Everyone in one role, for the board. */
export const getJobCandidates = async (jobId: string): Promise<Candidate[]> => {
    const first = await getPage<Candidate>(`/api/jobs/${jobId}/candidates`, { limit: 100 });
    const rest = await Promise.all(
        Array.from({ length: Math.max(0, first.pagination.totalPages - 1) }, (_, index) =>
            getPage<Candidate>(`/api/jobs/${jobId}/candidates`, { limit: 100, page: index + 2 }),
        ),
    );
    const people = [first, ...rest].flatMap((page) => page.data);
    return [...new Map(people.map((person) => [person._id, person])).values()];
};
export const getCandidate = (id: string) => get<Candidate>(`/api/candidates/${id}`);

export interface CandidateInput {
    name: string;
    email: string;
    phone: string;
    currentTitle: string;
    currentCompany: string;
    location: string;
    linkedinUrl: string;
    githubUrl: string;
    portfolioUrl: string;
    skills: string[];
    experience: string;
    summary: string;
}
export type FileUpload = Awaited<ReturnType<typeof toUpload>>;
export const createCandidate = (
    dto: CandidateInput & { jobId: string; source?: string; resume?: FileUpload; score: boolean },
) => post<Candidate>('/api/candidates', dto, UPLOAD_TIMEOUT);
export const readResume = (file: FileUpload) =>
    post<{ draft: Partial<CandidateInput>; readable: boolean }>(
        '/api/candidates/read-resume',
        file,
        UPLOAD_TIMEOUT,
    );
export const importCandidates = (
    jobId: string,
    dto: { csv: string; preview: boolean; score?: boolean },
) => post<ImportResult>(`/api/jobs/${jobId}/candidates/import`, dto, UPLOAD_TIMEOUT);
export const updateCandidate = (id: string, dto: Record<string, unknown>) =>
    patch<Candidate>(`/api/candidates/${id}`, dto);
export const deleteCandidate = (id: string) => remove(`/api/candidates/${id}`);
export const getTimeline = (id: string) => get<CandidateTimeline>(`/api/candidates/${id}/timeline`);
export const getDuplicates = (id: string) => get<Candidate[]>(`/api/candidates/${id}/duplicates`);
export const mergeCandidate = (id: string, duplicateCandidateId: string) =>
    post<Candidate>(`/api/candidates/${id}/merge`, { duplicateCandidateId });
export const downloadCandidateData = (id: string) =>
    save(`/api/candidates/${id}/export`, 'candidate-data.json');
export const scoreCandidate = (id: string) => post<StartedTask>(`/api/candidates/${id}/scores`);

// ─── Conversation ─────
export const draftOutreach = (id: string, jobId: string) =>
    post<StartedTask>(`/api/candidates/${id}/outreach`, { jobId });
export const getCandidateMessages = (id: string) =>
    get<Message[]>(`/api/candidates/${id}/messages`);
export const markMessageSent = (candidateId: string, messageId: string) =>
    post<Message>(`/api/candidates/${candidateId}/messages/${messageId}/sent`);
export const logReply = (id: string, message: string) =>
    post<{ intent: 'interested' | 'not_interested' | 'maybe' }>(`/api/candidates/${id}/responses`, {
        message,
    });
export const sendCandidateEmail = (candidateId: string, dto: { subject: string; body: string }) =>
    post<EmailDelivery>(`/api/candidates/${candidateId}/emails`, dto);
export const getEmailDeliveries = (candidateId: string) =>
    get<EmailDelivery[]>(`/api/candidates/${candidateId}/email-deliveries`);

// ─── Files ─────
export const uploadResume = async (candidateId: string, file: File) =>
    post<FileAsset>(
        '/api/files',
        {
            ownerType: 'candidate',
            ownerId: candidateId,
            kind: 'resume',
            ...(await toUpload(file)),
        },
        UPLOAD_TIMEOUT,
    );
export const readFile = (file: FileAsset) =>
    api
        .get<Blob>(`/api/files/${file._id}/download`, { responseType: 'blob', timeout: 120_000 })
        .then((r) => r.data);
export const getFiles = (ownerType: FileAsset['ownerType'], ownerId: string) =>
    get<FileAsset[]>('/api/files', { ownerType, ownerId });
export const downloadFile = (file: FileAsset) =>
    save(`/api/files/${file._id}/download`, file.filename);

// ─── Interviews ─────
export interface InterviewFilters {
    jobId?: string;
    candidateId?: string;
    status?: string;
    when?: 'upcoming' | 'past' | 'unscheduled';
    page?: number;
    limit?: number;
}
export type InterviewInput = Pick<
    Interview,
    'title' | 'round' | 'type' | 'durationMinutes' | 'notes'
> & {
    scheduledAt: string | null;
    proposedTimes: string[];
    interviewerIds: string[];
    location: string;
    timezone: string;
};

export const getInterviews = (filters: InterviewFilters = {}) =>
    getPage<Interview>('/api/interviews', { ...filters });
export const getInterview = (id: string) =>
    get<{
        interview: Interview;
        transcriptSegments: TranscriptSegment[];
        analysis: InterviewAnalysis | null;
    }>(`/api/interviews/${id}`);
/** Clashes come next to the interview, not inside it. */
const withClashes = (r: { data: ApiSuccess<Interview> & { clashes: Clash[] } }) => ({
    ...r.data.data,
    clashes: r.data.clashes,
});
export const createInterview = (dto: InterviewInput & { jobId: string; candidateId: string }) =>
    api.post('/api/interviews', dto).then(withClashes);
export const updateInterview = (
    id: string,
    dto: Partial<InterviewInput> & { status?: Interview['status'] },
) => api.patch(`/api/interviews/${id}`, dto).then(withClashes);
export const deleteInterview = (id: string) => remove(`/api/interviews/${id}`);
export const inviteToInterview = (id: string) =>
    post<{ delivery: EmailDelivery; calendarEventUrl: string; sent: boolean }>(
        `/api/interviews/${id}/invite`,
    );
/** The link where the candidate chooses a time, and an email with it when `send` is set. */
export const shareBookingLink = (id: string, send: boolean) =>
    post<{ url: string; sent: boolean }>(`/api/interviews/${id}/booking-link`, { send });
export const cancelInterview = (id: string) =>
    post<{ notified: boolean }>(`/api/interviews/${id}/cancel`);
export const saveTranscript = (id: string, transcriptText: string) =>
    post<unknown>(`/api/interviews/${id}/transcript`, { transcriptText });
export const uploadInterviewAudio = async (id: string, file: File) =>
    post<FileAsset>(`/api/interviews/${id}/audio`, await toUpload(file), UPLOAD_TIMEOUT);
export const analyzeInterview = (id: string) => post<StartedTask>(`/api/interviews/${id}/analyze`);

// ─── Offers ─────
export type OfferInput = Pick<Offer, 'title' | 'salary' | 'letter'> & {
    startDate: string | null;
    expiresAt: string | null;
};
export const getOffers = (candidateId: string) =>
    get<Offer[]>(`/api/candidates/${candidateId}/offers`);
export const createOffer = (candidateId: string, dto: OfferInput) =>
    post<Offer>(`/api/candidates/${candidateId}/offers`, dto);
export const updateOffer = (id: string, dto: OfferInput) => patch<Offer>(`/api/offers/${id}`, dto);
export const deleteOffer = (id: string) => remove(`/api/offers/${id}`);
export const sendOffer = (id: string, email: boolean) =>
    post<Offer>(`/api/offers/${id}/send`, { email });
export const withdrawOffer = (id: string) => post<Offer>(`/api/offers/${id}/withdraw`);

// ─── Scorecards and evaluations ─────
export interface ScorecardInput {
    name: string;
    passingScore: number;
    competencies: ScorecardCompetency[];
}
export const getScorecard = (jobId: string) => get<JobScorecard>(`/api/jobs/${jobId}/scorecard`);
export const saveScorecard = (jobId: string, dto: ScorecardInput) =>
    put<JobScorecard>(`/api/jobs/${jobId}/scorecard`, dto);
export const applyScorecardTemplate = (jobId: string, templateId: string) =>
    post<JobScorecard>(`/api/jobs/${jobId}/scorecard/apply-template`, { templateId });
export const getScorecardTemplates = () => get<ScorecardTemplate[]>('/api/scorecard-templates');
export const saveScorecardTemplate = (dto: ScorecardInput & { roleFamily: string }, id?: string) =>
    id
        ? put<ScorecardTemplate>(`/api/scorecard-templates/${id}`, dto)
        : post<ScorecardTemplate>('/api/scorecard-templates', dto);
export const deleteScorecardTemplate = (id: string) => remove(`/api/scorecard-templates/${id}`);

export const getEvaluations = (jobId: string) =>
    get<Evaluation[]>(`/api/jobs/${jobId}/evaluations`);
export const evaluateCandidate = (jobId: string, candidateId: string) =>
    post<Evaluation>(`/api/jobs/${jobId}/evaluations`, { candidateId });
export const overrideScore = (
    evaluationId: string,
    dto: { competencyId: string; score: number; reason: string },
) => patch<Evaluation>(`/api/evaluations/${evaluationId}/override`, dto);
export const reviewEvaluation = (evaluationId: string) =>
    patch<Evaluation>(`/api/evaluations/${evaluationId}/review`, { reviewStatus: 'reviewed' });
export const compareCandidates = (jobId: string, candidateIds: string[]) =>
    get<CandidateComparison>(`/api/jobs/${jobId}/compare`, {
        candidateIds: candidateIds.join(','),
    });

export const getDecisions = (jobId: string) =>
    get<HiringDecision[]>(`/api/jobs/${jobId}/decisions`);
export const saveDecision = (
    jobId: string,
    dto: Pick<HiringDecision, 'candidateId' | 'decision' | 'reason'>,
) => post<HiringDecision>(`/api/jobs/${jobId}/decisions`, dto);

// ─── Reports ─────
export const createReport = (candidateId: string) =>
    post<CandidateReport>(`/api/candidates/${candidateId}/reports`);
export const getReports = (candidateId: string) =>
    get<CandidateReport[]>(`/api/candidates/${candidateId}/reports`);
export const downloadReport = (report: CandidateReport) =>
    save(`/api/reports/${report._id}/pdf`, `${report.title}.pdf`);

export interface AnalyticsFilters {
    jobId?: string;
    from?: string;
    to?: string;
}
export const getAnalytics = (filters: AnalyticsFilters) =>
    get<HiringAnalytics>('/api/analytics', { ...filters });
export const getStageReport = (jobId?: string) =>
    get<StageReportRow[]>('/api/analytics/stages', { jobId });
export const downloadAnalytics = (filters: AnalyticsFilters) =>
    save('/api/analytics.csv', 'hiring-report.csv', { ...filters });

// ─── Email templates ─────
export type TemplateInput = Pick<CommunicationTemplate, 'name' | 'kind' | 'subject' | 'body'>;
export const getEmailTemplates = () => get<CommunicationTemplate[]>('/api/communication-templates');
export const saveEmailTemplate = (dto: TemplateInput, id?: string) =>
    id
        ? put<CommunicationTemplate>(`/api/communication-templates/${id}`, dto)
        : post<CommunicationTemplate>('/api/communication-templates', dto);
export const deleteEmailTemplate = (id: string) => remove(`/api/communication-templates/${id}`);

// ─── Team notes and reviews ─────
const collaboration = (type: CollaborationResourceType, id: string, kind: string) =>
    `/api/collaboration/${type}/${id}/${kind}`;
export const getComments = (type: CollaborationResourceType, id: string) =>
    get<Comment[]>(collaboration(type, id, 'comments'));
export const createComment = (
    type: CollaborationResourceType,
    id: string,
    dto: Pick<Comment, 'body' | 'visibility'>,
) => post<Comment>(collaboration(type, id, 'comments'), dto);
export const getReviews = (type: CollaborationResourceType, id: string) =>
    get<Review[]>(collaboration(type, id, 'reviews'));
export const createReview = (
    type: CollaborationResourceType,
    id: string,
    dto: { note: string; assignedTo: string | null; dueAt: string | null },
) => post<Review>(collaboration(type, id, 'reviews'), dto);
export const updateReview = (
    reviewId: string,
    dto: Partial<Pick<Review, 'status' | 'decision' | 'note'>>,
) => patch<Review>(`/api/collaboration/reviews/${reviewId}`, dto);

// ─── Workspace ─────
export const getMyWorkspaces = () =>
    get<{ memberships: Array<Membership & { organization: Organization | null }> }>(
        '/api/organizations',
    ).then((result) => result.memberships);
export const updateWorkspace = (dto: {
    name?: string;
    slug?: string;
    careers?: Partial<CareersSettings>;
}) => patch<Organization>('/api/organizations/current', dto);
export const saveLogo = (contentBase64: string) =>
    put<Organization>('/api/organizations/current/logo', { contentBase64 });
export const removeLogo = () => remove('/api/organizations/current/logo');
export const getMembers = () => get<Membership[]>('/api/organizations/current/members');
export const inviteMember = (dto: { email: string; role: Membership['role'] }) =>
    post<Membership & { inviteUrl: string; emailSent: boolean }>(
        '/api/organizations/current/invites',
        dto,
    );
export const updateMember = (
    membershipId: string,
    dto: { role?: Membership['role']; status?: 'active' | 'disabled' },
) => patch<Membership>(`/api/organizations/current/members/${membershipId}`, dto);
export const previewInvite = (token: string) =>
    post<InvitePreview>('/api/public/invites/preview', { token });
export const acceptInvite = (token: string) =>
    post<Membership>('/api/organizations/invites/accept', { token });
export const getBilling = () =>
    get<
        Pick<Organization, 'plan' | 'subscriptionStatus' | 'currentPeriodEnd'> & {
            /** Only when plans have limits here. */
            usage: Array<{
                key: 'roles' | 'candidates' | 'members';
                used: number;
                limit: number | null;
            }> | null;
        }
    >('/api/billing/status');
export const startCheckout = (plan: 'pro' | 'enterprise') =>
    post<{ checkoutUrl: string; mode: 'manual' | 'stripe' }>('/api/billing/checkout', { plan });
export const getAuditLogs = (params: { resourceType?: string; limit?: number }) =>
    get<AuditLog[]>('/api/audit-logs', params);

// ─── Search ─────
export interface SearchResults {
    candidates: Pick<Candidate, '_id' | 'name' | 'headline' | 'email' | 'jobId'>[];
    jobs: Pick<Job, '_id' | 'title' | 'status' | 'location'>[];
    interviews: Pick<Interview, '_id' | 'title' | 'candidateId' | 'jobId' | 'status'>[];
    transcriptSegments: { _id: string; interviewId: string; speaker: string; text: string }[];
    reports: Pick<CandidateReport, '_id' | 'title' | 'candidateId'>[];
}
export const search = (q: string) => get<SearchResults>('/api/search', { q });

// ─── Public website ─────
export const sendPublicRequest = (
    kind: 'demo-requests' | 'contact',
    dto: { name: string; email: string; company: string; message: string },
) => post<unknown>(`/api/public/${kind}`, { ...dto, sourcePage: '/contact' });

export const getCareersPage = (slug: string) => get<CareersInfo>(`/api/public/careers/${slug}`);
export const getOpenRole = (slug: string, jobId: string) =>
    get<OpenRole>(`/api/public/careers/${slug}/jobs/${jobId}`);
export const applyForRole = (
    slug: string,
    jobId: string,
    dto: {
        name: string;
        email: string;
        phone: string;
        linkedinUrl: string;
        portfolioUrl: string;
        message: string;
        website: string;
        consent: boolean;
        resume: FileUpload;
    },
) => post<unknown>(`/api/public/careers/${slug}/jobs/${jobId}/apply`, dto, UPLOAD_TIMEOUT);

// ─── Links candidates get. The key goes in the body, so it stays out of server logs ─────
export const getBooking = (key: string) => post<Booking>('/api/public/bookings/view', { key });
export const chooseInterviewTime = (key: string, time: string) =>
    post<{ invited: boolean }>('/api/public/bookings/choose', { key, time });
export const askForOtherTimes = (key: string, note: string) =>
    post<unknown>('/api/public/bookings/other-times', { key, note });
export const getOffer = (key: string) => post<OfferView>('/api/public/offers/view', { key });
export const acceptOffer = (key: string, name: string) =>
    post<OfferView>('/api/public/offers/accept', { key, name });
export const declineOffer = (key: string, note: string) =>
    post<OfferView>('/api/public/offers/decline', { key, note });
