import { useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Pencil } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
    applyScorecardTemplate,
    getScorecard,
    getScorecardTemplates,
    saveScorecard,
    saveScorecardTemplate,
} from '@/services/api';
import { Button, Dialog, Field, Input, Loaded, Note, Panel, Select, toast, useConfirm } from '@/ui';
import { JOB_TYPES, RoleForm } from './RoleForm';
import { ScorecardFields, scorecardProblem } from './ScorecardFields';
import type { Job, JobScorecard } from '@/types';

export function RoleBrief({ job }: { job: Job }) {
    const { canEdit } = useAuth();
    const [editing, setEditing] = useState(false);
    return (
        <div className="split split--even">
            <Panel
                title="About the role"
                actions={
                    canEdit && (
                        <Button
                            size="sm"
                            icon={<Pencil size={14} />}
                            onClick={() => setEditing(true)}
                        >
                            Edit
                        </Button>
                    )
                }
            >
                <div className="stack">
                    <p className="muted">
                        {JOB_TYPES.find(([key]) => key === job.type)?.[1]} · {job.location}
                    </p>
                    <p className="prewrap">{job.description}</p>
                    {job.requirements.length > 0 && (
                        <section className="stack stack--8">
                            <h3>Requirements</h3>
                            <ul className="chips">
                                {job.requirements.map((item) => (
                                    <li key={item} className="chip">
                                        {item}
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}
                </div>
            </Panel>
            <Scorecard jobId={job._id} />
            {editing && <RoleForm job={job} onClose={() => setEditing(false)} />}
        </div>
    );
}

function Scorecard({ jobId }: { jobId: string }) {
    const { canEdit } = useAuth();
    const [editing, setEditing] = useState(false);
    const scorecard = useQuery({
        queryKey: ['scorecard', jobId],
        queryFn: () => getScorecard(jobId),
    });
    return (
        <Panel
            title="Scorecard"
            flush
            actions={
                canEdit &&
                scorecard.data && (
                    <Button size="sm" icon={<Pencil size={14} />} onClick={() => setEditing(true)}>
                        Edit
                    </Button>
                )
            }
        >
            <Loaded query={scorecard}>
                {(card) => (
                    <>
                        <p className="panel__body muted">
                            Everyone is judged on the same skills. The pass mark is{' '}
                            {card.passingScore} of 100.
                        </p>
                        <ul className="list list--top">
                            {card.competencies.map((item) => (
                                <li key={item.id} className="list__row row--top">
                                    <span className="grow">
                                        <span className="strong">{item.name}</span>
                                        <span className="caption block">{item.description}</span>
                                    </span>
                                    <span title="Share of the total score">{item.weight}%</span>
                                </li>
                            ))}
                        </ul>
                        {editing && (
                            <ScorecardDialog
                                jobId={jobId}
                                card={card}
                                onClose={() => setEditing(false)}
                            />
                        )}
                    </>
                )}
            </Loaded>
        </Panel>
    );
}

function ScorecardDialog({
    jobId,
    card,
    onClose,
}: {
    jobId: string;
    card: JobScorecard;
    onClose: () => void;
}) {
    const confirm = useConfirm();
    const [value, setValue] = useState({
        name: card.name,
        passingScore: card.passingScore,
        competencies: card.competencies,
    });
    const [checked, setChecked] = useState(false);
    const problem = scorecardProblem(value);
    const templates = useQuery({
        queryKey: ['scorecard-templates'],
        queryFn: getScorecardTemplates,
    });
    const save = useMutation({
        mutationFn: () => saveScorecard(jobId, value),
        meta: { quiet: true },
        onSuccess: () => {
            toast.success('Scorecard saved.');
            onClose();
        },
    });
    const apply = useMutation({
        mutationFn: (templateId: string) => applyScorecardTemplate(jobId, templateId),
        onSuccess: () => {
            toast.success('Template applied.');
            onClose();
        },
    });
    const keep = useMutation({
        mutationFn: () => saveScorecardTemplate({ ...value, roleFamily: value.name }),
        onSuccess: () => toast.success('Saved as a template for other roles.'),
    });
    const submit = (event: FormEvent) => {
        event.preventDefault();
        setChecked(true);
        if (!problem) save.mutate();
    };
    const pick = async (id: string) => {
        const template = templates.data?.find((item) => item._id === id);
        if (
            template &&
            (await confirm({
                title: `Use “${template.name}”?`,
                text: 'It replaces the skills in this scorecard.',
                action: 'Replace',
            }))
        ) {
            apply.mutate(id);
        }
    };

    return (
        <Dialog title="Edit scorecard" look="side" onClose={onClose}>
            <form onSubmit={submit} noValidate>
                <div className="dialog__body stack">
                    {templates.data && templates.data.length > 0 && (
                        <Field label="Start from a template" optional>
                            <Select
                                value=""
                                onChange={(event) => void pick(event.target.value)}
                                options={[
                                    ['', 'Choose…'],
                                    ...templates.data.map((item) => [item._id, item.name] as const),
                                ]}
                            />
                        </Field>
                    )}
                    <Field label="Name">
                        <Input
                            value={value.name}
                            onChange={(event) => setValue({ ...value, name: event.target.value })}
                        />
                    </Field>
                    <ScorecardFields value={value} onChange={setValue} />
                    {checked && problem && <Note tone="danger">{problem}</Note>}
                    {save.error && <Note tone="danger">{save.error.message}</Note>}
                </div>
                <div className="dialog__foot">
                    <Button
                        disabled={Boolean(problem)}
                        busy={keep.isPending}
                        onClick={() => keep.mutate()}
                    >
                        Save as template
                    </Button>
                    <Button type="submit" variant="primary" busy={save.isPending}>
                        Save
                    </Button>
                </div>
            </form>
        </Dialog>
    );
}
