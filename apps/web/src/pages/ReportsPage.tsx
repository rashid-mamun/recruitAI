import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Download } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useQueryParams } from '@/hooks/useQueryParams';
import { downloadAnalytics, getAnalytics, getJobs, getStageReport } from '@/services/api';
import {
    Button,
    Empty,
    Field,
    Input,
    Loaded,
    PageHead,
    Panel,
    Score,
    Select,
    StagePill,
} from '@/ui';
import { sourceLabel } from '@/utils/sources';
import type { HiringAnalytics } from '@/types';

/** Reached this stage or went past it, so each bar can only be shorter than the one above. */
const STEPS: ReadonlyArray<readonly [label: string, from: string[]]> = [
    ['Added', []],
    [
        'Contacted',
        ['contacted', 'responded', 'interested', 'not_interested', 'scheduling', 'hired'],
    ],
    ['Replied', ['responded', 'interested', 'not_interested', 'scheduling', 'hired']],
    ['Interested', ['interested', 'scheduling', 'hired']],
    ['Interviewing', ['scheduling', 'hired']],
    ['Hired', ['hired']],
];

const DECISIONS: Record<string, string> = {
    shortlist: 'Shortlisted',
    hold: 'On hold',
    offer: 'Offers',
    hired: 'Hired',
    reject: 'Rejected',
};

export default function ReportsPage() {
    const { canEdit } = useAuth();
    const [params, setParams] = useQueryParams();
    const value = (key: string) => params.get(key) ?? '';
    const filters = {
        jobId: value('job') || undefined,
        // The chosen days are whole days where the person is.
        from: value('from') ? new Date(`${value('from')}T00:00`).toISOString() : undefined,
        to: value('to') ? new Date(`${value('to')}T23:59:59.999`).toISOString() : undefined,
    };
    const jobs = useQuery({ queryKey: ['jobs'], queryFn: () => getJobs() });
    const report = useQuery({
        queryKey: ['analytics', filters],
        queryFn: () => getAnalytics(filters),
    });
    const download = useMutation({ mutationFn: () => downloadAnalytics(filters) });

    return (
        <>
            <PageHead
                title="Reports"
                inline
                actions={
                    canEdit && (
                        <Button
                            icon={<Download size={16} />}
                            busy={download.isPending}
                            onClick={() => download.mutate()}
                        >
                            <span className="icon-on-phone">Export CSV</span>
                        </Button>
                    )
                }
            >
                <p>About the people added, and interviews held, in the days you choose.</p>
            </PageHead>
            <div className="filters filters--grid">
                <Field label="Role">
                    <Select
                        value={value('job')}
                        onChange={(event) => setParams({ job: event.target.value })}
                        options={[
                            ['', 'All roles'],
                            ...(jobs.data ?? []).map((job) => [job._id, job.title] as const),
                        ]}
                    />
                </Field>
                <Field label="From">
                    <Input
                        type="date"
                        value={value('from')}
                        max={value('to') || undefined}
                        onChange={(event) => setParams({ from: event.target.value })}
                    />
                </Field>
                <Field label="To">
                    <Input
                        type="date"
                        value={value('to')}
                        min={value('from') || undefined}
                        onChange={(event) => setParams({ to: event.target.value })}
                    />
                </Field>
            </div>
            <Loaded query={report}>
                {(data) =>
                    data.totals.candidates === 0 ? (
                        <Panel>
                            <Empty title="Nobody was added in this period">
                                Choose other dates or another role.
                            </Empty>
                        </Panel>
                    ) : (
                        <Report data={data} />
                    )
                }
            </Loaded>
            <Waiting jobId={filters.jobId} />
        </>
    );
}

const days = (value: number | null) =>
    value === null ? 'Not known yet' : `${value} ${value === 1 ? 'day' : 'days'}`;

function Waiting({ jobId }: { jobId?: string }) {
    const stages = useQuery({
        queryKey: ['analytics', 'stages', jobId],
        queryFn: () => getStageReport(jobId),
    });
    return (
        <Panel title="Where people wait now" className="gap-above-lg" flush>
            <Loaded query={stages}>
                {(rows) =>
                    rows.every((row) => row.people === 0) ? (
                        <Empty compact title="Nobody is waiting" />
                    ) : (
                        <div className="table-wrap">
                            <table className="table table--cards waiting">
                                <thead>
                                    <tr>
                                        <th scope="col">Stage</th>
                                        <th scope="col" className="num">
                                            People
                                        </th>
                                        <th scope="col" className="num">
                                            Average wait
                                        </th>
                                        <th scope="col" className="num">
                                            Usually takes
                                        </th>
                                        <th scope="col">Waiting longest</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows
                                        .filter((row) => row.people > 0)
                                        .map((row) => (
                                            <tr key={row.status}>
                                                <td className="cell-main">
                                                    <StagePill status={row.status} />
                                                </td>
                                                <td className="num" data-label="People">
                                                    {row.people}
                                                </td>
                                                <td className="num" data-label="Average wait">
                                                    {days(row.averageDays)}
                                                </td>
                                                <td className="num" data-label="Usually takes">
                                                    {days(row.averageDaysToMove)}
                                                </td>
                                                <td className="cell-wide">
                                                    {row.longest && (
                                                        <>
                                                            <Link
                                                                to={`/candidates/${row.longest.candidateId}`}
                                                            >
                                                                {row.longest.name}
                                                            </Link>
                                                            , {days(row.longest.days)}
                                                        </>
                                                    )}
                                                </td>
                                            </tr>
                                        ))}
                                </tbody>
                            </table>
                        </div>
                    )
                }
            </Loaded>
        </Panel>
    );
}

function Report({ data }: { data: HiringAnalytics }) {
    const steps = STEPS.map(([label, from]) => ({
        label,
        count: from.length
            ? from.reduce((sum, key) => sum + (data.funnel[key] ?? 0), 0)
            : data.totals.candidates,
    }));
    const facts = [
        ['Reply rate', `${data.responseRate}%`, 'of people contacted'],
        [
            'Interviews held',
            `${data.interviewCompletionRate}%`,
            `of ${data.totals.interviews} planned`,
        ],
        ['Average scorecard', data.averageScore, 'out of 100'],
        [
            'Time to shortlist',
            data.timeToShortlistHours == null
                ? null
                : data.timeToShortlistHours < 1
                  ? '< 1 h'
                  : data.timeToShortlistHours < 48
                    ? `${data.timeToShortlistHours} h`
                    : `${Math.round(data.timeToShortlistHours / 24)} days`,
            'from being added',
        ],
    ] as const;
    const decisions = Object.entries(DECISIONS).filter(([key]) => data.decisionCounts[key]);

    return (
        <div className="stack">
            <ul className="figures">
                {facts.map(([label, figure, detail]) => (
                    <li key={label}>
                        <span className={`figures__item ${figure ? '' : 'figures__item--none'}`}>
                            <span className="figures__value">{figure || '–'}</span>
                            <span>
                                <span className="strong block">{label}</span>
                                <span className="caption">{figure ? detail : 'None yet'}</span>
                            </span>
                        </span>
                    </li>
                ))}
            </ul>
            <Panel title="Where people drop off">
                <ol className="funnel">
                    {steps.map((step, index) => {
                        const before = steps[index - 1]?.count;
                        return (
                            <li key={step.label}>
                                <span>{step.label}</span>
                                <span className="funnel__track">
                                    {step.count > 0 && (
                                        <span
                                            className="funnel__bar"
                                            style={{
                                                width: `${(step.count / data.totals.candidates) * 100}%`,
                                            }}
                                        />
                                    )}
                                </span>
                                <span className="strong num">{step.count}</span>
                                <span className="caption num">
                                    {before ? `${Math.round((step.count / before) * 100)}%` : ''}
                                    {before ? (
                                        <span className="sr-only"> of the step above</span>
                                    ) : null}
                                </span>
                            </li>
                        );
                    })}
                </ol>
                <p className="caption gap-above">
                    The percentage is how many of the step above went on.
                </p>
            </Panel>
            <div className="split split--even">
                <Panel title="Sources" flush>
                    <div className="table-wrap">
                        <table className="table">
                            <thead>
                                <tr>
                                    <th scope="col">Source</th>
                                    <th scope="col" className="num">
                                        People
                                    </th>
                                    <th scope="col" className="num">
                                        Average match
                                    </th>
                                    <th scope="col" className="num">
                                        Hired
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {data.sourceQuality.map((item) => (
                                    <tr key={item.source}>
                                        <td>{sourceLabel(item.source)}</td>
                                        <td className="num">{item.candidates}</td>
                                        <td className="num">
                                            {item.averageScore ? (
                                                <Score value={item.averageScore} />
                                            ) : (
                                                <span className="caption">None</span>
                                            )}
                                        </td>
                                        <td className="num">{item.hired}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </Panel>
                <Panel title="Scorecards and decisions">
                    <div className="stack">
                        <Spread
                            title="Scorecard results"
                            rows={data.scoreDistribution.map((item) => [
                                item.range.replace('-', ' to '),
                                item.count,
                            ])}
                        />
                        {decisions.length > 0 && (
                            <Spread
                                title="Decisions"
                                rows={decisions.map(([key, label]) => [
                                    label,
                                    data.decisionCounts[key],
                                ])}
                            />
                        )}
                    </div>
                </Panel>
            </div>
        </div>
    );
}

function Spread({ title, rows }: { title: string; rows: Array<[string, number]> }) {
    const most = Math.max(1, ...rows.map(([, count]) => count));
    return (
        <section className="stack stack--8">
            <h3>{title}</h3>
            <ul className="funnel funnel--short">
                {rows.map(([label, count]) => (
                    <li key={label}>
                        <span>{label}</span>
                        <span className="funnel__track">
                            {count > 0 && (
                                <span
                                    className="funnel__bar"
                                    style={{ width: `${(count / most) * 100}%` }}
                                />
                            )}
                        </span>
                        <span className="strong num">{count}</span>
                    </li>
                ))}
            </ul>
        </section>
    );
}
