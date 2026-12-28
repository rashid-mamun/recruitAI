import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useQueryParams } from '@/hooks/useQueryParams';
import {
    compareCandidates,
    evaluateCandidate,
    getDecisions,
    getEvaluations,
    getJobCandidates,
    getScorecard,
    overrideScore,
    reviewEvaluation,
    saveDecision,
} from '@/services/api';
import {
    Avatar,
    AiLabel,
    Button,
    Checkbox,
    Dialog,
    Empty,
    Field,
    Input,
    Loaded,
    Meter,
    Note,
    Panel,
    Pill,
    Score,
    Select,
    Textarea,
    toast,
} from '@/ui';
import { shortDate } from '@/utils/dates';
import type {
    Candidate,
    CandidateComparison,
    Evaluation,
    EvaluationCompetencyScore,
    HiringDecision,
} from '@/types';

export const RECOMMENDATIONS: Record<Evaluation['recommendation'], string> = {
    strong_yes: 'Strong yes',
    yes: 'Yes',
    maybe: 'Maybe',
    no: 'No',
};

const DECISIONS = [
    ['shortlist', 'Shortlist'],
    ['hold', 'Keep on hold'],
    ['offer', 'Make an offer'],
    ['hired', 'Hire'],
    ['reject', 'Reject'],
] as const;

const MAX = 4;

export function Evaluate({ jobId }: { jobId: string }) {
    const { canEdit } = useAuth();
    const [params, setParams] = useQueryParams();
    const chosen = useMemo(
        () => (params.get('compare') ?? '').split(',').filter(Boolean),
        [params],
    );
    const people = useQuery({
        queryKey: ['job-candidates', jobId],
        queryFn: () => getJobCandidates(jobId),
    });
    const scorecard = useQuery({
        queryKey: ['scorecard', jobId],
        queryFn: () => getScorecard(jobId),
    });
    const evaluations = useQuery({
        queryKey: ['evaluations', jobId],
        queryFn: () => getEvaluations(jobId),
    });
    const comparison = useQuery({
        queryKey: ['compare', jobId, chosen],
        queryFn: () => compareCandidates(jobId, chosen),
        enabled: chosen.length > 0,
    });
    const evaluate = useMutation({
        mutationFn: (candidateId: string) => evaluateCandidate(jobId, candidateId),
        onSuccess: (_, id) => {
            if (!chosen.includes(id) && chosen.length < MAX) toggle(id);
        },
    });
    const toggle = (id: string) =>
        setParams({
            compare: (chosen.includes(id)
                ? chosen.filter((other) => other !== id)
                : [...chosen, id]
            ).join(','),
        });

    return (
        <Loaded query={people}>
            {(all) => {
                if (all.length === 0) {
                    return (
                        <Panel>
                            <Empty title="Nobody to evaluate yet">
                                Add candidates in the Pipeline tab first.
                            </Empty>
                        </Panel>
                    );
                }
                const byPerson = new Map(evaluations.data?.map((item) => [item.candidateId, item]));
                const sorted = [...all].sort(
                    (a, b) =>
                        (byPerson.get(b._id)?.overallScore ?? -1) -
                            (byPerson.get(a._id)?.overallScore ?? -1) ||
                        (b.score?.value ?? 0) - (a.score?.value ?? 0),
                );
                return (
                    <div className="evaluate">
                        <Panel title="Candidates" flush className="evaluate__people">
                            <p className="panel__body muted">
                                Choose up to {MAX} to compare
                                {scorecard.data &&
                                    ` against a pass mark of ${scorecard.data.passingScore}`}
                                .
                            </p>
                            <ul className="list list--top">
                                {sorted.map((person) => {
                                    const done = byPerson.get(person._id);
                                    const busy =
                                        evaluate.isPending && evaluate.variables === person._id;
                                    return (
                                        <li key={person._id} className="list__row">
                                            <span className="grow">
                                                <Checkbox
                                                    checked={chosen.includes(person._id)}
                                                    disabled={
                                                        !chosen.includes(person._id) &&
                                                        chosen.length >= MAX
                                                    }
                                                    onChange={() => toggle(person._id)}
                                                >
                                                    <span className="person-link">
                                                        <Avatar name={person.name} size="sm" />
                                                        {person.name}
                                                    </span>
                                                </Checkbox>
                                            </span>
                                            {done ? (
                                                <Score value={done.overallScore} />
                                            ) : canEdit ? (
                                                <Button
                                                    size="sm"
                                                    busy={busy}
                                                    disabled={evaluate.isPending}
                                                    onClick={() => evaluate.mutate(person._id)}
                                                >
                                                    Evaluate
                                                </Button>
                                            ) : (
                                                <span className="caption">Not evaluated</span>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>
                        </Panel>
                        <div className="stack stack--24">
                            {chosen.length === 0 ? (
                                <Panel>
                                    <Empty title="Choose who to compare">
                                        Scores and the evidence behind them show here, side by side.
                                    </Empty>
                                </Panel>
                            ) : (
                                <Loaded query={comparison}>
                                    {(data) => <Comparison data={data} order={chosen} />}
                                </Loaded>
                            )}
                            <Decisions jobId={jobId} people={all} />
                        </div>
                    </div>
                );
            }}
        </Loaded>
    );
}

function Comparison({ data, order }: { data: CandidateComparison; order: string[] }) {
    const { canEdit } = useAuth();
    const [editing, setEditing] = useState<{
        evaluation: Evaluation;
        item: EvaluationCompetencyScore;
        name: string;
    }>();
    const { passingScore, competencies } = data.scorecard;
    const people = order.flatMap(
        (id) => data.candidates.find((item) => item.candidate._id === id) ?? [],
    );
    const review = useMutation({
        mutationFn: (id: string) => reviewEvaluation(id),
        onSuccess: () => toast.success('Marked as checked.'),
    });
    const again = useMutation({
        mutationFn: (person: Candidate) => evaluateCandidate(person.jobId, person._id),
        onSuccess: () => toast.success('Scores are up to date. Your own changes were kept.'),
    });

    return (
        <Panel flush>
            <div className="table-wrap">
                <table className="table compare">
                    <caption className="sr-only">Scores by skill for each candidate</caption>
                    <thead>
                        <tr>
                            <th scope="col">Skill</th>
                            {people.map(({ candidate }) => (
                                <th scope="col" key={candidate._id}>
                                    <span className="person-link">
                                        <Avatar name={candidate.name} size="sm" />
                                        <Link
                                            className="cell-link"
                                            to={`/candidates/${candidate._id}`}
                                        >
                                            {candidate.name}
                                        </Link>
                                    </span>
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        <tr>
                            <th scope="row">Overall</th>
                            {people.map(({ candidate, evaluation }) => (
                                <td key={candidate._id} data-label={candidate.name}>
                                    {evaluation ? (
                                        <div className="stack stack--8">
                                            <Score value={evaluation.overallScore} large />
                                            <Meter
                                                value={evaluation.overallScore}
                                                mark={passingScore}
                                                label="Overall score"
                                            />
                                            <span className="small">
                                                {evaluation.overallScore >= passingScore
                                                    ? 'Above the pass mark'
                                                    : 'Below the pass mark'}
                                                {' · '}
                                                {RECOMMENDATIONS[evaluation.recommendation]}
                                            </span>
                                            <div className="row row--wrap">
                                                {evaluation.reviewStatus === 'reviewed' ? (
                                                    <Pill tone="good">Checked by a person</Pill>
                                                ) : (
                                                    <AiLabel>Not checked yet</AiLabel>
                                                )}
                                            </div>
                                            {canEdit && (
                                                <div className="row row--wrap">
                                                    {evaluation.reviewStatus !== 'reviewed' && (
                                                        <Button
                                                            size="sm"
                                                            onClick={() =>
                                                                review.mutate(evaluation._id)
                                                            }
                                                        >
                                                            Mark as checked
                                                        </Button>
                                                    )}
                                                    <Button
                                                        size="sm"
                                                        busy={
                                                            again.isPending &&
                                                            again.variables._id === candidate._id
                                                        }
                                                        onClick={() => again.mutate(candidate)}
                                                    >
                                                        Update scores
                                                    </Button>
                                                </div>
                                            )}
                                        </div>
                                    ) : (
                                        <span className="muted">Not evaluated yet</span>
                                    )}
                                </td>
                            ))}
                        </tr>
                        {competencies.map((skill) => (
                            <tr key={skill.id}>
                                <th scope="row">
                                    {skill.name}
                                    <span className="caption block">{skill.weight}% of total</span>
                                </th>
                                {people.map(({ candidate, evaluation }) => {
                                    const item = evaluation?.competencyScores.find(
                                        (score) => score.competencyId === skill.id,
                                    );
                                    return (
                                        <td key={candidate._id} data-label={candidate.name}>
                                            {evaluation && item ? (
                                                <SkillScore
                                                    item={item}
                                                    onEdit={
                                                        canEdit
                                                            ? () =>
                                                                  setEditing({
                                                                      evaluation,
                                                                      item,
                                                                      name: candidate.name,
                                                                  })
                                                            : undefined
                                                    }
                                                />
                                            ) : (
                                                <span className="caption">No score</span>
                                            )}
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {editing && <OverrideDialog {...editing} onClose={() => setEditing(undefined)} />}
        </Panel>
    );
}

export function SkillScore({
    item,
    onEdit,
    bare,
}: {
    item: EvaluationCompetencyScore;
    /** The score itself is already next to it. */
    bare?: boolean;
    onEdit?: () => void;
}) {
    const changed = item.humanOverrideScore != null;
    const edit = (
        <button type="button" className="link-btn small" onClick={onEdit}>
            {bare ? 'Change the score' : 'Change'}
        </button>
    );
    return (
        <div className="stack stack--4">
            <div className="row">
                {!bare && <Score value={item.humanOverrideScore ?? item.score} />}
                {changed && (
                    <span className="caption">
                        {bare ? 'Changed by a person, was' : 'was'} {Math.round(item.score)}
                    </span>
                )}
                {onEdit && !bare && edit}
            </div>
            <p className="small">{changed ? item.humanOverrideReason : item.rationale}</p>
            {item.evidence.length > 0 && (
                <details className="small">
                    <summary className="tap">Evidence ({item.evidence.length})</summary>
                    <ul className="stack stack--8 evidence">
                        {item.evidence.map((quote, index) => (
                            <li key={index}>
                                <blockquote>{quote}</blockquote>
                            </li>
                        ))}
                    </ul>
                </details>
            )}
            {onEdit && bare && <div>{edit}</div>}
        </div>
    );
}

export function OverrideDialog({
    evaluation,
    item,
    name,
    onClose,
}: {
    evaluation: Evaluation;
    item: EvaluationCompetencyScore;
    name: string;
    onClose: () => void;
}) {
    const [score, setScore] = useState(String(item.humanOverrideScore ?? Math.round(item.score)));
    const [reason, setReason] = useState(item.humanOverrideReason ?? '');
    const [checked, setChecked] = useState(false);
    const number = Number(score);
    const badScore = score === '' || !(number >= 0 && number <= 100);
    const badReason = reason.trim().length < 3;
    const save = useMutation({
        mutationFn: () =>
            overrideScore(evaluation._id, {
                competencyId: item.competencyId,
                score: number,
                reason: reason.trim(),
            }),
        meta: { quiet: true },
        onSuccess: () => {
            toast.success('Score changed.');
            onClose();
        },
    });
    const submit = (event: FormEvent) => {
        event.preventDefault();
        setChecked(true);
        if (!badScore && !badReason) save.mutate();
    };
    return (
        <Dialog title={`Change score: ${item.name}`} description={name} onClose={onClose}>
            <form onSubmit={submit} noValidate>
                <div className="dialog__body stack">
                    <Field
                        label="Score"
                        error={checked && badScore ? 'Write a number from 0 to 100.' : null}
                    >
                        <Input
                            type="number"
                            min={0}
                            max={100}
                            value={score}
                            onChange={(event) => setScore(event.target.value)}
                        />
                    </Field>
                    <Field
                        label="Reason"
                        hint="Your team sees this next to the score."
                        error={checked && badReason ? 'Write why you changed it.' : null}
                    >
                        <Textarea
                            value={reason}
                            onChange={(event) => setReason(event.target.value)}
                        />
                    </Field>
                    {save.error && <Note tone="danger">{save.error.message}</Note>}
                </div>
                <div className="dialog__foot">
                    <Button onClick={onClose}>Cancel</Button>
                    <Button type="submit" variant="primary" busy={save.isPending}>
                        Save
                    </Button>
                </div>
            </form>
        </Dialog>
    );
}

function Decisions({ jobId, people }: { jobId: string; people: Candidate[] }) {
    const { canEdit } = useAuth();
    const [params] = useQueryParams();
    const first = params.get('compare')?.split(',')[0];
    const [candidateId, setCandidateId] = useState('');
    const [decision, setDecision] = useState<HiringDecision['decision']>('shortlist');
    const [reason, setReason] = useState('');
    const [checked, setChecked] = useState(false);
    const decisions = useQuery({
        queryKey: ['decisions', jobId],
        queryFn: () => getDecisions(jobId),
    });
    const person = candidateId || first || people[0]._id;
    const save = useMutation({
        mutationFn: () => saveDecision(jobId, { candidateId: person, decision, reason }),
        onSuccess: () => {
            toast.success('Decision saved.');
            setReason('');
            setChecked(false);
        },
    });
    const submit = (event: FormEvent) => {
        event.preventDefault();
        setChecked(true);
        if (reason.trim().length >= 3) save.mutate();
    };
    const nameOf = (id: string) => people.find((item) => item._id === id)?.name ?? 'Candidate';

    return (
        <Panel title="Decisions" flush>
            {canEdit && (
                <form className="panel__body stack" onSubmit={submit} noValidate>
                    <div className="grid-2">
                        <Field label="Candidate">
                            <Select
                                value={person}
                                onChange={(event) => setCandidateId(event.target.value)}
                                options={people.map((item) => [item._id, item.name])}
                            />
                        </Field>
                        <Field
                            label="Decision"
                            hint={
                                decision === 'hired' || decision === 'reject'
                                    ? 'This also moves the candidate to that stage.'
                                    : undefined
                            }
                        >
                            <Select
                                value={decision}
                                onChange={(event) =>
                                    setDecision(event.target.value as HiringDecision['decision'])
                                }
                                options={DECISIONS}
                            />
                        </Field>
                    </div>
                    <Field
                        label="Reason"
                        hint="Point to evidence, so anyone can follow it later."
                        error={
                            checked && reason.trim().length < 3
                                ? 'Write the reason for this decision.'
                                : null
                        }
                    >
                        <Textarea
                            value={reason}
                            onChange={(event) => setReason(event.target.value)}
                        />
                    </Field>
                    <div className="form-actions">
                        <Button type="submit" variant="primary" busy={save.isPending}>
                            Save decision
                        </Button>
                    </div>
                </form>
            )}
            <Loaded query={decisions} rows={2}>
                {(items) =>
                    items.length === 0 ? (
                        <Empty compact title="No decisions yet" />
                    ) : (
                        <ul className="list list--top">
                            {items.map((item) => (
                                <li key={item._id} className="list__row row--top">
                                    <span className="grow">
                                        <span className="strong">{nameOf(item.candidateId)}</span>{' '}
                                        {item.reason}
                                        <span className="caption block">
                                            {shortDate(item.createdAt)}
                                        </span>
                                    </span>
                                    <Pill>
                                        {DECISIONS.find(([key]) => key === item.decision)?.[1]}
                                    </Pill>
                                </li>
                            ))}
                        </ul>
                    )
                }
            </Loaded>
        </Panel>
    );
}
