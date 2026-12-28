import type { ReactNode } from 'react';
import { Check, MessageCircleQuestion } from 'lucide-react';
import { AiLabel, Pill } from '@/ui';
import type { CandidateScore } from '@/types';

/** The match score with what it is based on. A number alone cannot be checked. */
export function ScoreReasons({
    score,
    bare,
}: {
    score?: CandidateScore;
    /** The panel around it already has the title and says who wrote it. */
    bare?: boolean;
}) {
    if (!score) return <p className="muted">Not scored against this role yet.</p>;
    return (
        <div className="stack stack--12">
            {!bare && (
                <div className="row row--between row--wrap">
                    <h3>Match with this role</h3>
                    {score.source === 'fallback' ? (
                        <Pill>From matching keywords</Pill>
                    ) : (
                        <AiLabel />
                    )}
                </div>
            )}
            <div className="match">
                <div className="match__score">
                    <b>{Math.round(score.value)}</b>
                    <span className="small muted">out of 100, from the resume</span>
                </div>
                <Signs title="Good signs" items={score.strengths} icon={<Check size={15} />} />
                <Signs
                    title="Ask in the interview"
                    items={score.weaknesses}
                    icon={<MessageCircleQuestion size={15} />}
                    ask
                />
            </div>
            {score.reasoning && <p className="muted">{score.reasoning}</p>}
        </div>
    );
}

function Signs({
    title,
    items,
    icon,
    ask,
}: {
    title: string;
    items: string[];
    icon: ReactNode;
    ask?: boolean;
}) {
    if (!items.length) return null;
    return (
        <div className={`signs ${ask ? 'signs--ask' : ''}`}>
            <h3>{title}</h3>
            <ul>
                {items.map((item, index) => (
                    <li key={index}>
                        <span aria-hidden>{icon}</span>
                        {item}
                    </li>
                ))}
            </ul>
        </div>
    );
}
