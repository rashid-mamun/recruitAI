import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ChevronRight, FileText } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useTask } from '@/hooks/useTask';
import {
    createReport,
    evaluateCandidate,
    getEvaluations,
    getScorecard,
    reviewEvaluation,
    scoreCandidate,
} from '@/services/api';
import { AiLabel, Button, ButtonLink, Loaded, Meter, Panel, Pill, toast } from '@/ui';
import { OverrideDialog, SkillScore } from './Evaluate';
import { ScoreReasons } from './ScoreReasons';
import type { Candidate, EvaluationCompetencyScore } from '@/types';

/** How well someone fits: the match from the resume, and below it the scorecard people check. */
export function Match({ person, jobTitle }: { person: Candidate; jobTitle?: string }) {
    const { canEdit, isInterviewer } = useAuth();
    const task = useTask(() => toast.success('The match score is ready.'));
    const score = useMutation({
        mutationFn: () => scoreCandidate(person._id),
        onSuccess: ({ taskId }) => task.start(taskId),
    });
    return (
        <Panel
            title={jobTitle ? `Match with ${jobTitle}` : 'Match'}
            flush
            actions={
                <>
                    {person.score &&
                        (person.score.source === 'fallback' ? (
                            <Pill>From matching keywords</Pill>
                        ) : (
                            <AiLabel />
                        ))}
                    {canEdit && (
                        <Button
                            variant="link"
                            busy={score.isPending || task.running}
                            onClick={() => score.mutate()}
                        >
                            {person.score ? 'Score again' : 'Score now'}
                        </Button>
                    )}
                </>
            }
        >
            <div className="panel__body">
                <ScoreReasons score={person.score} bare />
            </div>
            {!isInterviewer && <Scorecard person={person} />}
        </Panel>
    );
}

function Scorecard({ person }: { person: Candidate }) {
    const { canEdit } = useAuth();
    const [editing, setEditing] = useState<EvaluationCompetencyScore>();
    const evaluations = useQuery({
        queryKey: ['evaluations', person.jobId],
        queryFn: () => getEvaluations(person.jobId),
    });
    const scorecard = useQuery({
        queryKey: ['scorecard', person.jobId],
        queryFn: () => getScorecard(person.jobId),
    });
    const evaluate = useMutation({
        mutationFn: () => evaluateCandidate(person.jobId, person._id),
        onSuccess: () => toast.success('Scorecard filled in. Please check it.'),
    });
    const review = useMutation({
        mutationFn: reviewEvaluation,
        onSuccess: () => toast.success('Marked as checked.'),
    });
    const report = useMutation({
        mutationFn: () => createReport(person._id),
        onSuccess: () => toast.success('Report created. It is at the end of this page.'),
    });
    const evaluation = evaluations.data?.find((item) => item.candidateId === person._id);
    const checked = evaluation?.reviewStatus === 'reviewed';
    return (
        <section aria-label="Scorecard">
            <Loaded query={evaluations} rows={3}>
                {() => (
                    <>
                        <div className="scorecard-head">
                            <h3>
                                {evaluation
                                    ? `Scorecard, ${Math.round(evaluation.overallScore)} out of 100`
                                    : 'Scorecard, not filled in yet'}
                                {scorecard.data && (
                                    <span className="muted">
                                        {' '}
                                        Pass mark {scorecard.data.passingScore}
                                    </span>
                                )}
                            </h3>
                            {evaluation &&
                                (checked ? (
                                    <Pill tone="good">Checked by a person</Pill>
                                ) : (
                                    <span className="row">
                                        <Pill tone="warn">Not checked yet</Pill>
                                        {canEdit && (
                                            <Button
                                                size="sm"
                                                busy={review.isPending}
                                                onClick={() => review.mutate(evaluation._id)}
                                            >
                                                Mark as checked
                                            </Button>
                                        )}
                                    </span>
                                ))}
                        </div>
                        {evaluation?.competencyScores.map((item) => {
                            const value = item.humanOverrideScore ?? item.score;
                            return (
                                <details key={item.competencyId} className="fold skill-fold">
                                    <summary>
                                        <span className="skill-fold__name">{item.name}</span>
                                        <Meter value={value} label={item.name} />
                                        <span className="strong">{Math.round(value)}</span>
                                        <ChevronRight
                                            size={16}
                                            className="fold__arrow"
                                            aria-hidden
                                        />
                                    </summary>
                                    <div className="skill-fold__body">
                                        <SkillScore
                                            item={item}
                                            bare
                                            onEdit={canEdit ? () => setEditing(item) : undefined}
                                        />
                                    </div>
                                </details>
                            );
                        })}
                        <div className="match-foot">
                            <span className="caption">
                                {evaluation
                                    ? `Open a skill to see why${canEdit ? ', or change its score' : ''}.`
                                    : 'It scores each skill of the role from the resume and interviews, for you to check.'}
                            </span>
                            <div className="row row--wrap">
                                {canEdit && (
                                    <Button
                                        busy={evaluate.isPending}
                                        onClick={() => evaluate.mutate()}
                                    >
                                        {evaluation ? 'Update scores' : 'Fill in'}
                                    </Button>
                                )}
                                {evaluation && (
                                    <ButtonLink
                                        to={`/jobs/${person.jobId}?tab=evaluate&compare=${person._id}`}
                                    >
                                        Compare
                                    </ButtonLink>
                                )}
                                {canEdit && (
                                    <Button
                                        icon={<FileText size={16} />}
                                        busy={report.isPending}
                                        onClick={() => report.mutate()}
                                    >
                                        Create report
                                    </Button>
                                )}
                            </div>
                        </div>
                        {editing && evaluation && (
                            <OverrideDialog
                                evaluation={evaluation}
                                item={editing}
                                name={person.name}
                                onClose={() => setEditing(undefined)}
                            />
                        )}
                    </>
                )}
            </Loaded>
        </section>
    );
}
