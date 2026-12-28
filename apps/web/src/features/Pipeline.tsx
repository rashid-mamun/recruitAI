import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
    DndContext,
    DragOverlay,
    MeasuringStrategy,
    MouseSensor,
    pointerWithin,
    TouchSensor,
    useDraggable,
    useDroppable,
    useSensor,
    useSensors,
} from '@dnd-kit/core';
import { CalendarDays, Clock, Ellipsis, Star } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { PHONE, useMedia } from '@/hooks/useMedia';
import { useQueryParams } from '@/hooks/useQueryParams';
import { getJobCandidates } from '@/services/api';
import {
    Avatar,
    Button,
    Empty,
    IconButton,
    Loaded,
    OnOff,
    Panel,
    Score,
    SearchInput,
    StagePill,
    Toggles,
} from '@/ui';
import { soon, timeAgo } from '@/utils/dates';
import { daysInStage, isClosed, longWait, normalizeStage, STAGES } from '@/utils/stages';
import { AddCandidatesButton } from './AddCandidates';
import { CandidatePreview } from './CandidatePreview';
import { StageMenu } from './StageMenu';
import { useMoveStage } from './useMoveStage';
import type { Candidate, CandidateStatus } from '@/types';

const VIEWS = [
    ['board', 'Board'],
    ['table', 'Table'],
] as const;

/** From here a match is worth a message. The Today page uses the same number. */
const STRONG = 70;

/** Someone added moments ago whose score is still being worked out. */
const awaitingScore = (person: Candidate) =>
    !person.score && Date.now() - new Date(person.createdAt).getTime() < 2 * 60_000;

export function Pipeline({ jobId }: { jobId: string }) {
    const phone = useMedia(PHONE);
    const [params, setParams] = useQueryParams();
    const [search, setSearch] = useState('');
    const view = params.get('view') === 'table' ? 'table' : 'board';
    const openId = params.get('person');
    const onlyWaiting = params.has('waiting');
    const onlyStrong = params.has('strong');
    const people = useQuery({
        queryKey: ['job-candidates', jobId],
        queryFn: () => getJobCandidates(jobId),
        refetchInterval: (query) => (query.state.data?.some(awaitingScore) ? 4_000 : false),
    });
    const open = (person: Candidate) => setParams({ person: person._id });

    return (
        <Loaded query={people} rows={8}>
            {(all) => {
                if (all.length === 0) {
                    return (
                        <Panel>
                            <Empty
                                title="No candidates in this role yet"
                                action={<AddCandidatesButton jobId={jobId} variant="primary" />}
                            >
                                Add people from a resume or a CSV file. They are scored against the
                                requirements.
                            </Empty>
                        </Panel>
                    );
                }
                const text = search.trim().toLowerCase();
                const late = all.filter((person) => longWait(person)).length;
                const shown = all.filter(
                    (person) =>
                        (!onlyWaiting || longWait(person)) &&
                        (!onlyStrong || (person.score?.value ?? 0) >= STRONG) &&
                        `${person.name} ${person.headline} ${person.email ?? ''} ${person.skills.join(' ')}`
                            .toLowerCase()
                            .includes(text),
                );
                const opened = all.find((person) => person._id === openId);
                return (
                    <>
                        <div className="filters">
                            <SearchInput
                                label="Search in this role"
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                            />
                            {(late > 0 || onlyWaiting) && (
                                <OnOff
                                    on={onlyWaiting}
                                    icon={<Clock size={16} aria-hidden />}
                                    onChange={(on) => setParams({ waiting: on ? '1' : null })}
                                >
                                    Waiting too long: {late}
                                </OnOff>
                            )}
                            <OnOff
                                on={onlyStrong}
                                onChange={(on) => setParams({ strong: on ? '1' : null })}
                            >
                                Score {STRONG} or more
                            </OnOff>
                            {!phone && (
                                <div className="filters__end">
                                    {' '}
                                    <Toggles
                                        label="View"
                                        value={view}
                                        options={VIEWS}
                                        onChange={(next) =>
                                            setParams({ view: next === 'board' ? null : next })
                                        }
                                    />
                                </div>
                            )}
                        </div>
                        {phone ? (
                            <StageList people={shown} onOpen={open} />
                        ) : view === 'table' ? (
                            <Panel flush>
                                <PeopleTable people={shown} onOpen={open} />
                            </Panel>
                        ) : (
                            <Board people={shown} onOpen={open} />
                        )}
                        {opened && (
                            <CandidatePreview
                                person={opened}
                                onClose={() => setParams({ person: null })}
                            />
                        )}
                    </>
                );
            }}
        </Loaded>
    );
}

interface ListProps {
    people: Candidate[];
    onOpen: (person: Candidate) => void;
}

function useByStage(people: Candidate[]) {
    return useMemo(() => {
        const groups = new Map<CandidateStatus, Candidate[]>(
            STAGES.map((stage) => [stage.key, []]),
        );
        for (const person of people) groups.get(normalizeStage(person.status))?.push(person);
        for (const group of groups.values()) {
            group.sort((a, b) => (b.score?.value ?? -1) - (a.score?.value ?? -1));
        }
        return groups;
    }, [people]);
}

function Board({ people, onOpen }: ListProps) {
    const { canEdit } = useAuth();
    const move = useMoveStage();
    const groups = useByStage(people);
    const [dragging, setDragging] = useState<Candidate>();
    const [closedOpen, setClosedOpen] = useState(false);
    const column = (stage: (typeof STAGES)[number]) => (
        <Column
            key={stage.key}
            stage={stage}
            people={groups.get(stage.key)!}
            onOpen={onOpen}
            canDrag={canEdit}
        />
    );
    // A short movement or a hold starts a drag, so a click still opens the card.
    const sensors = useSensors(
        useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
        useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    );
    return (
        <DndContext
            sensors={sensors}
            // The column under the pointer counts. A card is wider than an empty column.
            collisionDetection={pointerWithin}
            // Columns change width during a drag.
            measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
            onDragStart={({ active }) =>
                setDragging(people.find((person) => person._id === active.id))
            }
            onDragCancel={() => setDragging(undefined)}
            onDragEnd={({ over }) => {
                const to = over?.id as CandidateStatus | undefined;
                if (dragging && to && to !== normalizeStage(dragging.status)) move(dragging, to);
                setDragging(undefined);
            }}
        >
            <div className="stack stack--12">
                <div className="board" tabIndex={0} role="region" aria-label="Candidates by stage">
                    {STAGES.filter((stage) => !isClosed(stage.key)).map(column)}
                </div>
                <Closed
                    groups={groups}
                    dragging={Boolean(dragging)}
                    open={closedOpen}
                    onOpen={setClosedOpen}
                >
                    {STAGES.filter((stage) => isClosed(stage.key)).map(column)}
                </Closed>
            </div>
            <DragOverlay dropAnimation={null}>
                {dragging && (
                    <div className="card card--lifted">
                        <CardText person={dragging} />
                    </div>
                )}
            </DragOverlay>
        </DndContext>
    );
}

/** People who are out. They stay folded away, and open as places to drop a card. */
function Closed({
    groups,
    dragging,
    open,
    onOpen,
    children,
}: {
    groups: Map<CandidateStatus, Candidate[]>;
    dragging: boolean;
    open: boolean;
    onOpen: (open: boolean) => void;
    children: ReactNode;
}) {
    const said = groups.get('not_interested')!.length;
    const rejected = groups.get('rejected')!.length;
    const total = said + rejected;
    return (
        <>
            <div className="closed-row">
                <h2>Closed</h2>
                <span className="caption">
                    {total === 0
                        ? 'Nobody yet'
                        : `${total} ${total === 1 ? 'person' : 'people'}: ${[
                              said && `${said} not interested`,
                              rejected && `${rejected} rejected`,
                          ]
                              .filter(Boolean)
                              .join(', ')}`}
                </span>
                {total > 0 && (
                    <Button variant="quiet" aria-expanded={open} onClick={() => onOpen(!open)}>
                        {open ? 'Hide' : 'Show'}
                    </Button>
                )}
            </div>
            {(open || dragging) && <div className="closed-drops">{children}</div>}
        </>
    );
}

const COLUMN_STEP = 40;

const STAGE_COLOURS: Partial<Record<CandidateStatus, string>> = {
    new: '#a9b5ae',
    scored: '#a9b5ae',
    contacted: '#6d9fd4',
    responded: '#e2a647',
    interested: '#e2a647',
    scheduling: '#2f6fb5',
    hired: 'var(--accent)',
};

function Column({
    stage,
    people,
    onOpen,
    canDrag,
}: {
    stage: (typeof STAGES)[number];
    people: Candidate[];
    onOpen: ListProps['onOpen'];
    canDrag: boolean;
}) {
    const { setNodeRef, isOver } = useDroppable({ id: stage.key });
    const [limit, setLimit] = useState(COLUMN_STEP);
    return (
        <section
            ref={setNodeRef}
            className={[
                'column',
                isOver && 'column--over',
                people.length === 0 && !isClosed(stage.key) && 'column--empty',
            ]
                .filter(Boolean)
                .join(' ')}
            style={{ '--stage': STAGE_COLOURS[stage.key] } as CSSProperties}
        >
            <h2 className="column__head">
                <span>{stage.label}</span> <span className="muted">{people.length}</span>
            </h2>
            <ul className="column__list">
                {people.slice(0, limit).map((person) => (
                    <Card key={person._id} person={person} onOpen={onOpen} canDrag={canDrag} />
                ))}
            </ul>
            {people.length > limit && (
                <Button size="sm" variant="quiet" onClick={() => setLimit(limit + COLUMN_STEP)}>
                    Show {Math.min(COLUMN_STEP, people.length - limit)} more
                </Button>
            )}
        </section>
    );
}

function Card({
    person,
    onOpen,
    canDrag,
}: {
    person: Candidate;
    onOpen: ListProps['onOpen'];
    canDrag: boolean;
}) {
    const { setNodeRef, listeners, isDragging } = useDraggable({
        id: person._id,
        disabled: !canDrag,
    });
    return (
        <li
            ref={setNodeRef}
            className={`card ${isDragging ? 'card--ghost' : ''}`}
            onClick={() => onOpen(person)}
            {...listeners}
        >
            <CardText person={person} button canMove={canDrag} />
        </li>
    );
}

const MoveButton = ({ person }: { person: Candidate }) => (
    <StageMenu
        person={person}
        trigger={
            <IconButton
                size="sm"
                label={`Move ${person.name}`}
                icon={<Ellipsis size={16} />}
                onClick={(event) => event.stopPropagation()}
            />
        }
    />
);

/** `button` gives keyboard users the same way in as a click on the card. */
function CardText({
    person,
    button,
    canMove,
}: {
    person: Candidate;
    button?: boolean;
    canMove?: boolean;
}) {
    const name = (
        <>
            {person.name}
            {person.starred && <Star size={12} className="star" aria-label="Starred" />}
        </>
    );
    const about = person.headline || person.currentTitle;
    return (
        <>
            <div className="card__top">
                <Avatar name={person.name} size="sm" />
                {button ? (
                    <button type="button" className="card__name">
                        {name}
                    </button>
                ) : (
                    <span className="card__name">{name}</span>
                )}
                {canMove && <MoveButton person={person} />}
            </div>
            {about && <span className="caption clamp-2">{about}</span>}
            {person.nextInterview && !isClosed(person.status) && (
                <span className="card__plan">
                    <CalendarDays size={14} aria-hidden />
                    {person.nextInterview.scheduledAt
                        ? soon(person.nextInterview.scheduledAt)
                        : 'Time not chosen'}
                </span>
            )}
            <div className="card__foot">
                <Wait person={person} />
                {awaitingScore(person) ? (
                    <span className="caption">Scoring…</span>
                ) : (
                    <Score value={person.score?.value} />
                )}
            </div>
        </>
    );
}

function Wait({ person }: { person: Candidate }) {
    const days = daysInStage(person);
    return (
        <span
            className={`card__wait ${longWait(person) ? 'card__wait--long' : ''}`}
            title="Time in this stage"
        >
            <Clock size={13} aria-hidden />
            {days < 1 ? 'Today' : `${days} ${days === 1 ? 'day' : 'days'}`}
            <span className="sr-only"> in this stage</span>
        </span>
    );
}

function StageList({ people, onOpen }: ListProps) {
    const { canEdit } = useAuth();
    const [params, setParams] = useQueryParams();
    const groups = useByStage(people);
    const filled = STAGES.find((stage) => groups.get(stage.key)!.length > 0);
    const stage = (params.get('stage') ?? filled?.key ?? 'new') as CandidateStatus;
    const shown = groups.get(stage) ?? [];
    const next = STAGES[STAGES.findIndex((item) => item.key === stage) + 1];
    const nextCount = next && groups.get(next.key)!.length;
    const chips = useRef<HTMLDivElement>(null);
    const show = (key: CandidateStatus) => setParams({ stage: key });

    useEffect(() => {
        const row = chips.current;
        const chip = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
        if (row && chip) row.scrollTo({ left: chip.offsetLeft - row.offsetLeft - 16 });
    }, [stage]);

    return (
        <div className="stack stack--12">
            <div className="stage-chips" role="group" aria-label="Stage" ref={chips}>
                {STAGES.map((item) => (
                    <button
                        key={item.key}
                        type="button"
                        className="toggle"
                        aria-pressed={item.key === stage}
                        onClick={() => show(item.key)}
                    >
                        {item.label} {groups.get(item.key)!.length}
                    </button>
                ))}
            </div>
            {shown.length === 0 ? (
                <Empty title="Nobody is at this stage" />
            ) : (
                <ul className="stack stack--8">
                    {shown.map((person) => (
                        <li key={person._id} className="card" onClick={() => onOpen(person)}>
                            <CardText person={person} button canMove={canEdit} />
                        </li>
                    ))}
                </ul>
            )}
            {next && (
                <button
                    type="button"
                    className="next-stage"
                    onClick={() => {
                        show(next.key);
                        chips.current?.scrollIntoView({ block: 'nearest' });
                    }}
                >
                    Next stage: {next.label}, {nextCount} {nextCount === 1 ? 'person' : 'people'}
                </button>
            )}
        </div>
    );
}

function PeopleTable({ people, onOpen }: ListProps) {
    const { canEdit } = useAuth();
    const sorted = useMemo(
        () => [...people].sort((a, b) => (b.score?.value ?? -1) - (a.score?.value ?? -1)),
        [people],
    );
    if (!sorted.length) return <Empty title="Nobody matches this search" />;
    return (
        <div className="table-wrap">
            <table className="table table--hover">
                <thead>
                    <tr>
                        <th scope="col">Name</th>
                        <th scope="col">Stage</th>
                        <th scope="col">Match</th>
                        <th scope="col">Location</th>
                        <th scope="col">Updated</th>
                        <th scope="col">
                            <span className="sr-only">Actions</span>
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {sorted.map((person) => (
                        <tr key={person._id}>
                            <td>
                                <div className="row cell-person">
                                    <Avatar name={person.name} />
                                    <div>
                                        <button
                                            type="button"
                                            className="card__name"
                                            onClick={() => onOpen(person)}
                                        >
                                            {person.name}
                                        </button>
                                        <span className="caption block">
                                            {person.headline || person.currentTitle}
                                        </span>
                                    </div>
                                </div>
                            </td>
                            <td>
                                <StagePill status={person.status} />
                            </td>
                            <td>
                                <Score value={person.score?.value} />
                            </td>
                            <td className="small">{person.location}</td>
                            <td className="caption">{timeAgo(person.updatedAt)}</td>
                            <td className="num">{canEdit && <MoveButton person={person} />}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
