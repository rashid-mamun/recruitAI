import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useTask } from '@/hooks/useTask';
import { getIntegrations, startSourcing } from '@/services/api';
import { Button, Dialog, Field, Input, Note, Select, toast } from '@/ui';
import type { Job } from '@/types';

/** Search the web for people who may fit. Hidden when the server has no search set up. */
export function FindCandidates({ job }: { job: Job }) {
    const [open, setOpen] = useState(false);
    const [text, setText] = useState('');
    const [limit, setLimit] = useState('10');
    const integrations = useQuery({ queryKey: ['integrations'], queryFn: getIntegrations });
    const task = useTask((result) => {
        const added = Number(result.added ?? 0);
        toast.success(added ? `${added} people found and added.` : 'No new people were found.');
    });
    const start = useMutation({
        mutationFn: () =>
            startSourcing(job._id, { query: text.trim() || undefined, limit: Number(limit) }),
        onSuccess: ({ taskId }) => {
            task.start(taskId);
            setOpen(false);
        },
    });
    const kind = integrations.data?.candidateSearch;
    if (!kind || kind === 'off' || job.status !== 'active') return null;

    return (
        <>
            <Button
                icon={<Search size={16} />}
                busy={task.running}
                onClick={() => setOpen(true)}
                aria-live="polite"
            >
                {task.running ? (
                    `Searching ${task.progress}%`
                ) : (
                    <span className="icon-on-phone">Find candidates</span>
                )}
            </Button>
            {open && (
                <Dialog
                    title="Find candidates"
                    description="Looks for public profiles and adds them to New."
                    onClose={() => setOpen(false)}
                >
                    <div className="dialog__body stack">
                        {kind === 'sample' && (
                            <Note tone="warn">
                                This server uses made-up sample people, so you can try the steps.
                                They are not real.
                            </Note>
                        )}
                        <Field
                            label="Search for"
                            optional
                            hint="Left empty, the title and first requirements are used."
                        >
                            <Input
                                value={text}
                                onChange={(event) => setText(event.target.value)}
                                placeholder={[job.title, ...job.requirements.slice(0, 3)].join(' ')}
                            />
                        </Field>
                        <Field label="How many">
                            <Select
                                value={limit}
                                onChange={(event) => setLimit(event.target.value)}
                                options={['5', '10', '25', '50'].map((value) => [value, value])}
                            />
                        </Field>
                    </div>
                    <div className="dialog__foot">
                        <Button onClick={() => setOpen(false)}>Cancel</Button>
                        <Button
                            variant="primary"
                            busy={start.isPending}
                            onClick={() => start.mutate()}
                        >
                            Search
                        </Button>
                    </div>
                </Dialog>
            )}
        </>
    );
}
