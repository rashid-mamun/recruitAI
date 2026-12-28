import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import {
    ChevronDown,
    Download,
    Ellipsis,
    FileText,
    Merge,
    Pencil,
    Plus,
    Star,
    Trash2,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Conversation, RejectionReminder } from '@/features/Conversation';
import { EditCandidate } from '@/features/EditCandidate';
import { InterviewForm } from '@/features/InterviewForm';
import { InterviewRow } from '@/features/InterviewRow';
import { Match } from '@/features/Match';
import { NextStep } from '@/features/NextStep';
import { Offers } from '@/features/Offers';
import { Resume } from '@/features/Resume';
import { StageMenu } from '@/features/StageMenu';
import { StageTrack } from '@/features/StageTrack';
import { TeamNotes } from '@/features/TeamNotes';
import { Timeline } from '@/features/Timeline';
import { useMedia } from '@/hooks/useMedia';
import { useTab } from '@/hooks/useQueryParams';
import {
    deleteCandidate,
    downloadCandidateData,
    downloadReport,
    getCandidate,
    getDuplicates,
    getInterviews,
    getJob,
    getReports,
    getTimeline,
    mergeCandidate,
    updateCandidate,
} from '@/services/api';
import {
    Avatar,
    Button,
    Dialog,
    Empty,
    Field,
    IconButton,
    Loaded,
    Menu,
    MenuItem,
    MenuLine,
    PageHead,
    Panel,
    Tabs,
    TagInput,
    Textarea,
    toast,
    useConfirm,
} from '@/ui';
import { shortDate } from '@/utils/dates';
import { sourceLabel } from '@/utils/sources';
import { stageLabel } from '@/utils/stages';
import type { Candidate } from '@/types';

const ALL_TABS = ['summary', 'conversation', 'interviews', 'offer', 'notes'] as const;
type TabKey = (typeof ALL_TABS)[number];
const TAB_LABELS: Record<TabKey, string> = {
    summary: 'Overview',
    conversation: 'Conversation',
    interviews: 'Interviews',
    offer: 'Offer',
    notes: 'Notes',
};

const useTimeline = (id: string) =>
    useQuery({ queryKey: ['timeline', id], queryFn: () => getTimeline(id) });

export default function CandidatePage() {
    const { candidateId = '' } = useParams();
    const person = useQuery({
        queryKey: ['candidate', candidateId],
        queryFn: () => getCandidate(candidateId),
    });
    return <Loaded query={person}>{(data) => <Profile key={data._id} person={data} />}</Loaded>;
}

function Profile({ person }: { person: Candidate }) {
    const { canEdit, isInterviewer } = useAuth();
    const wide = useMedia('(min-width: 1180px)');
    const keys: TabKey[] = [
        'summary',
        ...(isInterviewer ? [] : ['conversation' as const]),
        'interviews',
        ...(canEdit ? ['offer' as const] : []),
        'notes',
    ];
    const [tab, setTab] = useTab(keys);
    const tabs = useRef<HTMLDivElement>(null);
    /** From a button above the tabs, so the tab has to come into view. */
    const openTab = (next: TabKey) => {
        setTab(next);
        tabs.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    const job = useQuery({
        queryKey: ['job', person.jobId],
        queryFn: () => getJob(person.jobId),
    });
    const star = useMutation({
        mutationFn: () => updateCandidate(person._id, { starred: !person.starred }),
    });
    const timeline = useTimeline(person._id);
    const about = [person.headline || person.currentTitle, person.location].filter(Boolean);
    const aside = <Aside person={person} />;

    return (
        <>
            <PageHead
                documentTitle={person.name}
                title={
                    <span className="person-head">
                        <Avatar name={person.name} size="lg" />
                        <span className="grow">
                            <span className="row">
                                <span>{person.name}</span>
                                {canEdit ? (
                                    <IconButton
                                        label={person.starred ? 'Remove star' : 'Star'}
                                        aria-pressed={Boolean(person.starred)}
                                        icon={
                                            <Star
                                                size={20}
                                                className={person.starred ? 'star' : ''}
                                            />
                                        }
                                        onClick={() => star.mutate()}
                                    />
                                ) : (
                                    person.starred && (
                                        <Star size={18} className="star" aria-label="Starred" />
                                    )
                                )}
                            </span>
                            {about.length > 0 && (
                                <span className="person-head__about">{about.join('. ')}</span>
                            )}
                        </span>
                    </span>
                }
                back={
                    isInterviewer
                        ? { to: '/interviews', label: 'Interviews' }
                        : { to: `/jobs/${person.jobId}`, label: job.data?.title ?? 'Role' }
                }
                inline
                actions={canEdit && <Actions person={person} onTab={setTab} />}
            />
            <StageTrack person={person} timeline={timeline.data} canMove={canEdit} />
            {canEdit && timeline.data && (
                <NextStep person={person} timeline={timeline.data} onTab={openTab} />
            )}
            <div className={wide ? 'profile' : ''}>
                <div ref={tabs} className="profile__main">
                    {canEdit && person.status === 'rejected' && (
                        <RejectionReminder person={person} />
                    )}
                    <Tabs
                        label="Candidate"
                        value={tab}
                        onChange={setTab}
                        tabs={keys.map((key) => [key, TAB_LABELS[key]] as const)}
                    >
                        {tab === 'summary' && (
                            <div className="stack stack--20">
                                <Overview person={person} />
                                {!wide && aside}
                            </div>
                        )}
                        {tab === 'conversation' && <Conversation person={person} />}
                        {tab === 'interviews' && <Interviews person={person} />}
                        {tab === 'offer' && <Offers person={person} />}
                        {tab === 'notes' && (
                            <div className="stack">
                                {!isInterviewer && <OwnNotes person={person} />}
                                <TeamNotes type="candidate" id={person._id} />
                            </div>
                        )}
                    </Tabs>
                </div>
                {wide && <aside aria-label="Resume and contact">{aside}</aside>}
            </div>
        </>
    );
}

function Actions({ person, onTab }: { person: Candidate; onTab: (tab: TabKey) => void }) {
    const confirm = useConfirm();
    const navigate = useNavigate();
    const [open, setOpen] = useState<'edit' | 'interview' | 'merge'>();
    const remove = useMutation({
        mutationFn: () => deleteCandidate(person._id),
        onSuccess: () => {
            toast.success(`${person.name} was deleted.`);
            navigate(`/jobs/${person.jobId}`, { replace: true });
        },
    });
    const exportData = useMutation({ mutationFn: () => downloadCandidateData(person._id) });
    const over = ['hired', 'rejected', 'not_interested'].includes(person.status);

    return (
        <>
            <StageMenu
                person={person}
                trigger={
                    <Button className="not-phone">
                        Stage: {stageLabel(person.status)}
                        <ChevronDown size={14} aria-hidden />
                    </Button>
                }
            />
            <Menu
                trigger={
                    <IconButton
                        variant="secondary"
                        label="More actions"
                        icon={<Ellipsis size={18} />}
                    />
                }
            >
                <MenuItem icon={<Pencil size={16} />} onSelect={() => setOpen('edit')}>
                    Edit details
                </MenuItem>
                {!over && (
                    <MenuItem icon={<Plus size={16} />} onSelect={() => setOpen('interview')}>
                        Plan interview
                    </MenuItem>
                )}
                {!over && (
                    <MenuItem icon={<FileText size={16} />} onSelect={() => onTab('offer')}>
                        Make an offer
                    </MenuItem>
                )}
                <MenuItem icon={<Merge size={16} />} onSelect={() => setOpen('merge')}>
                    Find duplicates
                </MenuItem>
                <MenuItem icon={<Download size={16} />} onSelect={exportData.mutate}>
                    Download all their data
                </MenuItem>
                <MenuLine />
                <MenuItem
                    danger
                    icon={<Trash2 size={16} />}
                    onSelect={async () => {
                        const yes = await confirm({
                            title: `Delete ${person.name}?`,
                            text: 'Their profile, resume, messages, interviews and reports are deleted for good.',
                            action: 'Delete',
                        });
                        if (yes) remove.mutate();
                    }}
                >
                    Delete
                </MenuItem>
            </Menu>
            {open === 'edit' && (
                <EditCandidate person={person} onClose={() => setOpen(undefined)} />
            )}
            {open === 'interview' && (
                <InterviewForm person={person} onClose={() => setOpen(undefined)} />
            )}
            {open === 'merge' && <Duplicates person={person} onClose={() => setOpen(undefined)} />}
        </>
    );
}

function Duplicates({ person, onClose }: { person: Candidate; onClose: () => void }) {
    const confirm = useConfirm();
    const found = useQuery({
        queryKey: ['duplicates', person._id],
        queryFn: () => getDuplicates(person._id),
    });
    const merge = useMutation({
        mutationFn: (id: string) => mergeCandidate(person._id, id),
        onSuccess: () => {
            toast.success('Merged into this profile.');
            onClose();
        },
    });
    return (
        <Dialog
            title="Duplicates"
            description="People with the same email, LinkedIn or name and job."
            onClose={onClose}
        >
            <div className="dialog__body dialog__body--flush">
                <Loaded query={found} rows={3}>
                    {(items) =>
                        items.length === 0 ? (
                            <Empty title="No duplicates found" />
                        ) : (
                            <ul className="list">
                                {items.map((item) => (
                                    <li key={item._id} className="list__row">
                                        <span className="grow">
                                            <span className="strong">{item.name}</span>
                                            <span className="caption block">
                                                {item.email || item.headline}
                                            </span>
                                        </span>
                                        {item.jobId === person.jobId ? (
                                            <Button
                                                size="sm"
                                                busy={merge.isPending}
                                                onClick={async () => {
                                                    const yes = await confirm({
                                                        title: `Merge this ${item.name} into the open profile?`,
                                                        text: 'Messages, files and interviews move here, and the other profile is deleted. This cannot be undone.',
                                                        action: 'Merge',
                                                    });
                                                    if (yes) merge.mutate(item._id);
                                                }}
                                            >
                                                Merge
                                            </Button>
                                        ) : (
                                            <span className="caption">In another role</span>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        )
                    }
                </Loaded>
            </div>
        </Dialog>
    );
}

function Overview({ person }: { person: Candidate }) {
    const { canEdit, isInterviewer } = useAuth();
    const [, setTab] = useTab(ALL_TABS);
    const job = useQuery({ queryKey: ['job', person.jobId], queryFn: () => getJob(person.jobId) });
    const timeline = useTimeline(person._id);
    return (
        <div className="stack stack--20">
            <Match person={person} jobTitle={job.data?.title} />
            {typeof person.sourceDetails?.message === 'string' && person.sourceDetails.message && (
                <Panel title="Message with the application">
                    <p className="prewrap">{person.sourceDetails.message}</p>
                </Panel>
            )}
            {timeline.data && (
                <Timeline
                    timeline={timeline.data}
                    name={person.name}
                    onNote={canEdit || isInterviewer ? () => setTab('notes') : undefined}
                />
            )}
            {(person.summary || person.experience || person.skills.length > 0) && (
                <Panel title="Background">
                    <div className="stack">
                        {person.summary && <p className="prewrap">{person.summary}</p>}
                        {person.experience && (
                            <div>
                                <h3>Experience</h3>
                                <p className="prewrap">{person.experience}</p>
                            </div>
                        )}
                        {person.skills.length > 0 && (
                            <ul className="chips" aria-label="Skills">
                                {person.skills.map((skill) => (
                                    <li key={skill} className="chip">
                                        {skill}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                </Panel>
            )}
            {!isInterviewer && <Reports person={person} />}
        </div>
    );
}

/** Reports made for this person. The button to make one is with the scores. */
function Reports({ person }: { person: Candidate }) {
    const reports = useQuery({
        queryKey: ['reports', person._id],
        queryFn: () => getReports(person._id),
    });
    const download = useMutation({ mutationFn: downloadReport });
    if (!reports.data?.length) return null;
    return (
        <Panel title="Reports" flush>
            <ul className="list">
                {reports.data.map((item) => (
                    <li key={item._id} className="list__row">
                        <FileText size={18} aria-hidden />
                        <span className="grow">
                            {item.title}
                            <span className="caption block">{shortDate(item.createdAt)}</span>
                        </span>
                        <Button
                            size="sm"
                            aria-label={`Download ${item.title} as PDF`}
                            busy={download.isPending && download.variables._id === item._id}
                            onClick={() => download.mutate(item)}
                        >
                            PDF
                        </Button>
                    </li>
                ))}
            </ul>
        </Panel>
    );
}

function Interviews({ person }: { person: Candidate }) {
    const { canEdit } = useAuth();
    const [planning, setPlanning] = useState(false);
    const interviews = useQuery({
        queryKey: ['interviews', { candidateId: person._id }],
        queryFn: () => getInterviews({ candidateId: person._id, limit: 100 }),
    });
    const plan = canEdit && (
        <Button size="sm" onClick={() => setPlanning(true)}>
            Plan interview
        </Button>
    );
    return (
        <Panel title="Interviews" flush actions={plan}>
            <Loaded query={interviews}>
                {({ data }) =>
                    data.length === 0 ? (
                        <Empty title="No interviews yet" />
                    ) : (
                        <ul className="list">
                            {data.map((item) => (
                                <li key={item._id}>
                                    <InterviewRow interview={item} hidePerson />
                                </li>
                            ))}
                        </ul>
                    )
                }
            </Loaded>
            {planning && <InterviewForm person={person} onClose={() => setPlanning(false)} />}
        </Panel>
    );
}

function OwnNotes({ person }: { person: Candidate }) {
    const { canEdit } = useAuth();
    const [notes, setNotes] = useState(person.notes ?? '');
    useEffect(() => setNotes(person.notes ?? ''), [person.notes]);
    const save = useMutation({
        mutationFn: () => updateCandidate(person._id, { notes }),
        onSuccess: () => toast.success('Notes saved.'),
    });
    return (
        <Panel>
            <div className="stack stack--12">
                <Field label="Profile notes" hint="Everyone in the workspace can read these.">
                    <Textarea
                        value={notes}
                        readOnly={!canEdit}
                        onChange={(event) => setNotes(event.target.value)}
                    />
                </Field>
                {canEdit && (
                    <div className="form-actions">
                        <Button
                            busy={save.isPending}
                            disabled={notes === (person.notes ?? '')}
                            onClick={() => save.mutate()}
                        >
                            Save notes
                        </Button>
                    </div>
                )}
            </div>
        </Panel>
    );
}

const CONSENT = { unknown: 'Not recorded', granted: 'Agreed', withdrawn: 'Withdrew' };

/** Next to every tab on a wide screen, and below the overview on others. */
function Aside({ person }: { person: Candidate }) {
    const { canEdit } = useAuth();
    const [editing, setEditing] = useState(false);
    const tags = useMutation({
        mutationFn: (next: string[]) => updateCandidate(person._id, { tags: next }),
    });
    const facts: Array<[string, ReactNode]> = [
        ['Email', person.email && <a href={`mailto:${person.email}`}>{person.email}</a>],
        ['Phone', person.phone && <a href={`tel:${person.phone}`}>{person.phone}</a>],
        ['Location', person.location],
        ['Company', person.currentCompany],
        ['LinkedIn', outside(person.linkedinUrl)],
        ['GitHub', outside(person.githubUrl)],
        ['Portfolio', outside(person.portfolioUrl)],
        ['Source', person.source && sourceLabel(person.source)],
        ['Consent', CONSENT[person.consentStatus ?? 'unknown']],
    ];
    return (
        <div className="stack stack--20">
            <Resume person={person} canEdit={canEdit} />
            <Panel
                title="Contact"
                actions={
                    canEdit && (
                        <Button
                            variant="link"
                            aria-label="Edit details"
                            onClick={() => setEditing(true)}
                        >
                            Edit
                        </Button>
                    )
                }
            >
                <dl className="facts">
                    {facts.map(
                        ([label, value]) =>
                            value && (
                                <div key={label} className="facts__pair">
                                    <dt>{label}</dt>
                                    <dd>{value}</dd>
                                </div>
                            ),
                    )}
                </dl>
            </Panel>
            {(canEdit || Boolean(person.tags?.length)) && (
                <Panel title="Tags">
                    {canEdit ? (
                        <TagInput
                            aria-label="Add a tag"
                            placeholder="Add a tag"
                            value={person.tags ?? []}
                            onChange={(next) => tags.mutate(next)}
                        />
                    ) : (
                        <ul className="chips">
                            {person.tags?.map((tag) => (
                                <li key={tag} className="chip">
                                    {tag}
                                </li>
                            ))}
                        </ul>
                    )}
                </Panel>
            )}
            {editing && <EditCandidate person={person} onClose={() => setEditing(false)} />}
        </div>
    );
}

const outside = (url?: string) =>
    url && (
        <a href={url} target="_blank" rel="noreferrer">
            {url.replace(/^https?:\/\/(www\.)?/, '')}
        </a>
    );
