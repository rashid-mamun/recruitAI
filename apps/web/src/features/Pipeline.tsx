import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
    DndContext,
    DragOverlay,
    MouseSensor,
    TouchSensor,
    useDraggable,
    useDroppable,
    useSensor,
    useSensors,
} from '@dnd-kit/core';
import { Ellipsis, Star } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { PHONE, useMedia } from '@/hooks/useMedia';
import { useQueryParams } from '@/hooks/useQueryParams';
import { getJobCandidates } from '@/services/api';
import {
    Button,
    Empty,
    IconButton,
    Loaded,
    Panel,
    Score,
    SearchInput,
    Select,
    StagePill,
    Toggles,
} from '@/ui';
import { timeAgo } from '@/utils/dates';
import { normalizeStage, STAGES, longWait } from '@/utils/stages';
import { AddCandidatesButton } from './AddCandidates';
import { CandidatePreview } from './CandidatePreview';
import { StageMenu } from './StageMenu';
import { useMoveStage } from './useMoveStage';
import type { Candidate, CandidateStatus } from '@/types';

const VIEWS = [
    ['board', 'Board'],
    ['table', 'Table'],
] as const;

/** Someone added moments ago whose score is still being worked out. */
const awaitingScore = (person: Candidate) =>
    !person.score && Date.now() - new Date(person.createdAt).getTime() < 2 * 60_000;

export function Pipeline({ jobId }: { jobId: string }) {
    const phone = useMedia(PHONE);
    const [params, setParams] = useQueryParams();
    const [search, setSearch] = useState('');
    const view = params.get('view') === 'table' ? 'table' : 'board';
    const openId = params.get('person');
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
                const shown = all.filter((person) =>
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
                            {!phone && (
                                <Toggles
                                    label="View"
                                    value={view}
                                    options={VIEWS}
                                    onChange={(next) =>
                                        setParams({ view: next === 'board' ? null : next })
                                    }
                                />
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
    // A short movement or a hold starts a drag, so a click still opens the card.
    const sensors = useSensors(
        useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
        useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    );
    return (
        <DndContext
            sensors={sensors}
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
            <div className="board" tabIndex={0} role="region" aria-label="Candidates by stage">
                {STAGES.map((stage) => (
                    <Column
                        key={stage.key}
                        stage={stage}
                        people={groups.get(stage.key)!}
                        onOpen={onOpen}
                        canDrag={canEdit}
                    />
                ))}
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

const COLUMN_STEP = 40;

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
        <section ref={setNodeRef} className={`column ${isOver ? 'column--over' : ''}`}>
            <h2 className="column__head">
                {stage.label} <span className="count">{people.length}</span>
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
            <CardText person={person} button />
            {canDrag && <MoveButton person={person} />}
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
function CardText({ person, button }: { person: Candidate; button?: boolean }) {
    const name = (
        <>
            {person.name}
            {person.starred && <Star size={12} className="star" aria-label="Starred" />}
        </>
    );
    return (
        <div className="grow stack stack--4">
            {button ? (
                <button type="button" className="card__name">
                    {name}
                </button>
            ) : (
                <span className="card__name">{name}</span>
            )}
            <span className="caption clamp-2">{person.headline || person.currentTitle}</span>
            <span className="row caption">
                {awaitingScore(person) ? 'Scoring…' : <Score value={person.score?.value} />}
                {longWait(person) && <span>{longWait(person)} days here</span>}
            </span>
        </div>
    );
}

function StageList({ people, onOpen }: ListProps) {
    const { canEdit } = useAuth();
    const [params, setParams] = useQueryParams();
    const groups = useByStage(people);
    const filled = STAGES.find((stage) => groups.get(stage.key)!.length > 0);
    const stage = (params.get('stage') ?? filled?.key ?? 'new') as CandidateStatus;
    const shown = groups.get(stage) ?? [];
    return (
        <div className="stack stack--12">
            <Select
                aria-label="Stage"
                value={stage}
                onChange={(event) => setParams({ stage: event.target.value })}
                options={STAGES.map((item) => [
                    item.key,
                    `${item.label} (${groups.get(item.key)!.length})`,
                ])}
            />
            {shown.length === 0 ? (
                <Empty title="Nobody is at this stage" />
            ) : (
                <ul className="stack stack--8">
                    {shown.map((person) => (
                        <li key={person._id} className="card" onClick={() => onOpen(person)}>
                            <CardText person={person} button />
                            {canEdit && <MoveButton person={person} />}
                        </li>
                    ))}
                </ul>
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
