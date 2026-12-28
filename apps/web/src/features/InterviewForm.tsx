import { useState, type FormEvent } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import {
    createInterview,
    getCandidates,
    updateInterview,
    type InterviewInput,
} from '@/services/api';
import {
    Button,
    Checkbox,
    Dialog,
    Field,
    Input,
    Note,
    SearchInput,
    Select,
    Textarea,
    Toggles,
    toast,
} from '@/ui';
import { dateTime, fromZone, localTimeZone, toZone } from '@/utils/dates';
import { useMemberName } from './TeamNotes';
import type { Candidate, Clash, Interview, InterviewType } from '@/types';

export const INTERVIEW_TYPES: ReadonlyArray<readonly [InterviewType, string]> = [
    ['screening', 'Screening'],
    ['technical', 'Technical'],
    ['behavioral', 'Behavioural'],
    ['system_design', 'System design'],
    ['final', 'Final'],
];

const LENGTHS = ['15', '30', '45', '60', '90', '120'].map(
    (minutes) => [minutes, `${minutes} minutes`] as const,
);

const ZONES: string[] =
    'supportedValuesOf' in Intl
        ? ['UTC', ...(Intl as any).supportedValuesOf('timeZone')]
        : ['UTC', localTimeZone()];

export function clashText(clash: Clash): string {
    const who = clash.interviewers.length
        ? `${clash.interviewers.join(' and ')} already ${clash.interviewers.length > 1 ? 'have' : 'has'}`
        : 'The candidate already has';
    return `${who} “${clash.title}” at ${dateTime(clash.scheduledAt)}.`;
}

/** Plan a new interview, or change the one given. */
export function InterviewForm({
    interview,
    person: fixedPerson,
    onClose,
}: {
    interview?: Interview;
    person?: Pick<Candidate, '_id' | 'name' | 'jobId'>;
    onClose: () => void;
}) {
    const navigate = useNavigate();
    const { members } = useMemberName();
    const [person, setPerson] = useState(fixedPerson);
    const [zone, setZone] = useState(
        interview?.timezone && (interview.scheduledAt || interview.proposedTimes?.length)
            ? interview.timezone
            : localTimeZone(),
    );
    const [when, setWhen] = useState(
        interview?.scheduledAt ? toZone(interview.scheduledAt, zone) : '',
    );
    const [form, setForm] = useState({
        type: interview?.type ?? ('screening' as InterviewType),
        title: interview?.title ?? '',
        durationMinutes: interview?.durationMinutes ?? 45,
        location: interview?.location ?? '',
        interviewerIds: interview?.interviewerIds ?? [],
        notes: interview?.notes ?? '',
    });
    const [mode, setMode] = useState<'set' | 'offer'>(
        !interview?.scheduledAt && interview?.proposedTimes?.length ? 'offer' : 'set',
    );
    const [times, setTimes] = useState(() => {
        const saved = (interview?.proposedTimes ?? []).map((moment) => toZone(moment, zone));
        return [...saved, ...Array(Math.max(0, 3 - saved.length)).fill('')] as string[];
    });
    const [checked, setChecked] = useState(false);
    const offering = mode === 'offer' && interview?.status !== 'scheduled';
    const offered = [
        ...new Set(times.filter(Boolean).map((local) => fromZone(local, zone).toISOString())),
    ];
    const noTimes = offering && !offered.some((moment) => new Date(moment).getTime() > Date.now());
    const set = (changes: Partial<typeof form>) =>
        setForm((current) => ({ ...current, ...changes }));

    const typeLabel = INTERVIEW_TYPES.find(([key]) => key === form.type)![1];
    const start = when ? fromZone(when, zone) : null;
    const inPast = Boolean(start && start.getTime() < Date.now() && when !== toOriginal());
    function toOriginal() {
        return interview?.scheduledAt ? toZone(interview.scheduledAt, zone) : '';
    }
    const lengths = LENGTHS.some(([value]) => value === String(form.durationMinutes))
        ? LENGTHS
        : [[String(form.durationMinutes), `${form.durationMinutes} minutes`] as const, ...LENGTHS];

    const save = useMutation({
        mutationFn: () => {
            const dto: InterviewInput = {
                ...form,
                title: form.title.trim() || `${typeLabel} interview`,
                round: interview?.round ?? typeLabel,
                scheduledAt: offering ? null : (start?.toISOString() ?? null),
                proposedTimes: offering ? offered : [],
                timezone: zone,
            };
            return interview
                ? updateInterview(interview._id, dto)
                : createInterview({ ...dto, jobId: person!.jobId, candidateId: person!._id });
        },
        meta: { quiet: true },
        onSuccess: (saved) => {
            if (saved.clashes.length) {
                toast.error(`Saved, but there is a clash. ${clashText(saved.clashes[0])}`);
            } else {
                toast.success(
                    offering
                        ? 'Saved. Now send the times to the candidate.'
                        : interview
                          ? 'Interview saved.'
                          : 'Interview planned.',
                );
            }
            onClose();
            if (!interview) navigate(`/interviews/${saved._id}`);
        },
    });
    const submit = (event: FormEvent) => {
        event.preventDefault();
        setChecked(true);
        if ((person || interview) && !noTimes) save.mutate();
    };

    return (
        <Dialog
            title={interview ? 'Change interview' : 'Plan an interview'}
            description={person?.name ?? interview?.candidateName ?? undefined}
            look="side"
            onClose={onClose}
        >
            <form onSubmit={submit} noValidate>
                <div className="dialog__body stack">
                    {!interview && !fixedPerson && (
                        <PersonPicker
                            chosen={person}
                            onChoose={setPerson}
                            missing={checked && !person}
                        />
                    )}
                    <div className="grid-2">
                        <Field label="Type">
                            <Select
                                value={form.type}
                                onChange={(event) =>
                                    set({ type: event.target.value as InterviewType })
                                }
                                options={INTERVIEW_TYPES}
                            />
                        </Field>
                        <Field label="Length">
                            <Select
                                value={String(form.durationMinutes)}
                                onChange={(event) =>
                                    set({ durationMinutes: Number(event.target.value) })
                                }
                                options={lengths}
                            />
                        </Field>
                    </div>
                    {interview?.status !== 'scheduled' && (
                        <Toggles
                            label="Who chooses the time"
                            value={mode}
                            onChange={setMode}
                            options={[
                                ['set', 'I set the time'],
                                ['offer', 'The candidate chooses'],
                            ]}
                        />
                    )}
                    <div className="grid-2">
                        {!offering && (
                            <Field label="Date and time" optional>
                                <Input
                                    type="datetime-local"
                                    value={when}
                                    onChange={(event) => setWhen(event.target.value)}
                                />
                            </Field>
                        )}
                        <Field label="Time zone">
                            <Select
                                value={zone}
                                onChange={(event) => setZone(event.target.value)}
                                options={[...new Set([zone, ...ZONES])].map((item) => [
                                    item,
                                    item.replace(/_/g, ' '),
                                ])}
                            />
                        </Field>
                    </div>
                    {offering && (
                        <fieldset className="fieldset">
                            <legend className="field__label">Times to choose from</legend>
                            <div className="stack stack--12">
                                <div className="grid-2">
                                    {times.map((value, index) => (
                                        <Input
                                            key={index}
                                            type="datetime-local"
                                            aria-label={`Time ${index + 1}`}
                                            value={value}
                                            onChange={(event) =>
                                                setTimes(
                                                    times.map((old, at) =>
                                                        at === index ? event.target.value : old,
                                                    ),
                                                )
                                            }
                                        />
                                    ))}
                                </div>
                                {checked && noTimes && (
                                    <p className="field__error">
                                        Add at least one time that is still to come.
                                    </p>
                                )}
                                {times.length < 10 && (
                                    <div>
                                        <Button
                                            size="sm"
                                            icon={<Plus size={14} />}
                                            onClick={() => setTimes([...times, ''])}
                                        >
                                            Add a time
                                        </Button>
                                    </div>
                                )}
                                <p className="field__hint">
                                    Times when an interviewer is already busy are left out. The
                                    invite goes out as soon as the candidate chooses.
                                </p>
                            </div>
                        </fieldset>
                    )}
                    {!offering && start && zone !== localTimeZone() && (
                        <Note>That is {dateTime(start)} for you.</Note>
                    )}
                    {!offering && inPast && <Note tone="warn">This time has already passed.</Note>}
                    <Field label="Place or video link" hint="Goes into the invite.">
                        <Input
                            value={form.location}
                            onChange={(event) => set({ location: event.target.value })}
                            placeholder="https://meet.google.com/… or an address"
                        />
                    </Field>
                    <fieldset className="fieldset">
                        <legend className="field__label">Interviewers</legend>
                        <div className="stack stack--8">
                            {members.map((item) => (
                                <Checkbox
                                    key={item._id}
                                    checked={form.interviewerIds.includes(item.user!.id)}
                                    onChange={(event) =>
                                        set({
                                            interviewerIds: event.target.checked
                                                ? [...form.interviewerIds, item.user!.id]
                                                : form.interviewerIds.filter(
                                                      (id) => id !== item.user!.id,
                                                  ),
                                        })
                                    }
                                >
                                    {item.user!.name}
                                </Checkbox>
                            ))}
                        </div>
                    </fieldset>
                    <Field label="Title" optional>
                        <Input
                            value={form.title}
                            onChange={(event) => set({ title: event.target.value })}
                            placeholder={`${typeLabel} interview`}
                        />
                    </Field>
                    <Field
                        label="Notes for interviewers"
                        optional
                        hint="Candidates never see these."
                    >
                        <Textarea
                            value={form.notes}
                            onChange={(event) => set({ notes: event.target.value })}
                        />
                    </Field>
                    {save.error && <Note tone="danger">{save.error.message}</Note>}
                </div>
                <div className="dialog__foot">
                    <Button onClick={onClose}>Cancel</Button>
                    <Button type="submit" variant="primary" busy={save.isPending}>
                        {interview || offering ? 'Save' : 'Plan interview'}
                    </Button>
                </div>
            </form>
        </Dialog>
    );
}

function PersonPicker({
    chosen,
    onChoose,
    missing,
}: {
    chosen?: Pick<Candidate, '_id' | 'name'>;
    onChoose: (person: Candidate | undefined) => void;
    missing: boolean;
}) {
    const [text, setText] = useState('');
    const found = useQuery({
        queryKey: ['candidates', 'pick', text],
        queryFn: () => getCandidates({ search: text || undefined, limit: 6, sort: '-updatedAt' }),
        enabled: !chosen,
        placeholderData: (previous) => previous,
    });
    if (chosen) {
        return (
            <div className="row row--between">
                <span>
                    With <span className="strong">{chosen.name}</span>
                </span>
                <Button size="sm" onClick={() => onChoose(undefined)}>
                    Change
                </Button>
            </div>
        );
    }
    return (
        <div className="stack stack--8">
            <SearchInput
                label="Find the candidate"
                value={text}
                onChange={(event) => setText(event.target.value)}
            />
            {missing && <p className="field__error">Choose who the interview is with.</p>}
            <ul className="panel list">
                {found.data?.data.map((person) => (
                    <li key={person._id}>
                        <button type="button" className="pick" onClick={() => onChoose(person)}>
                            <span className="strong">{person.name}</span>
                            <span className="caption block">{person.headline}</span>
                        </button>
                    </li>
                ))}
                {found.data?.data.length === 0 && (
                    <li className="list__row muted">Nobody matches.</li>
                )}
            </ul>
        </div>
    );
}
