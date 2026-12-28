import { ChevronDown } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Button, ButtonLink, Dialog, StagePill } from '@/ui';
import { ScoreReasons } from './ScoreReasons';
import { StageMenu } from './StageMenu';
import type { Candidate } from '@/types';

/** A quick look at someone without leaving the list. */
export function CandidatePreview({ person, onClose }: { person: Candidate; onClose: () => void }) {
    const { canEdit } = useAuth();
    return (
        <Dialog
            look="side"
            title={person.name}
            description={person.headline || person.currentTitle || undefined}
            onClose={onClose}
        >
            <div className="dialog__body stack stack--24">
                <div className="row row--between row--wrap">
                    <StagePill status={person.status} />
                    {canEdit && (
                        <StageMenu
                            person={person}
                            trigger={
                                <Button size="sm">
                                    Move to <ChevronDown size={14} aria-hidden />
                                </Button>
                            }
                        />
                    )}
                </div>
                <ScoreReasons score={person.score} />
                {person.skills.length > 0 && (
                    <section className="stack stack--8">
                        <h3>Skills</h3>
                        <ul className="chips">
                            {person.skills.slice(0, 16).map((skill) => (
                                <li key={skill} className="chip">
                                    {skill}
                                </li>
                            ))}
                        </ul>
                    </section>
                )}
                {(person.summary || person.experience) && (
                    <section className="stack stack--8">
                        <h3>Background</h3>
                        <p className="prewrap clamp">{person.summary || person.experience}</p>
                    </section>
                )}
            </div>
            <div className="dialog__foot">
                <ButtonLink to={`/candidates/${person._id}`} variant="primary">
                    Open profile
                </ButtonLink>
            </div>
        </Dialog>
    );
}
