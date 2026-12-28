import { Router, type IRouter } from 'express';
import { asyncHandler } from '@/middleware/errorHandler';
import { getAuthUser } from '@/utils/tenant';
import { countWaiting, getMyWork, getTeamWork, withScores } from './today.service';

const router: IRouter = Router();

/** What needs a person's attention now. An interviewer only gets their own interviews and reviews. */
router.get(
    '/today',
    asyncHandler(async (req, res) => {
        const auth = getAuthUser(req);
        const organizationId = auth.organizationId!;
        const interviewer = auth.workspaceRole === 'interviewer';
        const [mine, team] = await Promise.all([
            getMyWork(organizationId, auth.userId!, interviewer),
            interviewer ? {} : getTeamWork(organizationId),
        ]);
        if (!interviewer) mine.toReview = await withScores(mine.toReview);
        res.json({ success: true, data: { ...mine, ...team } });
    })
);

router.get(
    '/today/count',
    asyncHandler(async (req, res) => {
        const { organizationId, userId, workspaceRole } = getAuthUser(req);
        const interviewer = workspaceRole === 'interviewer';
        const count = await countWaiting(organizationId!, userId!, interviewer);
        res.json({ success: true, data: { count } });
    })
);

export { router as todayRouter };
