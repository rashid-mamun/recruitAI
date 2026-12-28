import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
    CalendarX,
    Ellipsis,
    FileAudio,
    Link as LinkIcon,
    Pencil,
    Sparkles,
    Trash2,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { BookingLink } from '@/features/BookingLink';
import { RECOMMENDATIONS } from '@/features/Evaluate';
import { InterviewForm } from '@/features/InterviewForm';
import { InterviewStatusPill } from '@/features/InterviewRow';
import { TeamNotes } from '@/features/TeamNotes';
import { useMedia } from '@/hooks/useMedia';
import { useQueryParams, useTab } from '@/hooks/useQueryParams';
import { useTask } from '@/hooks/useTask';
import {
    analyzeInterview,
    cancelInterview,
    deleteInterview,
    getFiles,
    getInterview,
    inviteToInterview,
    saveTranscript,
    shareBookingLink,
    updateInterview,
    uploadInterviewAudio,
    downloadFile,
} from '@/services/api';
import {
    Avatar,
    AiLabel,
    Bullets,
    Button,
    Empty,
    Field,
    FileDrop,
    IconButton,
    Loaded,
    Menu,
    MenuItem,
    MenuLine,
    Note,
    PageHead,
    Panel,
    Pill,
    Tabs,
    Textarea,
    toast,
    useConfirm,
} from '@/ui';
import { dateTime, localTimeZone } from '@/utils/dates';
import type { Interview, InterviewAnalysis, TranscriptSegment } from '@/types';

type Details = Awaited<ReturnType<typeof getInterview>>;

export default function InterviewPage() {
    const { interviewId = '' } = useParams();
    const details = useQuery({
        queryKey: ['interview', interviewId],
        queryFn: () => getInterview(interviewId),
        refetchInterval: (query) =>
            query.state.data?.interview.status === 'analyzing' ? 4_000 : false,
    });
    return <Loaded query={details}>{(data) => <InterviewView {...data} />}</Loaded>;
}

function InterviewView({ interview, transcriptSegments, analysis }: Details) {
    const { canEdit } = useAuth();
    const wide = useMedia('(min-width: 1024px)');
    const [tab, setTab] = useTab(
        wide
            ? (['notes', 'team'] as const)
            : (['notes', 'transcript', 'analysis', 'team'] as const),
    );
    const [params, setParams] = useQueryParams();
    const [quote, setQuote] = useState<string>();
    const line = params.get('line') ?? findLine(transcriptSegments, quote);
    const back = canEdit
        ? { to: `/candidates/${interview.candidateId}?tab=interviews`, label: 'Candidate' }
        : { to: '/interviews', label: 'Interviews' };

    const transcript = (
        <Transcript interview={interview} segments={transcriptSegments} highlighted={line} />
    );
    const result = (
        <Analysis
            interview={interview}
            analysis={analysis}
            hasTranscript={transcriptSegments.length > 0}
            onQuote={(text) => {
                setQuote(text);
                setParams({ line: null, ...(!wide && { tab: 'transcript' }) });
            }}
        />
    );

    return (
        <>
            <PageHead
                title={interview.title}
                back={back}
                actions={<Actions interview={interview} />}
            >
                <p className="person-link">
                    <Avatar name={interview.candidateName ?? 'Candidate'} size="sm" />
                    <span>
                        <Link to={`/candidates/${interview.candidateId}`}>
                            {interview.candidateName ?? 'Candidate'}
                        </Link>
                        {interview.jobTitle && ` for ${interview.jobTitle}`}
                    </span>
                </p>
            </PageHead>
            {interview.status === 'draft' && interview.bookingNote && (
                <div className="gap-below">
                    <Note tone="warn">
                        <p className="strong">
                            {interview.candidateName ?? 'The candidate'} needs other times
                        </p>
                        <p className="prewrap">{interview.bookingNote}</p>
                    </Note>
                </div>
            )}
            <Summary interview={interview} />
            {wide && (
                <div className="split split--even interview-body">
                    {transcript}
                    {result}
                </div>
            )}
            <Tabs
                label="Interview"
                value={tab}
                onChange={(next) => setTab(next as never)}
                tabs={[
                    ['notes', 'Notes'],
                    ...(wide
                        ? []
                        : ([
                              ['transcript', 'Transcript'],
                              ['analysis', 'Analysis'],
                          ] as const)),
                    ['team', 'Team'],
                ]}
            >
                {tab === 'notes' && <Notes interview={interview} />}
                {(tab as string) === 'transcript' && transcript}
                {(tab as string) === 'analysis' && result}
                {tab === 'team' && <TeamNotes type="interview" id={interview._id} />}
            </Tabs>
        </>
    );
}

/** The transcript line a quote came from. AI may change punctuation, so compare letters only. */
function findLine(segments: TranscriptSegment[], quote?: string): string | undefined {
    if (!quote) return undefined;
    const plain = (text: string) =>
        text
            .toLowerCase()
            .replace(/[^\p{L}\p{N}]+/gu, ' ')
            .trim();
    const wanted = plain(quote);
    return segments.find((item) => {
        const text = plain(item.text);
        return text && (text.includes(wanted) || wanted.includes(text));
    })?._id;
}

function Summary({ interview }: { interview: Interview }) {
    const names = [
        ...(interview.interviewers ?? []).map((item) => item.name),
        ...interview.interviewerNames,
    ];
    const zone = interview.timezone || 'UTC';
    const isLink = /^https?:\/\//i.test(interview.location ?? '');
    return (
        <Panel className="gap-below">
            <dl className="facts facts--wide">
                <dt>When</dt>
                <dd>
                    {interview.scheduledAt ? (
                        <>
                            {dateTime(interview.scheduledAt)}
                            {interview.durationMinutes
                                ? `, ${interview.durationMinutes} minutes`
                                : ''}
                            {zone !== localTimeZone() && (
                                <span className="caption block">
                                    Planned in {zone.replace(/_/g, ' ')} time
                                </span>
                            )}
                        </>
                    ) : interview.status === 'draft' && interview.proposedTimes?.length ? (
                        <>
                            The candidate can choose from:
                            <ul>
                                {interview.proposedTimes.map((moment) => (
                                    <li key={moment}>{dateTime(moment)}</li>
                                ))}
                            </ul>
                        </>
                    ) : (
                        'No time yet'
                    )}
                </dd>
                <dt>Where</dt>
                <dd>
                    {isLink ? (
                        <a href={interview.location} target="_blank" rel="noreferrer">
                            {interview.location}
                        </a>
                    ) : (
                        interview.location || 'Not set'
                    )}
                </dd>
                <dt>Interviewers</dt>
                <dd>{names.join(', ') || 'Nobody yet'}</dd>
                <dt>Status</dt>
                <dd>
                    <InterviewStatusPill interview={interview} />
                </dd>
            </dl>
        </Panel>
    );
}

function Actions({ interview }: { interview: Interview }) {
    const { canEdit, isInterviewer } = useAuth();
    const confirm = useConfirm();
    const navigate = useNavigate();
    const [editing, setEditing] = useState(false);
    const [linking, setLinking] = useState(false);
    const planned = interview.status === 'scheduled';
    const choosing = interview.status === 'draft' && Boolean(interview.proposedTimes?.length);
    const open = planned || interview.status === 'draft';
    const past = Boolean(
        interview.scheduledAt && new Date(interview.scheduledAt).getTime() < Date.now(),
    );

    const invite = useMutation({
        mutationFn: () => inviteToInterview(interview._id),
        onSuccess: ({ sent }) => {
            if (sent) toast.success('Invite sent with a calendar file.');
            else toast.error('Not sent. Email is not set up on this server.');
        },
    });
    const offerTimes = useMutation({
        mutationFn: () => shareBookingLink(interview._id, true),
        onSuccess: ({ sent }) => {
            if (sent) toast.success('Sent. You get a notification when they choose.');
            else {
                toast.error('Not sent. Email is not set up, so send this link yourself.');
                setLinking(true);
            }
        },
    });
    const held = useMutation({
        mutationFn: () => updateInterview(interview._id, { status: 'completed' }),
        onSuccess: () => toast.success('Marked as held.'),
    });
    const reviewed = useMutation({
        mutationFn: () => updateInterview(interview._id, { status: 'reviewed' }),
        onSuccess: () => toast.success('Marked as reviewed.'),
    });
    const cancel = useMutation({
        mutationFn: () => cancelInterview(interview._id),
        onSuccess: ({ notified }) =>
            toast.success(
                notified
                    ? 'Cancelled, and everyone invited was told.'
                    : interview.inviteSentAt
                      ? 'Cancelled, but the email could not be sent. Please tell the candidate.'
                      : 'Cancelled. Nobody had been invited.',
            ),
    });
    const remove = useMutation({
        mutationFn: () => deleteInterview(interview._id),
        onSuccess: () => {
            toast.success('Interview deleted.');
            navigate('/interviews', { replace: true });
        },
    });
    if (!canEdit && !isInterviewer) return null;

    return (
        <>
            {canEdit &&
                planned &&
                !past &&
                (!interview.inviteSentAt || interview.inviteOutdated) && (
                    <Button
                        variant="primary"
                        busy={invite.isPending}
                        disabled={!interview.candidateHasEmail}
                        title={
                            interview.candidateHasEmail
                                ? undefined
                                : 'The candidate has no email address'
                        }
                        onClick={() => invite.mutate()}
                    >
                        {interview.inviteOutdated ? 'Send new time' : 'Send invite'}
                    </Button>
                )}
            {canEdit && choosing && interview.bookingNote && (
                <Button variant="primary" onClick={() => setEditing(true)}>
                    Change the times
                </Button>
            )}
            {canEdit && choosing && !interview.bookingNote && (
                <Button
                    variant={interview.bookingSentAt ? 'secondary' : 'primary'}
                    busy={offerTimes.isPending}
                    onClick={() =>
                        interview.candidateHasEmail ? offerTimes.mutate() : setLinking(true)
                    }
                >
                    {!interview.candidateHasEmail
                        ? 'Get link to choose a time'
                        : interview.bookingSentAt
                          ? 'Send times again'
                          : 'Email the times'}
                </Button>
            )}
            {canEdit && interview.status === 'draft' && !choosing && (
                <Button variant="primary" onClick={() => setEditing(true)}>
                    Set a time
                </Button>
            )}
            {planned && past && (
                <Button variant="primary" busy={held.isPending} onClick={() => held.mutate()}>
                    Mark as held
                </Button>
            )}
            {interview.status === 'analysis_ready' && (
                <Button
                    variant="primary"
                    busy={reviewed.isPending}
                    onClick={() => reviewed.mutate()}
                >
                    Mark as reviewed
                </Button>
            )}
            {linking && <BookingLink interview={interview} onClose={() => setLinking(false)} />}
            {canEdit && (
                <Menu
                    trigger={
                        <IconButton
                            label="More actions"
                            variant="secondary"
                            icon={<Ellipsis size={18} />}
                        />
                    }
                >
                    {open && (
                        <MenuItem icon={<Pencil size={16} />} onSelect={() => setEditing(true)}>
                            Change time or people
                        </MenuItem>
                    )}
                    {choosing && (
                        <MenuItem icon={<LinkIcon size={16} />} onSelect={() => setLinking(true)}>
                            Get link to choose a time
                        </MenuItem>
                    )}
                    {planned && !past && <MenuItem onSelect={held.mutate}>Mark as held</MenuItem>}
                    {planned && interview.inviteSentAt && !interview.inviteOutdated && (
                        <MenuItem onSelect={invite.mutate}>Send invite again</MenuItem>
                    )}
                    {open && (
                        <MenuItem
                            danger
                            icon={<CalendarX size={16} />}
                            onSelect={async () => {
                                const yes = await confirm({
                                    title: 'Cancel this interview?',
                                    text: interview.inviteSentAt
                                        ? 'The candidate and interviewers get an email.'
                                        : 'Nobody was invited yet, so no email is sent.',
                                    action: 'Cancel interview',
                                });
                                if (yes) cancel.mutate();
                            }}
                        >
                            Cancel interview
                        </MenuItem>
                    )}
                    <MenuLine />
                    <MenuItem
                        danger
                        icon={<Trash2 size={16} />}
                        onSelect={async () => {
                            const yes = await confirm({
                                title: 'Delete this interview?',
                                text: 'The transcript, recording and analysis are deleted for good.',
                                action: 'Delete',
                            });
                            if (yes) remove.mutate();
                        }}
                    >
                        Delete
                    </MenuItem>
                </Menu>
            )}
            {editing && <InterviewForm interview={interview} onClose={() => setEditing(false)} />}
        </>
    );
}

function Transcript({
    interview,
    segments,
    highlighted,
}: {
    interview: Interview;
    segments: TranscriptSegment[];
    highlighted?: string;
}) {
    const { canEdit, isInterviewer } = useAuth();
    const [editing, setEditing] = useState(false);
    const [text, setText] = useState(interview.transcriptText ?? '');
    const marked = useRef<HTMLLIElement>(null);
    const canWrite = (canEdit || isInterviewer) && interview.status !== 'cancelled';
    useEffect(() => {
        marked.current?.scrollIntoView({ block: 'center' });
    }, [highlighted]);

    const files = useQuery({
        queryKey: ['files', 'interview', interview._id],
        queryFn: () => getFiles('interview', interview._id),
    });
    const recording = files.data?.find((file) => file.kind === 'audio');
    const download = useMutation({ mutationFn: downloadFile });
    const save = useMutation({
        mutationFn: () => saveTranscript(interview._id, text.trim()),
        onSuccess: () => {
            toast.success('Transcript saved.');
            setEditing(false);
        },
    });
    const upload = useMutation({
        mutationFn: (file: File) => uploadInterviewAudio(interview._id, file),
        onSuccess: () => toast.success('Recording uploaded.'),
    });

    return (
        <Panel
            title="Transcript"
            flush
            className="transcript"
            actions={
                <>
                    {recording && (
                        <Button
                            size="sm"
                            icon={<FileAudio size={14} />}
                            busy={download.isPending}
                            onClick={() => download.mutate(recording)}
                        >
                            Recording
                        </Button>
                    )}
                    {canWrite && segments.length > 0 && !editing && (
                        <Button
                            size="sm"
                            onClick={() => {
                                setText(interview.transcriptText ?? '');
                                setEditing(true);
                            }}
                        >
                            Edit
                        </Button>
                    )}
                </>
            }
        >
            {editing || (segments.length === 0 && canWrite) ? (
                <div className="panel__body stack">
                    <Field
                        label="What was said"
                        hint="One line per turn, starting with the name: “Interviewer: Tell me about…”"
                    >
                        <Textarea
                            rows={12}
                            value={text}
                            onChange={(event) => setText(event.target.value)}
                        />
                    </Field>
                    <div className="form-actions">
                        {editing && <Button onClick={() => setEditing(false)}>Cancel</Button>}
                        <Button
                            variant="primary"
                            busy={save.isPending}
                            disabled={!text.trim()}
                            onClick={() => save.mutate()}
                        >
                            Save transcript
                        </Button>
                    </div>
                    {!recording && (
                        <FileDrop
                            accept="audio/*"
                            title="Upload recording"
                            hint="Audio up to 25 MB, kept with the interview."
                            busy={upload.isPending}
                            onFile={(file) => upload.mutate(file)}
                        />
                    )}
                </div>
            ) : segments.length === 0 ? (
                <Empty compact title="No transcript yet" />
            ) : (
                <ol className="lines">
                    {segments.map((item) => (
                        <li
                            key={item._id}
                            ref={item._id === highlighted ? marked : undefined}
                            className={item._id === highlighted ? 'line line--marked' : 'line'}
                        >
                            <span className="caption strong">{item.speaker}</span>
                            <p>{item.text}</p>
                        </li>
                    ))}
                </ol>
            )}
        </Panel>
    );
}

function Analysis({
    interview,
    analysis,
    hasTranscript,
    onQuote,
}: {
    interview: Interview;
    analysis: InterviewAnalysis | null;
    hasTranscript: boolean;
    onQuote: (text: string) => void;
}) {
    const { canEdit, isInterviewer } = useAuth();
    const task = useTask(() => toast.success('The analysis is ready.'));
    const start = useMutation({
        mutationFn: () => analyzeInterview(interview._id),
        onSuccess: ({ taskId }) => task.start(taskId),
    });
    const busy = start.isPending || task.running || interview.status === 'analyzing';
    const button = (canEdit || isInterviewer) && (
        <Button
            size={analysis ? 'sm' : undefined}
            icon={<Sparkles size={16} />}
            busy={busy}
            disabled={!hasTranscript || interview.status === 'cancelled'}
            onClick={() => start.mutate()}
        >
            {busy ? 'Reading the transcript…' : analysis ? 'Analyse again' : 'Analyse transcript'}
        </Button>
    );
    const ready = analysis?.status === 'completed';

    return (
        <Panel title="Analysis" actions={analysis && button}>
            {!ready || !analysis ? (
                <Empty
                    title={
                        analysis?.status === 'failed'
                            ? 'The last analysis failed'
                            : 'No analysis yet'
                    }
                    action={!analysis && button}
                >
                    {hasTranscript
                        ? 'AI pulls out the main points, with a quote for each, for you to check.'
                        : 'Save the transcript first.'}
                </Empty>
            ) : (
                <div className="stack">
                    <div
                        className={`${analysis.source === 'ai' ? 'ai-block' : 'well'} stack stack--8`}
                    >
                        <div className="row row--between row--wrap">
                            <span className="strong">
                                Suggests: {RECOMMENDATIONS[analysis.recommendation]}
                            </span>
                            {analysis.source === 'ai' ? (
                                <AiLabel />
                            ) : (
                                <Pill>From matching keywords</Pill>
                            )}
                        </div>
                        <p>{analysis.executiveSummary}</p>
                    </div>
                    {analysis.source !== 'ai' && (
                        <Note tone="warn">
                            AI was not available, so this comes from simple keyword rules. Read the
                            transcript yourself.
                        </Note>
                    )}
                    {analysis.evidence.length > 0 && (
                        <section className="stack stack--8">
                            <h3>Evidence</h3>
                            <ul className="stack stack--12">
                                {analysis.evidence.map((item, index) => (
                                    <li key={index} className="evidence">
                                        <span className="strong">{item.label}</span>
                                        <blockquote>{item.quote}</blockquote>
                                        <button
                                            type="button"
                                            className="link-btn small"
                                            onClick={() => onQuote(item.quote)}
                                        >
                                            Show in transcript
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}
                    {(
                        [
                            ['Technical', analysis.technicalSignals],
                            ['Behaviour', analysis.behavioralSignals],
                            ['Communication', analysis.communicationSignals],
                            ['Look into', analysis.riskFlags],
                        ] as const
                    ).map(
                        ([title, items]) =>
                            items.length > 0 && (
                                <section key={title} className="stack stack--4">
                                    <h3>{title}</h3>
                                    <Bullets items={items} />
                                </section>
                            ),
                    )}
                </div>
            )}
        </Panel>
    );
}

function Notes({ interview }: { interview: Interview }) {
    const { canEdit, isInterviewer } = useAuth();
    const [text, setText] = useState(interview.notes);
    const save = useMutation({
        mutationFn: () => updateInterview(interview._id, { notes: text }),
        onSuccess: () => toast.success('Notes saved.'),
    });
    const editable = canEdit || isInterviewer;
    return (
        <Panel>
            <div className="stack">
                <Field label="Interview notes" hint="Your team can read these. Candidates cannot.">
                    <Textarea
                        rows={6}
                        value={text}
                        readOnly={!editable}
                        onChange={(event) => setText(event.target.value)}
                    />
                </Field>
                {editable && (
                    <div className="form-actions">
                        <Button
                            busy={save.isPending}
                            disabled={text === interview.notes}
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
