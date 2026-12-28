import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ChevronDown, Download, Star, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { AddCandidates, AddCandidatesButton } from '@/features/AddCandidates';
import { StageMenu } from '@/features/StageMenu';
import { useQueryParams } from '@/hooks/useQueryParams';
import {
    downloadCandidates,
    getCandidates,
    getJobs,
    scoreCandidate,
    updateCandidate,
} from '@/services/api';
import {
    Button,
    Empty,
    Field,
    IconButton,
    Input,
    Loaded,
    Menu,
    MenuItem,
    MenuLine,
    Dialog,
    PageHead,
    Pages,
    Panel,
    Score,
    SearchInput,
    Select,
    StagePill,
    toast,
} from '@/ui';
import { timeAgo } from '@/utils/dates';
import { STAGES, stageFilter, stageLabel } from '@/utils/stages';
import type { Candidate, CandidateStatus } from '@/types';

const SORTS = [
    ['', 'Best match first'],
    ['recent', 'Newest first'],
    ['-updatedAt', 'Last changed first'],
    ['name', 'Name'],
] as const;

const FILTERS = ['q', 'job', 'status', 'minScore', 'sort'] as const;

export default function CandidatesPage() {
    const { canEdit } = useAuth();
    const [params, setParams] = useQueryParams();
    const [selected, setSelected] = useState<string[]>([]);
    const page = Number(params.get('page') ?? 1);
    const value = (key: string) => params.get(key) ?? '';
    const filters = {
        search: value('q') || undefined,
        jobId: value('job') || undefined,
        status: value('status') ? stageFilter(value('status')) : undefined,
        minScore: value('minScore') ? Number(value('minScore')) : undefined,
        sort: value('sort') || undefined,
    };
    const filtered = FILTERS.some((key) => key !== 'sort' && value(key));
    // Any change of filter starts again from the first page.
    const setFilter = (changes: Record<string, string | null>) => {
        setSelected([]);
        setParams({ ...changes, page: null });
    };

    const jobs = useQuery({ queryKey: ['jobs'], queryFn: () => getJobs() });
    const people = useQuery({
        queryKey: ['candidates', filters, page],
        queryFn: () => getCandidates({ ...filters, page, limit: 25 }),
        placeholderData: (previous) => previous,
    });
    const exportAll = useMutation({ mutationFn: () => downloadCandidates(filters) });
    const role = (id: string) => jobs.data?.find((job) => job._id === id)?.title ?? '';
    const stages = STAGES.map((stage) => [stage.key, stage.label] as const);
    const combined = value('status').includes(',');

    return (
        <>
            <PageHead
                title="Candidates"
                actions={
                    <>
                        {canEdit && (
                            <Button
                                icon={<Download size={16} />}
                                busy={exportAll.isPending}
                                onClick={() => exportAll.mutate()}
                            >
                                Export
                            </Button>
                        )}
                        <AddCandidatesButton variant="primary" />
                    </>
                }
            />
            <div className="filters filters--grid">
                <SearchBox value={value('q')} onChange={(q) => setFilter({ q })} />
                <Select
                    aria-label="Role"
                    value={value('job')}
                    onChange={(event) => setFilter({ job: event.target.value })}
                    options={[
                        ['', 'All roles'],
                        ...(jobs.data ?? []).map((job) => [job._id, job.title] as const),
                    ]}
                />
                <Select
                    aria-label="Stage"
                    value={value('status')}
                    onChange={(event) => setFilter({ status: event.target.value })}
                    options={[
                        ['', 'All stages'],
                        ...(combined
                            ? [
                                  [
                                      value('status'),
                                      value('status')
                                          .split(',')
                                          .map((key) => stageLabel(key as CandidateStatus))
                                          .join(' or '),
                                  ] as const,
                              ]
                            : []),
                        ...stages,
                    ]}
                />
                <Select
                    aria-label="Match score"
                    value={value('minScore')}
                    onChange={(event) => setFilter({ minScore: event.target.value })}
                    options={[
                        ['', 'Any match'],
                        ['50', '50 or more'],
                        ['70', '70 or more'],
                        ['85', '85 or more'],
                    ]}
                />
                <Select
                    aria-label="Order"
                    value={value('sort')}
                    onChange={(event) => setFilter({ sort: event.target.value })}
                    options={SORTS}
                />
                <SavedViews
                    current={FILTERS.filter((key) => value(key)).map((key) => [key, value(key)])}
                    onOpen={(view) =>
                        setFilter(
                            Object.fromEntries(
                                FILTERS.map((key) => [
                                    key,
                                    view.find(([name]) => name === key)?.[1] ?? null,
                                ]),
                            ),
                        )
                    }
                />
            </div>

            <Panel flush>
                <Loaded query={people} rows={8}>
                    {({ data, pagination }) =>
                        data.length === 0 ? (
                            filtered ? (
                                <Empty
                                    title="Nobody matches these filters"
                                    action={
                                        <Button
                                            onClick={() =>
                                                setFilter({
                                                    q: null,
                                                    job: null,
                                                    status: null,
                                                    minScore: null,
                                                })
                                            }
                                        >
                                            Clear filters
                                        </Button>
                                    }
                                />
                            ) : (
                                <Empty
                                    title="No candidates yet"
                                    action={<AddCandidatesButton variant="primary" />}
                                >
                                    Add people from a resume or a CSV file.
                                </Empty>
                            )
                        ) : (
                            <>
                                {canEdit && selected.length > 0 ? (
                                    <BulkBar
                                        ids={selected}
                                        people={data}
                                        onDone={() => setSelected([])}
                                    />
                                ) : (
                                    <p className="panel__body muted" role="status">
                                        {pagination.total}{' '}
                                        {pagination.total === 1 ? 'person' : 'people'}
                                    </p>
                                )}
                                <PeopleRows
                                    people={data}
                                    role={role}
                                    selected={selected}
                                    onSelect={setSelected}
                                />
                                <Pages
                                    page={page}
                                    totalPages={pagination.totalPages}
                                    onChange={(next) => {
                                        setSelected([]);
                                        setParams({ page: next > 1 ? String(next) : null });
                                        window.scrollTo(0, 0);
                                    }}
                                />
                            </>
                        )
                    }
                </Loaded>
            </Panel>
            {params.has('add') && canEdit && (
                <AddCandidates onClose={() => setParams({ add: null })} />
            )}
        </>
    );
}

function SearchBox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
    const [text, setText] = useState(value);
    useEffect(() => setText(value), [value]);
    useEffect(() => {
        if (text === value) return;
        const timer = setTimeout(() => onChange(text), 300);
        return () => clearTimeout(timer);
    }, [text]);
    return (
        <SearchInput
            label="Search name, title or email"
            value={text}
            onChange={(event) => setText(event.target.value)}
        />
    );
}

function PeopleRows({
    people,
    role,
    selected,
    onSelect,
}: {
    people: Candidate[];
    role: (id: string) => string;
    selected: string[];
    onSelect: (ids: string[]) => void;
}) {
    const { canEdit } = useAuth();
    const all = selected.length === people.length;
    return (
        <div className="table-wrap">
            <table className="table table--hover table--cards people">
                <thead>
                    <tr>
                        {canEdit && (
                            <th scope="col" className="cell-check">
                                <label className="check">
                                    <input
                                        type="checkbox"
                                        aria-label="Select everyone on this page"
                                        checked={all}
                                        onChange={() =>
                                            onSelect(all ? [] : people.map((item) => item._id))
                                        }
                                    />
                                </label>
                            </th>
                        )}
                        <th scope="col">Name</th>
                        <th scope="col">Role</th>
                        <th scope="col">Stage</th>
                        <th scope="col">Match</th>
                        <th scope="col">Updated</th>
                    </tr>
                </thead>
                <tbody>
                    {people.map((person) => (
                        <tr key={person._id}>
                            {canEdit && (
                                <td className="cell-check">
                                    <label className="check">
                                        <input
                                            type="checkbox"
                                            aria-label={`Select ${person.name}`}
                                            checked={selected.includes(person._id)}
                                            onChange={() =>
                                                onSelect(
                                                    selected.includes(person._id)
                                                        ? selected.filter((id) => id !== person._id)
                                                        : [...selected, person._id],
                                                )
                                            }
                                        />
                                    </label>
                                </td>
                            )}
                            <td className="cell-main">
                                <Link className="cell-link" to={`/candidates/${person._id}`}>
                                    {person.name}
                                </Link>
                                {person.starred && (
                                    <Star size={12} className="star" aria-label="Starred" />
                                )}
                                <span className="caption block">
                                    {person.headline || person.currentTitle || person.email}
                                </span>
                            </td>
                            <td className="small cell-line">{role(person.jobId)}</td>
                            <td>
                                {canEdit ? (
                                    <StageMenu
                                        person={person}
                                        trigger={
                                            <button
                                                type="button"
                                                className="stage-btn"
                                                aria-label={`Stage of ${person.name}: ${stageLabel(person.status)}. Change`}
                                            >
                                                <StagePill status={person.status} />
                                                <ChevronDown size={14} aria-hidden />
                                            </button>
                                        }
                                    />
                                ) : (
                                    <StagePill status={person.status} />
                                )}
                            </td>
                            <td>
                                <Score value={person.score?.value} />
                            </td>
                            <td className="caption cell-wide">{timeAgo(person.updatedAt)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

/** Do the same thing to several people, and say how many it worked for. */
function BulkBar({
    ids,
    people,
    onDone,
}: {
    ids: string[];
    people: Candidate[];
    onDone: () => void;
}) {
    const run = useMutation({
        mutationFn: async ({ each }: { each: (id: string) => Promise<unknown>; done: string }) => {
            const results = await Promise.allSettled(ids.map(each));
            const failed = results.filter((result) => result.status === 'rejected').length;
            if (failed === ids.length) throw (results[0] as PromiseRejectedResult).reason;
            return { failed, worked: ids.length - failed };
        },
        onSuccess: ({ failed, worked }, { done }) => {
            toast.success(
                `${worked} ${worked === 1 ? 'person' : 'people'} ${done}.` +
                    (failed ? ` ${failed} could not be changed.` : ''),
            );
            onDone();
        },
    });
    const starred = ids.every((id) => people.find((person) => person._id === id)?.starred);
    return (
        <div className="bulk" role="region" aria-label="Actions for selected people">
            <span className="strong">{ids.length} selected</span>
            <Menu
                align="start"
                trigger={
                    <Button size="sm" busy={run.isPending}>
                        Move to <ChevronDown size={14} aria-hidden />
                    </Button>
                }
            >
                {STAGES.map((stage) => (
                    <MenuItem
                        key={stage.key}
                        onSelect={() =>
                            run.mutate({
                                each: (id) => updateCandidate(id, { status: stage.key }),
                                done: `moved to ${stage.label}`,
                            })
                        }
                    >
                        {stage.label}
                    </MenuItem>
                ))}
            </Menu>
            <Button
                size="sm"
                disabled={run.isPending}
                onClick={() => run.mutate({ each: scoreCandidate, done: 'being scored' })}
            >
                Score
            </Button>
            <Button
                size="sm"
                disabled={run.isPending}
                onClick={() =>
                    run.mutate({
                        each: (id) => updateCandidate(id, { starred: !starred }),
                        done: starred ? 'unstarred' : 'starred',
                    })
                }
            >
                {starred ? 'Remove star' : 'Star'}
            </Button>
            <IconButton size="sm" label="Clear selection" icon={<X size={16} />} onClick={onDone} />
        </div>
    );
}

type View = { name: string; filters: Array<[string, string]> };
const VIEWS_KEY = 'recruitai-candidate-views';

/** Filters people come back to. Kept in this browser. */
function SavedViews({
    current,
    onOpen,
}: {
    current: Array<[string, string]>;
    onOpen: (filters: Array<[string, string]>) => void;
}) {
    const [views, setViews] = useState<View[]>(() => {
        try {
            return JSON.parse(localStorage.getItem(VIEWS_KEY) ?? '[]');
        } catch {
            return [];
        }
    });
    const [naming, setNaming] = useState(false);
    const [name, setName] = useState('');
    const save = (next: View[]) => {
        setViews(next);
        localStorage.setItem(VIEWS_KEY, JSON.stringify(next));
    };
    if (!views.length && !current.length) return null;
    return (
        <>
            <Menu
                trigger={
                    <Button>
                        Saved views <ChevronDown size={14} aria-hidden />
                    </Button>
                }
            >
                {views.map((view) => (
                    <MenuItem key={view.name} onSelect={() => onOpen(view.filters)}>
                        {view.name}
                    </MenuItem>
                ))}
                {views.length > 0 && <MenuLine />}
                <MenuItem disabled={!current.length} onSelect={() => setNaming(true)}>
                    Save these filters…
                </MenuItem>
                {views.map((view) => (
                    <MenuItem
                        key={view.name}
                        danger
                        onSelect={() => save(views.filter((item) => item !== view))}
                    >
                        Delete “{view.name}”
                    </MenuItem>
                ))}
            </Menu>
            {naming && (
                <Dialog title="Save these filters" onClose={() => setNaming(false)}>
                    <form
                        onSubmit={(event) => {
                            event.preventDefault();
                            const label = name.trim();
                            if (!label) return;
                            save([
                                ...views.filter((view) => view.name !== label),
                                { name: label, filters: current },
                            ]);
                            setNaming(false);
                            setName('');
                            toast.success('View saved in this browser.');
                        }}
                    >
                        <div className="dialog__body">
                            <Field label="Name">
                                <Input
                                    value={name}
                                    onChange={(event) => setName(event.target.value)}
                                    placeholder="Strong backend matches"
                                />
                            </Field>
                        </div>
                        <div className="dialog__foot">
                            <Button type="submit" variant="primary" disabled={!name.trim()}>
                                Save
                            </Button>
                        </div>
                    </form>
                </Dialog>
            )}
        </>
    );
}
