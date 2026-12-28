import { useEffect, useState, type ReactNode } from 'react';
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
import { Conversation, RejectionReminder, ReplyDialog } from '@/features/Conversation';
import { EditCandidate } from '@/features/EditCandidate';
import { OverrideDialog, RECOMMENDATIONS, SkillScore } from '@/features/Evaluate';
import { InterviewForm } from '@/features/InterviewForm';
import { InterviewRow } from '@/features/InterviewRow';
import { Offers } from '@/features/Offers';
import { ScoreReasons } from '@/features/ScoreReasons';
import { StageMenu } from '@/features/StageMenu';
import { TeamNotes } from '@/features/TeamNotes';
import { useMedia } from '@/hooks/useMedia';
import { useTab } from '@/hooks/useQueryParams';
import { useTask } from '@/hooks/useTask';
import {
    createReport,
    deleteCandidate,
    downloadCandidateData,
    downloadFile,
    downloadReport,
    evaluateCandidate,
    getCandidate,
    getDuplicates,
    getEvaluations,
    getFiles,
    getInterviews,
    getJob,
    getReports,
    mergeCandidate,
    scoreCandidate,
    updateCandidate,
    uploadResume,
} from '@/services/api';
import {
    Avatar,
    Button,
    Dialog,
    Empty,
    Field,
    FileDrop,
    IconButton,
    Loaded,
    Menu,
    MenuItem,
    MenuLine,
    Meter,
    PageHead,
    Panel,
    Pill,
    Score,
    StagePill,
    Tabs,
    TagInput,
    Textarea,
    toast,
    useConfirm,
} from '@/ui';
import { shortDate } from '@/utils/dates';
import { sourceLabel } from '@/utils/sources';
import { longWait, stageLabel } from '@/utils/stages';
import type { Candidate, EvaluationCompetencyScore } from '@/types';

type TabKey = 'summary' | 'conversation' | 'interviews' | 'offer' | 'notes' | 'details';
const TAB_LABELS: Record<TabKey, string> = {
    summary: 'Summary',
    conversation: 'Conversation',
    interviews: 'Interviews',
    offer: 'Offer',
    notes: 'Notes',
    details: 'Details',
};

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
        ...(wide ? [] : ['details' as const]),
    ];
    const [tab, setTab] = useTab(keys);
    const job = useQuery({
        queryKey: ['job', person.jobId],
        queryFn: () => getJob(person.jobId),
    });
    const star = useMutation({
        mutationFn: () => updateCandidate(person._id, { starred: !person.starred }),
    });
    const details = <Details person={person} />;
    const waiting = longWait(person);

    return (
        <>
            <PageHead
                documentTitle={person.name}
                title={
                    <span className="row">
                        <Avatar name={person.name} large />
                        <span>{person.name}</span>
                        {canEdit && (
                            <IconButton
                                label={person.starred ? 'Remove star' : 'Star'}
                                aria-pressed={Boolean(person.starred)}
                                icon={<Star size={18} className={person.starred ? 'star' : ''} />}
                                onClick={() => star.mutate()}
                            />
                        )}
                    </span>
                }
                back={
                    isInterviewer
                        ? { to: '/interviews', label: 'Interviews' }
                        : { to: `/jobs/${person.jobId}`, label: job.data?.title ?? 'Role' }
                }
                actions={canEdit && <Actions person={person} tab={tab} onTab={setTab} />}
            >
                <p>
                    {person.headline || person.currentTitle}{' '}
                    {waiting && (
                        <Pill tone="warn">
                            {waiting} days in {stageLabel(person.status)}
                        </Pill>
                    )}
                </p>
            </PageHead>
            <div className={wide ? 'profile' : ''}>
                <div>
                    {canEdit && person.status === 'rejected' && (
                        <RejectionReminder person={person} />
                    )}
                    <Tabs
                        label="Candidate"
                        value={tab}
                        onChange={setTab}
                        tabs={keys.map((key) => [key, TAB_LABELS[key]] as const)}
                    >
                        {tab === 'summary' && <Summary person={person} />}
                        {tab === 'conversation' && <Conversation person={person} />}
                        {tab === 'interviews' && <Interviews person={person} />}
                        {tab === 'offer' && <Offers person={person} />}
                        {tab === 'notes' && (
                            <div className="stack">
                                {!isInterviewer && <OwnNotes person={person} />}
                                <TeamNotes type="candidate" id={person._id} />
                            </div>
                        )}
                        {tab === 'details' && details}
                    </Tabs>
                </div>
                {wide && (
                    <aside className="stack" aria-label="Details">
                        {details}
                    </aside>
                )}
            </div>
        </>
    );
}

/** The button that matters at each stage comes first. */
function Actions({
    person,
    tab,
    onTab,
}: {
    person: Candidate;
    tab: TabKey;
    onTab: (tab: TabKey) => void;
}) {
    const confirm = useConfirm();
    const navigate = useNavigate();
    const [open, setOpen] = useState<'edit' | 'interview' | 'merge' | 'reply'>();
    const remove = useMutation({
        mutationFn: () => deleteCandidate(person._id),
        onSuccess: () => {
            toast.success(`${person.name} was deleted.`);
            navigate(`/jobs/${person.jobId}`, { replace: true });
        },
    });
    const exportData = useMutation({ mutationFn: () => downloadCandidateData(person._id) });
    const over = ['hired', 'rejected', 'not_interested'].includes(person.status);
    const early = ['new', 'sourced', 'scored', 'contacted'].includes(person.status);

    return (
        <>
            {person.status === 'contacted' && (
                <Button variant="primary" onClick={() => setOpen('reply')}>
                    Log a reply
                </Button>
            )}
            {early && person.status !== 'contacted' && tab !== 'conversation' && (
                <Button variant="primary" onClick={() => onTab('conversation')}>
                    Contact
                </Button>
            )}
            {!early && !over && (
                <Button variant="primary" onClick={() => setOpen('interview')}>
                    Plan interview
                </Button>
            )}
            <StageMenu
                person={person}
                trigger={
                    <Button>
                        <StagePill status={person.status} />
                        <span className="sr-only">Change stage</span>
                        <ChevronDown size={14} aria-hidden />
                    </Button>
                }
            />
            <Menu trigger={<IconButton label="More actions" icon={<Ellipsis size={18} />} />}>
                <MenuItem icon={<Pencil size={16} />} onSelect={() => setOpen('edit')}>
                    Edit details
                </MenuItem>
                {early && !over && (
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
            {open === 'reply' && <ReplyDialog person={person} onClose={() => setOpen(undefined)} />}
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

function Summary({ person }: { person: Candidate }) {
    const { canEdit, isInterviewer } = useAuth();
    const task = useTask(() => toast.success('The match score is ready.'));
    const score = useMutation({
        mutationFn: () => scoreCandidate(person._id),
        onSuccess: ({ taskId }) => task.start(taskId),
    });
    return (
        <div className="stack">
            <Panel
                title="Match"
                actions={
                    canEdit && (
                        <Button
                            size="sm"
                            busy={score.isPending || task.running}
                            onClick={() => score.mutate()}
                        >
                            {person.score ? 'Score again' : 'Score now'}
                        </Button>
                    )
                }
            >
                <ScoreReasons score={person.score} />
            </Panel>
            {typeof person.sourceDetails?.message === 'string' && person.sourceDetails.message && (
                <Panel title="Message with the application">
                    <p className="prewrap">{person.sourceDetails.message}</p>
                </Panel>
            )}
            {!isInterviewer && <Evaluation person={person} />}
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
                    {!person.summary && !person.experience && !person.skills.length && (
                        <p className="muted">Upload a resume or edit the details to add this.</p>
                    )}
                </div>
            </Panel>
            {!isInterviewer && <Reports person={person} />}
        </div>
    );
}

function Evaluation({ person }: { person: Candidate }) {
    const { canEdit } = useAuth();
    const [editing, setEditing] = useState<EvaluationCompetencyScore>();
    const evaluations = useQuery({
        queryKey: ['evaluations', person.jobId],
        queryFn: () => getEvaluations(person.jobId),
    });
    const evaluate = useMutation({
        mutationFn: () => evaluateCandidate(person.jobId, person._id),
        onSuccess: () => toast.success('Scorecard filled in. Please check it.'),
    });
    const evaluation = evaluations.data?.find((item) => item.candidateId === person._id);
    return (
        <Panel
            title="Scorecard"
            flush
            actions={
                canEdit && (
                    <Button size="sm" busy={evaluate.isPending} onClick={() => evaluate.mutate()}>
                        {evaluation ? 'Update scores' : 'Fill in'}
                    </Button>
                )
            }
        >
            <Loaded query={evaluations} rows={3}>
                {() =>
                    !evaluation ? (
                        <Empty compact title="Not filled in yet">
                            Scores each skill of the role from the resume and interviews, for you to
                            check.
                        </Empty>
                    ) : (
                        <>
                            <div className="panel__body row row--between row--wrap">
                                <Score value={evaluation.overallScore} large />
                                <span className="row row--wrap">
                                    <span>{RECOMMENDATIONS[evaluation.recommendation]}</span>
                                    {evaluation.reviewStatus === 'reviewed' ? (
                                        <Pill tone="good">Checked by a person</Pill>
                                    ) : (
                                        <Pill tone="ai">Not checked yet</Pill>
                                    )}
                                </span>
                            </div>
                            <ul className="list list--top">
                                {evaluation.competencyScores.map((item) => (
                                    <li key={item.competencyId} className="panel__body">
                                        <div className="skill-line">
                                            <h3>{item.name}</h3>
                                            <Meter
                                                value={item.humanOverrideScore ?? item.score}
                                                label={item.name}
                                            />
                                        </div>
                                        <SkillScore
                                            item={item}
                                            onEdit={canEdit ? () => setEditing(item) : undefined}
                                        />
                                    </li>
                                ))}
                            </ul>
                            {editing && (
                                <OverrideDialog
                                    evaluation={evaluation}
                                    item={editing}
                                    name={person.name}
                                    onClose={() => setEditing(undefined)}
                                />
                            )}
                        </>
                    )
                }
            </Loaded>
        </Panel>
    );
}

function Reports({ person }: { person: Candidate }) {
    const { canEdit } = useAuth();
    const reports = useQuery({
        queryKey: ['reports', person._id],
        queryFn: () => getReports(person._id),
    });
    const create = useMutation({
        mutationFn: () => createReport(person._id),
        onSuccess: () => toast.success('Report created.'),
    });
    const download = useMutation({ mutationFn: downloadReport });
    return (
        <Panel
            title="Reports"
            flush
            actions={
                canEdit && (
                    <Button size="sm" busy={create.isPending} onClick={() => create.mutate()}>
                        Create report
                    </Button>
                )
            }
        >
            <Loaded query={reports} rows={2}>
                {(items) =>
                    items.length === 0 ? (
                        <Empty compact title="No reports yet">
                            A PDF with the scores, evidence and risks, to share with a hiring
                            manager.
                        </Empty>
                    ) : (
                        <ul className="list">
                            {items.map((item) => (
                                <li key={item._id} className="list__row">
                                    <FileText size={18} aria-hidden />
                                    <span className="grow">
                                        {item.title}
                                        <span className="caption block">
                                            {shortDate(item.createdAt)}
                                        </span>
                                    </span>
                                    <Button
                                        size="sm"
                                        busy={
                                            download.isPending &&
                                            download.variables._id === item._id
                                        }
                                        onClick={() => download.mutate(item)}
                                    >
                                        PDF
                                    </Button>
                                </li>
                            ))}
                        </ul>
                    )
                }
            </Loaded>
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

function Details({ person }: { person: Candidate }) {
    const { canEdit } = useAuth();
    const files = useQuery({
        queryKey: ['files', 'candidate', person._id],
        queryFn: () => getFiles('candidate', person._id),
    });
    const upload = useMutation({
        mutationFn: (file: File) => uploadResume(person._id, file),
        onSuccess: () => toast.success('Resume saved.'),
    });
    const download = useMutation({ mutationFn: downloadFile });
    const tags = useMutation({
        mutationFn: (next: string[]) => updateCandidate(person._id, { tags: next }),
    });
    const resumes = (files.data ?? []).filter((file) => file.kind === 'resume');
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
    const history: Array<[string, string | undefined]> = [
        ['Added', person.createdAt],
        ['Applied', person.appliedAt ?? undefined],
        ['Scored', person.scoredAt],
        ['Contacted', person.contactedAt],
        ['Replied', person.respondedAt],
        ['Hired', person.hiredAt],
    ];
    return (
        <div className="stack">
            <Panel title="Contact">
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
            <Panel title="Resume">
                <div className="stack stack--12">
                    {resumes.map((file) => (
                        <div key={file._id} className="row">
                            <FileText size={16} aria-hidden />
                            <span className="grow truncate" title={file.filename}>
                                {file.filename}
                            </span>
                            <IconButton
                                size="sm"
                                label={`Download ${file.filename}`}
                                icon={<Download size={16} />}
                                busy={download.isPending && download.variables._id === file._id}
                                onClick={() => download.mutate(file)}
                            />
                        </div>
                    ))}
                    {canEdit ? (
                        <FileDrop
                            accept=".pdf,.docx,.txt"
                            title={resumes.length ? 'Upload newer resume' : 'Upload resume'}
                            hint="PDF, Word or text, up to 5 MB."
                            busy={upload.isPending}
                            onFile={(file) => upload.mutate(file)}
                        />
                    ) : (
                        resumes.length === 0 && <p className="muted">No resume.</p>
                    )}
                </div>
            </Panel>
            <Panel title="Tags">
                {canEdit ? (
                    <TagInput
                        aria-label="Add a tag"
                        placeholder="Add a tag"
                        value={person.tags ?? []}
                        onChange={(next) => tags.mutate(next)}
                    />
                ) : (
                    <p className="muted">{person.tags?.join(', ') || 'No tags.'}</p>
                )}
            </Panel>
            <Panel title="History">
                <ol className="stack stack--8">
                    {history.map(
                        ([label, date]) =>
                            date && (
                                <li key={label} className="row row--between">
                                    <span>{label}</span>
                                    <span className="caption">{shortDate(date)}</span>
                                </li>
                            ),
                    )}
                </ol>
            </Panel>
        </div>
    );
}

const outside = (url?: string) =>
    url && (
        <a href={url} target="_blank" rel="noreferrer">
            {url.replace(/^https?:\/\/(www\.)?/, '')}
        </a>
    );
