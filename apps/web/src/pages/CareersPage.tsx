import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { Calendar, FileText, Mail, MapPin } from 'lucide-react';
import { CompanyShell, CompanyState } from '@/app/CompanyShell';
import { CompanyLogo } from '@/features/CompanyLogo';
import { getCareersPage } from '@/services/api';
import type { CareersInfo } from '@/types';
import { Empty, usePageTitle } from '@/ui';
import { JOB_TYPES } from '@/utils/jobs';

const STEPS = [
    [FileText, 'Your resume reaches the team', 'The team can see it with your message.'],
    [Calendar, 'You may get a link to choose a time', 'Pick the interview time that suits you.'],
    [Mail, 'You may get an offer link', 'Read it and answer online.'],
] as const;

export default function CareersPage() {
    const { slug = '' } = useParams();
    const page = useQuery({ queryKey: ['careers', slug], queryFn: () => getCareersPage(slug) });
    usePageTitle(page.data && `Jobs at ${page.data.name}`);
    if (!page.data) {
        return (
            <CompanyShell>
                <CompanyState
                    error={page.error}
                    gone={{
                        title: 'This careers page does not exist',
                        text: 'Check the address, or ask the company for a new link.',
                    }}
                    onRetry={() => void page.refetch()}
                />
            </CompanyShell>
        );
    }
    const { name, brand, roles, showSteps } = page.data;
    return (
        <CompanyShell company={name} brand={brand} top={<Welcome page={page.data} />}>
            <section id="roles" className="open-roles">
                <h2>Open roles</h2>
                {roles.length === 0 ? (
                    <Empty compact title="Nothing is open right now">
                        Please come back later.
                    </Empty>
                ) : (
                    <ul>
                        {roles.map((role) => (
                            <li key={role._id}>
                                <Link className="open-role" to={`/careers/${slug}/${role._id}`}>
                                    <span className="open-role__title">
                                        <strong>{role.title}</strong>
                                        <span>{JOB_TYPES[role.type]}</span>
                                    </span>
                                    <span className="open-role__place">
                                        <MapPin size={16} aria-hidden />
                                        {role.location}
                                    </span>
                                    <span className="btn btn--primary">See the role</span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
            {showSteps && roles.length > 0 && (
                <section className="after">
                    <div>
                        <h2>What happens after you apply</h2>
                        <ol>
                            {STEPS.map(([Icon, title, text]) => (
                                <li key={title}>
                                    <Icon size={24} aria-hidden />
                                    <div>
                                        <h3>{title}</h3>
                                        <p>{text}</p>
                                    </div>
                                </li>
                            ))}
                        </ol>
                    </div>
                </section>
            )}
        </CompanyShell>
    );
}

function Welcome({ page }: { page: CareersInfo }) {
    const { name, headline, about, brand, roles } = page;
    return (
        <div className="welcome">
            <div className="welcome__text">
                <h1>{headline || `Work at ${name}`}</h1>
                {about && <p className="prewrap">{about}</p>}
                {roles.length > 0 && (
                    <a className="btn btn--on-brand btn--lg" href="#roles">
                        See {roles.length} open {roles.length === 1 ? 'role' : 'roles'}
                    </a>
                )}
            </div>
            <div className="welcome__logo" aria-hidden>
                <CompanyLogo name={name} logo={brand.logo} large />
            </div>
        </div>
    );
}
