import { useEffect, useRef, useState } from 'react';
import { getToken } from '@/services/auth';
import { buildApiUrl, refreshAccessToken } from '@/services/api';
import { queryClient } from '@/services/queryClient';
import { toast } from '@/ui';

type TaskStatus = 'queued' | 'processing' | 'completed' | 'failed';

interface TaskStreamState {
    taskId: string | null;
    status: TaskStatus | null;
    progress: number;
    result: Record<string, unknown> | null;
    error: string | null;
    connectionState: 'connected' | 'reconnecting' | 'disconnected';
}

const INITIAL_STATE: TaskStreamState = {
    taskId: null,
    status: null,
    progress: 0,
    result: null,
    error: null,
    connectionState: 'disconnected',
};

const MAX_RETRIES = 3;
const isFinished = (status: TaskStatus | null) => status === 'completed' || status === 'failed';

/**
 * Open the progress stream and call `onTask` for each update until it ends.
 * This uses fetch because EventSource cannot send an Authorization header, and
 * a token in the address would end up in server logs.
 */
async function readTaskStream(
    taskId: string,
    signal: AbortSignal,
    onOpen: () => void,
    onTask: (task: Record<string, any>) => void,
) {
    const open = (token: string | null) =>
        fetch(buildApiUrl(`/api/tasks/${taskId}/stream`), {
            headers: { Accept: 'text/event-stream', Authorization: `Bearer ${token ?? ''}` },
            signal,
        });

    const token = getToken();
    let response = await open(token);
    if (response.status === 401) response = await open(await refreshAccessToken(token));
    if (!response.ok || !response.body) throw new Error(`Stream refused: ${response.status}`);
    onOpen();

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
        const { done, value } = await reader.read();
        if (done) return;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';
        for (const event of events) {
            const lines = event.split('\n');
            if (!lines.includes('event: task_updated')) continue;
            const data = lines.find((line) => line.startsWith('data: '));
            if (data) onTask(JSON.parse(data.slice(6)));
        }
    }
}

/**
 * Live progress of a background task, updated whenever the worker reports some.
 */
function useTaskStream(taskId: string | null) {
    const [state, setState] = useState<TaskStreamState>(INITIAL_STATE);

    useEffect(() => {
        if (!taskId) return;

        const controller = new AbortController();
        let retryTimer: ReturnType<typeof setTimeout> | undefined;
        let status: TaskStatus = 'queued';
        let retries = 0;
        const setConnection = (connectionState: TaskStreamState['connectionState']) =>
            setState((prev) => ({ ...prev, connectionState }));

        setState({ ...INITIAL_STATE, taskId, status, connectionState: 'reconnecting' });

        const connect = async () => {
            try {
                await readTaskStream(
                    taskId,
                    controller.signal,
                    () => setConnection('connected'),
                    (task) => {
                        status = task.status;
                        setState({
                            taskId,
                            status,
                            progress: task.progress ?? 0,
                            result: task.result ?? null,
                            error: task.error ?? null,
                            connectionState: isFinished(status) ? 'disconnected' : 'connected',
                        });
                    },
                );
            } catch {
                // Retried below, as is a stream that ended before the task did.
            }
            if (controller.signal.aborted || isFinished(status)) return;
            if (retries >= MAX_RETRIES) return setConnection('disconnected');
            setConnection('reconnecting');
            retryTimer = setTimeout(connect, 2000 * 2 ** retries);
            retries += 1;
        };
        void connect();

        return () => {
            controller.abort();
            clearTimeout(retryTimer);
        };
    }, [taskId]);

    return state;
}

/**
 * Follow a background task started from this page.
 * `onDone` runs once, when it completes; a failure is shown to the person.
 */
export function useTask(onDone: (result: Record<string, unknown>) => void) {
    const [taskId, setTaskId] = useState<string | null>(null);
    const { status, progress, result, error, connectionState } = useTaskStream(taskId);
    const latest = useRef(onDone);
    latest.current = onDone;

    useEffect(() => {
        if (!taskId || !status) return;
        if (isFinished(status)) {
            setTaskId(null);
            void queryClient.invalidateQueries();
            if (status === 'completed') latest.current(result ?? {});
            else toast.error(error || 'This could not be finished. Please try again.');
        } else if (connectionState === 'disconnected') {
            setTaskId(null);
            toast.error('Live progress was lost. The work continues, so check back shortly.');
        }
    }, [taskId, status, connectionState]);

    return { start: setTaskId, running: taskId !== null, progress };
}
