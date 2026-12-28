import { AiLabel, Bullets, Pill, Score } from '@/ui';
import type { CandidateScore } from '@/types';

/** The match score with what it is based on. A number alone cannot be checked. */
export function ScoreReasons({ score }: { score?: CandidateScore }) {
    if (!score) return <p className="muted">Not scored against this role yet.</p>;
    const byAi = score.source !== 'fallback';
    return (
        <section className={byAi ? 'ai-block stack stack--12' : 'well stack stack--12'}>
            <div className="row row--between row--wrap">
                <div>
                    <h3>Match with this role</h3>
                    <Score value={score.value} large />
                </div>
                {byAi ? <AiLabel /> : <Pill>From matching keywords</Pill>}
            </div>
            <p>{score.reasoning}</p>
            {score.strengths.length > 0 && (
                <div>
                    <h3>For</h3>
                    <Bullets items={score.strengths} />
                </div>
            )}
            {score.weaknesses.length > 0 && (
                <div>
                    <h3>Check in the interview</h3>
                    <Bullets items={score.weaknesses} />
                </div>
            )}
        </section>
    );
}
