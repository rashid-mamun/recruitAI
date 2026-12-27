import { Router, IRouter } from 'express';
import * as InterviewController from './interview.controller';
import {
    cancelInterview,
    sendInterviewInvite,
} from '@/modules/communications/communication.controller';

const router: IRouter = Router();
/**
 * @swagger
 * tags:
 *   name: Interviews
 *   description: Interview records, transcripts, and AI analysis
 */

router.post('/', InterviewController.createInterview);
router.get('/', InterviewController.listInterviews);
router.get('/:id', InterviewController.getInterview);
router.patch('/:id', InterviewController.updateInterview);
router.delete('/:id', InterviewController.deleteInterview);
router.post('/:id/transcript', InterviewController.replaceTranscript);
router.post('/:id/audio', InterviewController.uploadAudio);
router.post('/:id/analyze', InterviewController.analyzeInterview);
router.post('/:id/invite', sendInterviewInvite);
router.post('/:id/cancel', cancelInterview);

export { router as interviewRouter };
