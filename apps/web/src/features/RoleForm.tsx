import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { createJob, updateJob, type JobInput } from '@/services/api';
import { Button, Dialog, Field, Input, Note, Select, TagInput, Textarea, toast } from '@/ui';
import type { Job } from '@/types';

export const JOB_TYPES = [
    ['full-time', 'Full-time'],
    ['part-time', 'Part-time'],
    ['contract', 'Contract'],
    ['internship', 'Internship'],
] as const;

export const JOB_STATUSES = [
    ['active', 'Active'],
    ['paused', 'Paused'],
    ['closed', 'Closed'],
] as const;

/** Create a role, or edit the one given. */
export function RoleForm({
    job,
    onClose,
    onSaved,
}: {
    job?: Job;
    onClose: () => void;
    onSaved?: (job: Job) => void;
}) {
    const [form, setForm] = useState<JobInput>({
        title: job?.title ?? '',
        location: job?.location ?? '',
        type: job?.type ?? 'full-time',
        status: job?.status ?? 'active',
        description: job?.description ?? '',
        requirements: job?.requirements ?? [],
    });
    const [checked, setChecked] = useState(false);
    const set = (changes: Partial<JobInput>) => setForm((current) => ({ ...current, ...changes }));

    const errors = {
        title: form.title.trim().length < 2 ? 'Write the role title.' : null,
        location: form.location.trim().length < 2 ? 'Write a place, or “Remote”.' : null,
        description:
            form.description.trim().length < 10 ? 'Describe the work in a sentence or more.' : null,
    };
    const save = useMutation({
        mutationFn: () => (job ? updateJob(job._id, form) : createJob(form)),
        meta: { quiet: true },
        onSuccess: (saved) => {
            toast.success(job ? 'Role saved.' : 'Role created.');
            onClose();
            onSaved?.(saved);
        },
    });
    const submit = (event: FormEvent) => {
        event.preventDefault();
        setChecked(true);
        if (!Object.values(errors).some(Boolean)) save.mutate();
    };
    const shown = (field: keyof typeof errors) => (checked ? errors[field] : null);

    return (
        <Dialog title={job ? 'Edit role' : 'New role'} look="side" onClose={onClose}>
            <form onSubmit={submit} noValidate>
                <div className="dialog__body stack">
                    {save.error && <Note tone="danger">{save.error.message}</Note>}
                    <Field label="Role title" error={shown('title')}>
                        <Input
                            value={form.title}
                            onChange={(event) => set({ title: event.target.value })}
                            maxLength={200}
                        />
                    </Field>
                    <div className="grid-2">
                        <Field label="Location" error={shown('location')}>
                            <Input
                                value={form.location}
                                onChange={(event) => set({ location: event.target.value })}
                                placeholder="Dhaka, or Remote"
                            />
                        </Field>
                        <Field label="Type">
                            <Select
                                options={JOB_TYPES}
                                value={form.type}
                                onChange={(event) =>
                                    set({ type: event.target.value as Job['type'] })
                                }
                            />
                        </Field>
                    </div>
                    <Field label="Description" error={shown('description')}>
                        <Textarea
                            rows={8}
                            value={form.description}
                            onChange={(event) => set({ description: event.target.value })}
                        />
                    </Field>
                    <Field
                        label="Requirements"
                        hint="Press Enter after each one. Candidates are scored against these."
                    >
                        <TagInput
                            value={form.requirements}
                            onChange={(requirements) => set({ requirements })}
                            placeholder="Node.js"
                        />
                    </Field>
                    {job && (
                        <Field label="Status">
                            <Select
                                options={JOB_STATUSES}
                                value={form.status}
                                onChange={(event) =>
                                    set({ status: event.target.value as Job['status'] })
                                }
                            />
                        </Field>
                    )}
                </div>
                <div className="dialog__foot">
                    <Button onClick={onClose}>Cancel</Button>
                    <Button type="submit" variant="primary" busy={save.isPending}>
                        {job ? 'Save' : 'Create role'}
                    </Button>
                </div>
            </form>
        </Dialog>
    );
}
