import { Button } from '@/ui';
import { dayMonth } from '@/utils/dates';
import { isClosed, normalizeStage, stageLabel, STAGES } from '@/utils/stages';
import { StageMenu } from './StageMenu';
import type { Candidate, CandidateTimeline } from '@/types';

const STEPS = STAGES.filter((stage) => !isClosed(stage.key));

/** How far someone is, from New to Hired. A stage without a date was skipped or is from before dates were kept. */
export function StageTrack({
    person,
    timeline,
    canMove,
}: {
    person: Candidate;
    timeline?: CandidateTimeline;
    canMove: boolean;
}) {
    const closed = isClosed(person.status);
    const at = closed ? timeline?.closedFrom : person.status;
    const step = at ? STEPS.findIndex((stage) => stage.key === normalizeStage(at)) : -1;
    return (
        <div className={`track ${closed ? 'track--closed' : ''}`}>
            <ol className="track__steps">
                {STEPS.map((stage, index) => {
                    const date = index <= step && timeline?.stages[stage.key];
                    return (
                        <li
                            key={stage.key}
                            className={index <= step ? 'track__done' : ''}
                            aria-current={index === step && !closed ? 'step' : undefined}
                        >
                            <span className="track__name">{stage.label}</span>
                            <span className="caption">{date ? dayMonth(date) : ''}</span>
                        </li>
                    );
                })}
            </ol>
            <div className="track__phone only-phone">
                <span className="strong">
                    {closed
                        ? stageLabel(person.status)
                        : `${stageLabel(person.status)}, step ${step + 1} of ${STEPS.length}`}
                </span>
                {canMove && (
                    <StageMenu person={person} trigger={<Button variant="link">Move</Button>} />
                )}
            </div>
        </div>
    );
}
