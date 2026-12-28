import type { Request, Response, NextFunction } from 'express';
import { AppError } from './errorHandler';
import { Interview } from '@/modules/interviews/interview.model';
import { Evaluation } from '@/modules/evaluations/evaluation.model';
import { Review } from '@/modules/collaboration/review.model';
import { FileAsset } from '@/modules/files/file-asset.model';
import { getAuthUser } from '@/utils/tenant';

type Auth = ReturnType<typeof getAuthUser>;
type Check = (auth: Auth, match: RegExpMatchArray, req: Request) => Promise<unknown>;
interface Rule {
    methods: string[];
    path: RegExp;
    check?: Check;
}

const READ = ['GET', 'HEAD'];
const ID = '([a-f\\d]{24})';
const route = (path: string) => new RegExp(`^/api${path}$`);

const seesCandidate = (auth: Auth, candidateId: string) =>
    Interview.exists({
        organizationId: auth.organizationId,
        interviewerIds: auth.userId,
        candidateId,
    });
const seesInterview = (auth: Auth, interviewId: string) =>
    Interview.exists({
        _id: interviewId,
        organizationId: auth.organizationId,
        interviewerIds: auth.userId,
    });
const seesOwner = (auth: Auth, ownerType: unknown, ownerId: unknown) => {
    const id = String(ownerId);
    if (!/^[a-f\d]{24}$/i.test(id)) return Promise.resolve(null);
    if (ownerType === 'candidate') return seesCandidate(auth, id);
    if (ownerType === 'interview') return seesInterview(auth, id);
    return Promise.resolve(null);
};

/** Everyone in a workspace may use these. */
const SHARED: Rule[] = [
    {
        methods: READ,
        path: route('/(organizations.*|billing/status|integrations|today(?:/count)?)'),
    },
    { methods: [...READ, 'POST', 'PATCH', 'DELETE'], path: route('/notifications.*') },
    { methods: ['POST'], path: route('/organizations/invites/accept') },
];

const VIEWER_BLOCKED = [route('/candidates/[^/]+/(?:export|offers)'), route('/candidates\\.csv')];

/**
 * Interviewers see their own interviews and the people in them, nothing else.
 * Anything not listed here is refused, so a new endpoint starts closed.
 */
const INTERVIEWER: Rule[] = [
    { methods: READ, path: route('/interviews') },
    {
        methods: [...READ, 'PATCH'],
        path: route(`/interviews/${ID}`),
        check: (auth, match) => seesInterview(auth, match[1]),
    },
    {
        methods: ['POST'],
        path: route(`/interviews/${ID}/(?:transcript|audio|analyze)`),
        check: (auth, match) => seesInterview(auth, match[1]),
    },
    { methods: READ, path: route(`/jobs(?:/${ID}(?:/scorecard)?)?`) },
    { methods: READ, path: route(`/tasks/${ID}(?:/stream)?`) },
    {
        methods: READ,
        path: route(`/candidates/${ID}(?:/timeline)?`),
        check: (auth, match) => seesCandidate(auth, match[1]),
    },
    {
        methods: [...READ, 'POST'],
        path: route(`/collaboration/(candidate|interview)/${ID}/(?:comments|reviews)`),
        check: (auth, match) => seesOwner(auth, match[1], match[2]),
    },
    {
        methods: ['PATCH'],
        path: route(`/collaboration/reviews/${ID}`),
        check: (auth, match) =>
            Review.exists({
                _id: match[1],
                organizationId: auth.organizationId,
                $or: [{ assignedTo: auth.userId }, { createdBy: auth.userId }],
            }),
    },
    {
        methods: ['PATCH'],
        path: route(`/evaluations/${ID}/(?:override|review)`),
        check: async (auth, match) => {
            const evaluation = await Evaluation.findOne({
                _id: match[1],
                organizationId: auth.organizationId,
            })
                .select('candidateId')
                .lean();
            return evaluation && seesCandidate(auth, evaluation.candidateId.toString());
        },
    },
    {
        methods: READ,
        path: route('/files'),
        check: (auth, _match, req) => seesOwner(auth, req.query.ownerType, req.query.ownerId),
    },
    {
        methods: READ,
        path: route(`/files/${ID}/download`),
        check: async (auth, match) => {
            const file = await FileAsset.findOne({
                _id: match[1],
                organizationId: auth.organizationId,
            })
                .select('ownerType ownerId')
                .lean();
            return file && seesOwner(auth, file.ownerType, file.ownerId);
        },
    },
];

async function allows(rules: Rule[], auth: Auth, req: Request, path: string): Promise<boolean> {
    for (const rule of rules) {
        const match = rule.methods.includes(req.method) && path.match(rule.path);
        if (match) return !rule.check || Boolean(await rule.check(auth, match, req));
    }
    return false;
}

export const workspaceAccess = async (req: Request, _res: Response, next: NextFunction) => {
    try {
        const auth = getAuthUser(req);
        // Express ignores case and a trailing slash, so the rules must as well.
        const path = `${req.baseUrl}${req.path}`.toLowerCase().replace(/\/+$/, '');
        const role = auth.workspaceRole;

        if (role && ['owner', 'admin', 'recruiter'].includes(role)) return next();
        if (role === 'viewer') {
            if (await allows(SHARED, auth, req, path)) return next();
            const readable =
                READ.includes(req.method) && !VIEWER_BLOCKED.some(blocked => blocked.test(path));
            if (readable) return next();
            throw new AppError(
                'Your role can view this workspace but not change it',
                403,
                'FORBIDDEN'
            );
        }
        if (role === 'interviewer') {
            if (await allows([...SHARED, ...INTERVIEWER], auth, req, path)) return next();
            throw new AppError(
                'Interviewers can only open interviews assigned to them',
                403,
                'FORBIDDEN'
            );
        }
        throw new AppError('Workspace role is required', 403, 'FORBIDDEN');
    } catch (error) {
        next(error);
    }
};
