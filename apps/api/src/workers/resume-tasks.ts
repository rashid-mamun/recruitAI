import { logger } from '@/config/logger';
import { Task } from '@/modules/tasks/task.model';
import { markFailed } from '@/modules/tasks/task.service';
import { interviewAnalysisQueue, outreachQueue, scoringQueue, sourcingQueue } from '@/queues';

const QUEUES = {
    scoring: { queue: scoringQueue, name: 'score-candidate' },
    outreach: { queue: outreachQueue, name: 'send-outreach' },
    interview_analysis: { queue: interviewAnalysisQueue, name: 'analyze-interview' },
};

/**
 * Put unfinished work back in the queue after a restart. A small Redis that
 * lives next to the server forgets its queue every time the server stops, but
 * the task records in MongoDB still say what was asked for.
 */
export async function resumeLostTasks(): Promise<void> {
    try {
        const tasks = await Task.find({
            status: { $in: ['queued', 'processing'] },
            createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        })
            .sort({ createdAt: 1 })
            .limit(500)
            .lean();
        let resumed = 0;
        for (const task of tasks) {
            const taskId = task._id.toString();
            if (task.type === 'sourcing') {
                if (await sourcingQueue.getJob(taskId)) continue;
                // The search words were only in the queue.
                await markFailed(taskId, 'The server restarted. Start the search again.', 0);
                continue;
            }
            const { queue, name } = QUEUES[task.type];
            if (await queue.getJob(taskId)) continue;
            const id = (value: unknown) => String(value);
            await (queue as typeof scoringQueue).add(
                name,
                {
                    taskId,
                    jobId: id(task.jobId),
                    candidateId: id(task.candidateId),
                    ...(task.interviewId ? { interviewId: id(task.interviewId) } : {}),
                },
                { jobId: taskId }
            );
            resumed += 1;
        }
        if (tasks.length) logger.info('Checked unfinished tasks', { found: tasks.length, resumed });
    } catch (error) {
        // Serving people matters more than finishing old work.
        logger.error('Could not resume unfinished tasks', {
            error: error instanceof Error ? error.message : String(error),
        });
    }
}
