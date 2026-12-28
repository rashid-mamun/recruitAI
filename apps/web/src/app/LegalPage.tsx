import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { usePageTitle } from '@/ui';
import { PublicShell } from './PublicShell';

export interface LegalSection {
    id: string;
    title: string;
    content: ReactNode;
}

export function LegalPage({
    title,
    summary,
    sections,
}: {
    title: string;
    summary: string;
    sections: LegalSection[];
}) {
    usePageTitle(title);
    return (
        <PublicShell>
            <div className="legal">
                <header className="stack stack--8">
                    <h1>{title}</h1>
                    <p className="lead">{summary}</p>
                    <p className="caption">In effect since 23 August 2026</p>
                </header>
                <nav aria-label="On this page" className="legal__contents">
                    <h2>On this page</h2>
                    <ol>
                        {sections.map((section) => (
                            <li key={section.id}>
                                <a href={`#${section.id}`}>{section.title}</a>
                            </li>
                        ))}
                    </ol>
                </nav>
                <article className="legal__text">
                    {sections.map((section, index) => (
                        <section id={section.id} key={section.id}>
                            <h2>
                                {index + 1}. {section.title}
                            </h2>
                            {section.content}
                        </section>
                    ))}
                    <p>
                        Questions? <Link to="/contact">Contact us</Link>.
                    </p>
                </article>
            </div>
        </PublicShell>
    );
}
