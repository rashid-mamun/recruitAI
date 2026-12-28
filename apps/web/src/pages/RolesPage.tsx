import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { RoleForm } from '@/features/RoleForm';
import { RoleMenu } from '@/features/RoleMenu';
import { useQueryParams } from '@/hooks/useQueryParams';
import { getJobs, restoreJob } from '@/services/api';
import { Button, Empty, Loaded, PageHead, Panel, Pill, SearchInput, Toggles, toast } from '@/ui';
import { timeAgo } from '@/utils/dates';
import type { Job } from '@/types';

const VIEWS = [
    ['active', 'Active'],
    ['paused', 'Paused and closed'],
    ['archived', 'Archived'],
] as const;
type View = (typeof VIEWS)[number][0];

const COUNTS = [
    ['new', 'New'],
    ['contacted', 'Contacted'],
    ['replied', 'Replied'],
    ['scheduling', 'Interviewing'],
    ['hired', 'Hired'],
] as const;

export default function RolesPage() {
    const { canEdit } = useAuth();
    const navigate = useNavigate();
    const [params, setParams] = useQueryParams();
    const view = (params.get('view') ?? 'active') as View;
    const search = params.get('q') ?? '';
    const archived = view === 'archived';
    const jobs = useQuery({
        queryKey: archived ? ['jobs', 'archived'] : ['jobs'],
        queryFn: () => getJobs(archived),
    });
    const newRole = canEdit && (
        <Button variant="primary" icon={<Plus size={16} />} onClick={() => setParams({ new: '1' })}>
            New role
        </Button>
    );

    return (
        <>
            <PageHead title="Roles" actions={newRole} />
            <div className="filters">
                <SearchInput
                    label="Search roles"
                    value={search}
                    onChange={(event) => setParams({ q: event.target.value })}
                />
                <Toggles
                    label="Show roles"
                    value={view}
                    options={VIEWS}
                    onChange={(next) => setParams({ view: next === 'active' ? null : next })}
                />
            </div>
            <Panel flush>
                <Loaded query={jobs}>
                    {(all) => {
                        const inView = archived
                            ? all
                            : all.filter(
                                  (job) => (job.status === 'active') === (view === 'active'),
                              );
                        const shown = inView.filter((job) =>
                            `${job.title} ${job.location}`
                                .toLowerCase()
                                .includes(search.trim().toLowerCase()),
                        );
                        if (shown.length > 0) return <RoleTable jobs={shown} archived={archived} />;
                        if (search) {
                            return (
                                <Empty
                                    title="No roles match"
                                    action={
                                        <Button onClick={() => setParams({ q: null })}>
                                            Clear search
                                        </Button>
                                    }
                                />
                            );
                        }
                        if (view !== 'active') {
                            return (
                                <Empty
                                    title={
                                        archived ? 'No archived roles' : 'No paused or closed roles'
                                    }
                                />
                            );
                        }
                        return (
                            <Empty title="No active roles" action={newRole}>
                                Create a role to start adding and scoring candidates.
                            </Empty>
                        );
                    }}
                </Loaded>
            </Panel>
            {params.has('new') && canEdit && (
                <RoleForm
                    onClose={() => setParams({ new: null })}
                    onSaved={(job) => navigate(`/jobs/${job._id}`)}
                />
            )}
        </>
    );
}

function RoleTable({ jobs, archived }: { jobs: Job[]; archived: boolean }) {
    const { canEdit } = useAuth();
    return (
        <div className="table-wrap">
            <table className="table table--hover table--cards roles">
                <thead>
                    <tr>
                        <th scope="col">Role</th>
                        {COUNTS.map(([key, label]) => (
                            <th key={key} scope="col" className="num">
                                {label}
                            </th>
                        ))}
                        <th scope="col">Updated</th>
                        <th scope="col">
                            <span className="sr-only">Actions</span>
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {jobs.map((job) => (
                        <tr key={job._id}>
                            <td className="cell-main">
                                {archived ? (
                                    <span className="strong">{job.title}</span>
                                ) : (
                                    <Link className="cell-link" to={`/jobs/${job._id}`}>
                                        {job.title}
                                    </Link>
                                )}
                                <span className="caption block">
                                    {job.location} · {job.candidateCount ?? 0}{' '}
                                    {job.candidateCount === 1 ? 'candidate' : 'candidates'}{' '}
                                    {!archived && job.status !== 'active' && (
                                        <Pill>{job.status === 'paused' ? 'Paused' : 'Closed'}</Pill>
                                    )}
                                </span>
                            </td>
                            {COUNTS.map(([key, label]) => (
                                <td key={key} className="num" data-label={label}>
                                    {job.stats?.[key] ?? 0}
                                </td>
                            ))}
                            <td className="caption cell-wide">{timeAgo(job.updatedAt)}</td>
                            <td className="num cell-action">
                                {canEdit &&
                                    (archived ? <Restore job={job} /> : <RoleMenu job={job} />)}
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

function Restore({ job }: { job: Job }) {
    const restore = useMutation({
        mutationFn: () => restoreJob(job._id),
        onSuccess: () => toast.success(`${job.title} is back in your roles.`),
    });
    return (
        <Button size="sm" busy={restore.isPending} onClick={() => restore.mutate()}>
            Restore
        </Button>
    );
}
