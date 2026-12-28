import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import { PublicShell } from '@/app/PublicShell';
import { useAuth } from '@/contexts/AuthContext';
import { Avatar, ButtonLink, usePageTitle } from '@/ui';
import { brandStyle } from '@/utils/brand';

const STEPS = [
    [
        'Describe the role',
        'Your needs become a scorecard, so everyone is judged on the same skills.',
    ],
    ['Collect people', 'They apply on your page, or you add resumes and CSV files.'],
    ['Interview and decide', 'Compare people side by side, then send the offer.'],
] as const;

const PROMISES = [
    ['Every score has a reason', 'You see what counted for a person and what to ask about.'],
    ['Your team can change any score', 'And write down why, so the next person knows.'],
    ['Hiring stays with your team', 'Every offer is sent by a person, never by AI.'],
] as const;

export default function LandingPage() {
    usePageTitle('Hire on evidence');
    return (
        <PublicShell
            top={
                <div className="hero">
                    <div>
                        <h1>Hire on evidence, not on memory</h1>
                        <p>
                            Collect applications, compare people on the same skills, book interviews
                            and send offers, all in one place.
                        </p>
                        <Start />
                    </div>
                    <HeroPicture />
                </div>
            }
            bottom={
                <div className="closing">
                    <h2>Open your first role today</h2>
                    <Start />
                </div>
            }
        >
            <div className="home">
                <section className="home__steps">
                    <h2>From open role to hire, in three steps</h2>
                    <ol className="trio">
                        {STEPS.map(([title, text]) => (
                            <li key={title}>
                                <h3>{title}</h3>
                                <p>{text}</p>
                            </li>
                        ))}
                    </ol>
                    <picture>
                        <source
                            media="(max-width: 639px)"
                            srcSet="/product-phone.webp"
                            width={780}
                            height={1688}
                        />
                        <img
                            className="home__shot"
                            src="/product.webp"
                            width={2880}
                            height={2000}
                            loading="lazy"
                            alt="The Today page, with people who wait for an answer, interviews to review and the plan for this week."
                        />
                    </picture>
                </section>
                <Feature
                    title="People apply on your own careers page"
                    text="Publish a role and share one link. It carries your logo and colour, and every resume goes straight into your list with a score."
                    tone="blue"
                >
                    <CareersPicture />
                </Feature>
                <Feature
                    title="Compare people on the same skills"
                    text="See up to four people side by side. Open any score to read the reason behind it."
                    tone="green"
                    flip
                >
                    <ComparePicture />
                </Feature>
                <Feature
                    title="Interviews and offers without long email threads"
                    text="Candidates pick a time that suits them, and accept their offer from a link. You get a notice when they answer."
                    tone="sand"
                >
                    <div className="mini-offer">
                        <strong>Your offer from Northstar</strong>
                        <span>Senior Backend Engineer, starting 1 February</span>
                        <div className="row">
                            <span className="fake-btn fake-btn--on">Accept</span>
                            <span className="fake-btn">Decline</span>
                        </div>
                    </div>
                </Feature>
            </div>
            <section className="promises">
                <div>
                    <h2>AI helps. People decide.</h2>
                    <ul className="trio trio--plain">
                        {PROMISES.map(([title, text]) => (
                            <li key={title}>
                                <h3>{title}</h3>
                                <p>{text}</p>
                            </li>
                        ))}
                    </ul>
                </div>
            </section>
        </PublicShell>
    );
}

function Start() {
    const { user } = useAuth();
    return (
        <div className="row row--wrap start">
            <ButtonLink to={user ? '/today' : '/login?new=1'} variant="sun" size="lg">
                {user ? 'Open app' : 'Create an account'}
            </ButtonLink>
            <ButtonLink to="/contact" size="lg">
                Ask for a demo
            </ButtonLink>
        </div>
    );
}

function Feature({
    title,
    text,
    tone,
    flip,
    children,
}: {
    title: string;
    text: string;
    tone: 'blue' | 'green' | 'sand';
    flip?: boolean;
    children: ReactNode;
}) {
    return (
        <section className={`feature ${flip ? 'feature--flip' : ''}`}>
            <div>
                <h2>{title}</h2>
                <p>{text}</p>
            </div>
            {/* A drawing of what the text says. */}
            <div className={`feature__picture feature__picture--${tone}`} aria-hidden>
                <div>{children}</div>
            </div>
        </section>
    );
}

const SKILLS = [
    ['Node.js', 89],
    ['MongoDB', 93],
    ['System design', 95],
] as const;
const TIMES = ['Tue 11:00', 'Tue 3:30', 'Wed 10:00', 'Thu 4:00'];

const HeroPicture = () => (
    <div className="hero__picture" aria-hidden>
        <div className="hero__card hero__card--wide">
            <div className="row">
                <Avatar name="Nusrat Jahan" />
                <span className="grow">
                    <strong className="block">Nusrat Jahan</strong>
                    <span>Senior Backend Engineer</span>
                </span>
                <b className="hero__score">92</b>
            </div>
            {SKILLS.map(([skill, score]) => (
                <div key={skill} className="hero__skill">
                    <span>{skill}</span>
                    <span className="hero__bar">
                        <span style={{ width: `${score}%` }} />
                    </span>
                    <b>{score}</b>
                </div>
            ))}
            <p className="hero__signs">
                Good signs: Node.js in production, leads system design. Ask about: salary.
            </p>
        </div>
        <div className="hero__card">
            <strong>Choose a time</strong>
            <div className="hero__times">
                {TIMES.map((time, index) => (
                    <span key={time} className={`fake-btn ${index === 1 ? 'fake-btn--on' : ''}`}>
                        {time}
                    </span>
                ))}
            </div>
        </div>
        <div className="hero__card hero__card--done">
            <span className="hero__tick">
                <Check size={20} />
            </span>
            <strong>Offer accepted</strong>
            <span>Starts 1 February</span>
        </div>
    </div>
);

const CareersPicture = () => (
    <div className="mini-careers" style={brandStyle('#2b3a8c')}>
        <strong>
            <svg width="28" height="28" viewBox="0 0 48 48">
                <rect width="48" height="48" rx="10" fill="#ffffff" />
                <path d="M24 7l4 13 13 4-13 4-4 13-4-13-13-4 13-4z" fill="#2b3a8c" />
            </svg>
            Work with us at Northstar
        </strong>
        {['Senior Backend Engineer', 'AI/ML Engineer', 'Product Designer'].map((role) => (
            <div key={role}>
                <b>{role}</b>
                <span>See the role</span>
            </div>
        ))}
    </div>
);

const COMPARED = [
    ['Node.js', 89, 81, 75],
    ['TypeScript', 91, 83, 77],
    ['System design', 95, 87, 81],
    ['Overall', 92, 84, 78],
] as const;

const ComparePicture = () => (
    <table className="mini-compare">
        <thead>
            <tr>
                {['Skill', 'Nusrat', 'Tanvir', 'Ayesha'].map((head) => (
                    <th key={head}>{head}</th>
                ))}
            </tr>
        </thead>
        <tbody>
            {COMPARED.map(([skill, ...scores]) => (
                <tr key={skill}>
                    <td>{skill}</td>
                    {scores.map((score) => (
                        <td key={score}>{score}</td>
                    ))}
                </tr>
            ))}
        </tbody>
    </table>
);
