import { PublicShell } from '@/app/PublicShell';
import { useAuth } from '@/contexts/AuthContext';
import { ButtonLink, usePageTitle } from '@/ui';

const STEPS = [
    [
        'Describe the role',
        'Write what you need. The requirements become a scorecard, so everyone is judged on the same skills.',
    ],
    [
        'Add and contact people',
        'Upload resumes or a CSV file. AI scores the match and drafts a first message. You check it before it goes out.',
    ],
    [
        'Interview and decide',
        'Plan interviews with your team, compare up to four people side by side, and write down why you chose.',
    ],
] as const;

const CHECKS = [
    [
        'Every score has a reason',
        'You see what counted for a person and what to ask about, not just a number.',
    ],
    [
        'Quotes lead to the source',
        'Each point from an interview links to the line in the transcript it came from.',
    ],
    [
        'People have the last word',
        'Anyone in your team can change a score and say why. AI never rejects or hires.',
    ],
] as const;

export default function LandingPage() {
    const { user } = useAuth();
    usePageTitle('Hire on evidence');
    return (
        <PublicShell>
            <section className="hero">
                <h1>Hire on evidence, not on memory</h1>
                <p className="lead">
                    RecruitAI keeps roles, candidates and interviews in one place, and shows the
                    proof behind every score.
                </p>
                <div className="row row--wrap">
                    <ButtonLink to={user ? '/today' : '/login?new=1'} variant="primary" size="lg">
                        {user ? 'Open app' : 'Create an account'}
                    </ButtonLink>
                    <ButtonLink to="/contact" size="lg">
                        Ask for a demo
                    </ButtonLink>
                </div>
                <picture className="hero__shot">
                    <source media="(max-width: 639px)" srcSet="/product-phone.webp" />
                    <img
                        src="/product.webp"
                        width={1280}
                        height={800}
                        alt="Three candidates for one role compared side by side, with a score, a reason and evidence for each skill."
                    />
                </picture>
            </section>
            <section className="band">
                <h2>How it works</h2>
                <ol className="trio trio--numbered">
                    {STEPS.map(([title, text]) => (
                        <li key={title}>
                            <h3>{title}</h3>
                            <p>{text}</p>
                        </li>
                    ))}
                </ol>
            </section>
            <section className="band">
                <h2>How the AI is kept honest</h2>
                <ul className="trio">
                    {CHECKS.map(([title, text]) => (
                        <li key={title}>
                            <h3>{title}</h3>
                            <p>{text}</p>
                        </li>
                    ))}
                </ul>
            </section>
        </PublicShell>
    );
}
