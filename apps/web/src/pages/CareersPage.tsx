import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { CompanyShell, CompanyState } from '@/app/CompanyShell';
import { getCareersPage } from '@/services/api';
import { Empty, usePageTitle } from '@/ui';
import { JOB_TYPES } from '@/utils/jobs';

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
    const { name, about, roles } = page.data;
    return (
        <CompanyShell company={name}>
            <div className="careers stack stack--24">
                <header className="stack stack--12">
                    <h1>Work at {name}</h1>
                    {about && <p className="lead prewrap">{about}</p>}
                </header>
                <section className="stack stack--12">
                    <h2>
                        {roles.length === 1 ? '1 open role' : `${roles.length || 'No'} open roles`}
                    </h2>
                    {roles.length === 0 ? (
                        <Empty compact title="Nothing is open right now">
                            Please come back later.
                        </Empty>
                    ) : (
                        <ul className="panel list">
                            {roles.map((role) => (
                                <li key={role._id}>
                                    <Link
                                        className="list__row careers__role"
                                        to={`/careers/${slug}/${role._id}`}
                                    >
                                        <span className="grow">
                                            <span className="strong">{role.title}</span>
                                            <span className="muted block">
                                                {role.location} · {JOB_TYPES[role.type]}
                                            </span>
                                        </span>
                                        <ChevronRight size={18} aria-hidden />
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            </div>
        </CompanyShell>
    );
}
