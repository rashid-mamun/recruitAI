import { useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ChevronDown, Download, ListFilter, Star, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { AddCandidates, AddCandidatesButton } from '@/features/AddCandidates';
import { StageMenu } from '@/features/StageMenu';
import { PHONE, useMedia } from '@/hooks/useMedia';
import { useQueryParams } from '@/hooks/useQueryParams';
import {
    downloadCandidates,
    getCandidates,
    getJobs,
    scoreCandidate,
    updateCandidate,
} from '@/services/api';
import {
    Avatar,
    Button,
    Empty,
    Field,
    IconButton,
    Input,
    Loaded,
    OnOff,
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
import { isClosed, STAGES, stageFilter, stageLabel } from '@/utils/stages';
import type { Candidate, CandidateStatus, Job } from '@/types';

const SORTS = [
    ['', 'Best match first'],
    ['recent', 'Newest first'],
    ['-updatedAt', 'Last changed first'],
    ['name', 'Name'],
] as const;

const FILTERS = ['q', 'job', 'status', 'minScore', 'applied', 'waiting', 'sort'] as const;
type Values = Partial<Record<(typeof FILTERS)[number], string>>;

/** What the API is asked for, from what is chosen in the address or in the filter sheet. */
const toQuery = (values: Values) => ({
    search: values.q || undefined,
    jobId: values.job || undefined,
    status: values.status ? stageFilter(values.status) : undefined,
    minScore: values.minScore ? Number(values.minScore) : undefined,
    appliedDays: values.applied ? Number(values.applied) : undefined,
    waitingDays: values.waiting ? Number(values.waiting) : undefined,
    sort: values.sort || undefined,
});

const NOTHING = Object.fromEntries(FILTERS.map((key) => [key, null]));

const countPeople = (count: number) => `${count} ${count === 1 ? 'person' : 'people'}`;

export default function CandidatesPage() {
    const { canEdit } = useAuth();
    const [params, setParams] = useQueryParams();
    const [selected, setSelected] = useState<string[]>([]);
    const phone = useMedia(PHONE);
    const [selecting, setSelecting] = useState(false);
    const page = Number(params.get('page') ?? 1);
    const value = (key: string) => params.get(key) ?? '';
    const chosen: Values = Object.fromEntries(FILTERS.map((key) => [key, value(key)]));
    const filters = toQuery(chosen);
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
                inline
                actions={
                    <>
                        {canEdit && !phone && (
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
            {phone ? (
                <PhoneFilters chosen={chosen} jobs={jobs.data ?? []} onChange={setFilter} />
            ) : (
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
                    <SavedViews current={chosen} onOpen={setFilter} />
                </div>
            )}
            {(value('applied') || value('waiting')) && (
                <div className="row row--wrap gap-below">
                    {value('applied') && (
                        <OnOff on onChange={() => setFilter({ applied: null })}>
                            Applied in the last{' '}
                            {value('applied') === '1' ? '24 hours' : `${value('applied')} days`}
                        </OnOff>
                    )}
                    {value('waiting') && (
                        <OnOff on onChange={() => setFilter({ waiting: null })}>
                            {value('waiting')} days or more in one stage
                        </OnOff>
                    )}
                </div>
            )}

            <Panel flush className="people-panel">
                <Loaded query={people} rows={8}>
                    {({ data, pagination }) =>
                        data.length === 0 ? (
                            filtered ? (
                                <Empty
                                    title="Nobody matches these filters"
                                    action={
                                        <Button
                                            onClick={() =>
                                                setFilter({ ...NOTHING, sort: value('sort') })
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
                                        onDone={() => {
                                            setSelected([]);
                                            setSelecting(false);
                                        }}
                                    />
                                ) : (
                                    <div className="list-head">
                                        <p className="muted" role="status">
                                            {countPeople(pagination.total)}
                                            {phone &&
                                                `, ${SORTS.find(([key]) => key === value('sort'))?.[1].toLowerCase()}`}
                                        </p>
                                        {phone && canEdit && (
                                            <div className="row">
                                                <Button
                                                    variant="link"
                                                    busy={exportAll.isPending}
                                                    onClick={() => exportAll.mutate()}
                                                >
                                                    Export
                                                </Button>
                                                <Button
                                                    variant="link"
                                                    aria-pressed={selecting}
                                                    onClick={() => setSelecting(!selecting)}
                                                >
                                                    {selecting ? 'Cancel' : 'Select'}
                                                </Button>
                                            </div>
                                        )}
                                    </div>
                                )}
                                {phone ? (
                                    <PhoneRows
                                        people={data}
                                        role={role}
                                        selected={selecting ? selected : undefined}
                                        onSelect={setSelected}
                                    />
                                ) : (
                                    <PeopleRows
                                        people={data}
                                        role={role}
                                        selected={selected}
                                        onSelect={setSelected}
                                    />
                                )}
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

const MATCHES = [
    ['', 'Any'],
    ['70', '70 or more'],
    ['85', '85 or more'],
] as const;

/** Closed is one choice here, as it is on the board. */
const STAGE_CHOICES = [
    ...STAGES.filter((stage) => !isClosed(stage.key)).map(
        (stage) => [stage.key as string, stage.label] as const,
    ),
    ['not_interested,rejected', 'Closed'] as const,
];

/** One button on a phone. The sheet shows how many people a choice leaves before it is used. */
function PhoneFilters({
    chosen,
    jobs,
    onChange,
}: {
    chosen: Values;
    jobs: Job[];
    onChange: (changes: Record<string, string | null>) => void;
}) {
    const [draft, setDraft] = useState<Values>();
    const active = (['job', 'status', 'minScore'] as const).filter((key) => chosen[key]).length;
    const query = toQuery(draft ?? chosen);
    const count = useQuery({
        queryKey: ['candidates-count', query],
        queryFn: () => getCandidates({ ...query, limit: 1 }),
        enabled: Boolean(draft),
        placeholderData: (previous) => previous,
    });
    const set = (changes: Values) => setDraft({ ...draft, ...changes });
    const apply = (values: Values) => {
        onChange({ ...NOTHING, ...values });
        setDraft(undefined);
    };
    const total = count.data?.pagination.total;
    const stages = draft?.status ? draft.status.split(',') : [];
    const toggleStage = (keys: string[]) =>
        set({
            status: (stages.includes(keys[0])
                ? stages.filter((key) => !keys.includes(key))
                : [...stages, ...keys]
            ).join(','),
        });

    return (
        <div className="phone-filters">
            <SearchBox value={chosen.q ?? ''} onChange={(q) => onChange({ q })} />
            <Button icon={<ListFilter size={16} />} onClick={() => setDraft(chosen)}>
                Filter
                {active > 0 && (
                    <span className="badge">
                        {active}
                        <span className="sr-only"> active</span>
                    </span>
                )}
            </Button>
            {draft && (
                <Dialog title="Filter" onClose={() => setDraft(undefined)}>
                    <div className="dialog__body stack">
                        <Field label="Role">
                            <Select
                                value={draft.job ?? ''}
                                onChange={(event) => set({ job: event.target.value })}
                                options={[
                                    ['', 'All roles'],
                                    ...jobs.map((job) => [job._id, job.title] as const),
                                ]}
                            />
                        </Field>
                        <fieldset className="choices">
                            <legend>Stage</legend>
                            {STAGE_CHOICES.map(([key, label]) => {
                                const keys = key.split(',');
                                return (
                                    <button
                                        key={key}
                                        type="button"
                                        className="toggle"
                                        aria-pressed={stages.includes(keys[0])}
                                        onClick={() => toggleStage(keys)}
                                    >
                                        {label}
                                    </button>
                                );
                            })}
                        </fieldset>
                        <Choices
                            label="Match"
                            value={draft.minScore ?? ''}
                            options={MATCHES}
                            onChange={(minScore) => set({ minScore })}
                        />
                        <Choices
                            label="Order"
                            value={draft.sort ?? ''}
                            options={SORTS}
                            onChange={(sort) => set({ sort })}
                        />
                        <SavedViews current={draft} onOpen={(view) => apply(view as Values)} />
                    </div>
                    <div className="dialog__foot dialog__foot--main">
                        <Button onClick={() => apply({ q: chosen.q })}>Clear</Button>
                        <Button variant="primary" onClick={() => apply(draft)}>
                            {total == null ? 'Show people' : `Show ${countPeople(total)}`}
                        </Button>
                    </div>
                </Dialog>
            )}
        </div>
    );
}

const Choices = ({
    label,
    value,
    options,
    onChange,
}: {
    label: string;
    value: string;
    options: ReadonlyArray<readonly [value: string, label: string]>;
    onChange: (value: string) => void;
}) => (
    <fieldset className="choices">
        <legend>{label}</legend>
        {options.map(([key, text]) => (
            <button
                key={key}
                type="button"
                className="toggle"
                aria-pressed={key === value}
                onClick={() => onChange(key)}
            >
                {text}
            </button>
        ))}
    </fieldset>
);

function PhoneRows({
    people,
    role,
    selected,
    onSelect,
}: {
    people: Candidate[];
    role: (id: string) => string;
    /** Missing while nobody is being selected. */
    selected?: string[];
    onSelect: (ids: string[]) => void;
}) {
    const { canEdit } = useAuth();
    return (
        <ul className="list list--top">
            {people.map((person) => (
                <li key={person._id} className="person-row">
                    {selected ? (
                        <label className="person-row__check">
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
                    ) : (
                        <Avatar name={person.name} />
                    )}
                    <Link className="person-row__text" to={`/candidates/${person._id}`}>
                        <span className="strong">
                            {person.name}
                            {person.starred && (
                                <Star size={14} className="star" aria-label="Starred" />
                            )}
                        </span>
                        <span className="small muted">
                            {person.headline || person.currentTitle || person.email}
                        </span>
                        <span className="small muted">For: {role(person.jobId)}</span>
                    </Link>
                    <div className="person-row__end">
                        <span className="strong">
                            {person.score?.value == null ? (
                                <span className="caption">Not scored</span>
                            ) : (
                                Math.round(person.score.value)
                            )}
                        </span>
                        {canEdit ? (
                            <StageButton person={person} />
                        ) : (
                            <StagePill status={person.status} />
                        )}
                    </div>
                </li>
            ))}
        </ul>
    );
}

const StageButton = ({ person }: { person: Candidate }) => (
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
);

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
            <table className="table table--hover">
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
                                <div className="row cell-person">
                                    <Avatar name={person.name} />
                                    <div>
                                        <Link
                                            className="cell-link"
                                            to={`/candidates/${person._id}`}
                                        >
                                            {person.name}
                                        </Link>
                                        {person.starred && (
                                            <Star size={12} className="star" aria-label="Starred" />
                                        )}
                                        <span className="caption block">
                                            {person.headline || person.currentTitle || person.email}
                                        </span>
                                    </div>
                                </div>
                            </td>
                            <td className="small cell-line">{role(person.jobId)}</td>
                            <td>
                                {canEdit ? (
                                    <StageButton person={person} />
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
    current: Values;
    onOpen: (filters: Record<string, string | null>) => void;
}) {
    const chosen = Object.entries(current).filter(([, value]) => value);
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
    if (!views.length && !chosen.length) return null;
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
                    <MenuItem
                        key={view.name}
                        onSelect={() => onOpen({ ...NOTHING, ...Object.fromEntries(view.filters) })}
                    >
                        {view.name}
                    </MenuItem>
                ))}
                {views.length > 0 && <MenuLine />}
                <MenuItem disabled={!chosen.length} onSelect={() => setNaming(true)}>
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
                                { name: label, filters: chosen },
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
