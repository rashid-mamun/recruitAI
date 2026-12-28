import { useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import {
    ApiError,
    createCandidate,
    getJobs,
    importCandidates,
    readResume,
    type CandidateInput,
    type FileUpload,
} from '@/services/api';
import {
    Button,
    Checkbox,
    Dialog,
    Field,
    FileDrop,
    Note,
    Pill,
    Select,
    Toggles,
    toast,
} from '@/ui';
import { saveBlob, toUpload } from '@/utils/files';
import { BLANK_PERSON, PersonFields } from './PersonFields';
import type { ImportResult } from '@/types';

export function AddCandidatesButton({
    jobId,
    variant,
}: {
    jobId?: string;
    variant?: 'primary' | 'secondary';
}) {
    const { canEdit } = useAuth();
    const [open, setOpen] = useState(false);
    if (!canEdit) return null;
    return (
        <>
            <Button variant={variant} icon={<Plus size={16} />} onClick={() => setOpen(true)}>
                <span>
                    Add<span className="icon-on-phone"> candidates</span>
                </span>
            </Button>
            {open && <AddCandidates jobId={jobId} onClose={() => setOpen(false)} />}
        </>
    );
}

export function AddCandidates({
    jobId: fixedJobId,
    onClose,
}: {
    jobId?: string;
    onClose: () => void;
}) {
    const [way, setWay] = useState<'one' | 'csv'>('one');
    const [chosen, setChosen] = useState('');
    const jobs = useQuery({
        queryKey: ['jobs'],
        queryFn: () => getJobs(),
        enabled: !fixedJobId,
    });
    const jobId = fixedJobId ?? (chosen || jobs.data?.[0]?._id || '');
    const Form = way === 'one' ? OnePerson : CsvFile;
    return (
        <Dialog title="Add candidates" look="side" onClose={onClose}>
            <Form
                jobId={jobId}
                onClose={onClose}
                top={
                    <>
                        <Toggles
                            label="How to add"
                            value={way}
                            options={[
                                ['one', 'One person'],
                                ['csv', 'CSV file'],
                            ]}
                            onChange={setWay}
                        />
                        {!fixedJobId && (
                            <Field label="Role">
                                <Select
                                    value={jobId}
                                    onChange={(event) => setChosen(event.target.value)}
                                    options={(jobs.data ?? []).map((job) => [job._id, job.title])}
                                />
                            </Field>
                        )}
                        {jobs.data?.length === 0 && (
                            <Note tone="warn">Create a role first, then add people to it.</Note>
                        )}
                    </>
                }
            />
        </Dialog>
    );
}

interface FormProps {
    jobId: string;
    top: ReactNode;
    onClose: () => void;
}

function OnePerson({ jobId, top, onClose }: FormProps) {
    const navigate = useNavigate();
    const [form, setForm] = useState(BLANK_PERSON);
    const [resume, setResume] = useState<FileUpload>();
    const [score, setScore] = useState(true);
    const [checked, setChecked] = useState(false);
    const set = (changes: Partial<CandidateInput>) =>
        setForm((current) => ({ ...current, ...changes }));

    const read = useMutation({
        mutationFn: async (file: File) => {
            const upload = await toUpload(file);
            return { upload, ...(await readResume(upload)) };
        },
        meta: { quiet: true },
        onSuccess: ({ upload, draft }) => {
            setResume(upload);
            // Never replace what the person already typed.
            setForm((current) => {
                const next: Record<string, unknown> = { ...current };
                for (const [key, value] of Object.entries(draft)) {
                    const typed = next[key];
                    if (value && (!typed || (Array.isArray(typed) && !typed.length))) {
                        next[key] = value;
                    }
                }
                return next as unknown as CandidateInput;
            });
        },
    });
    const add = useMutation({
        mutationFn: () => createCandidate({ ...form, jobId, resume, score }),
        meta: { quiet: true },
        onSuccess: (person) => {
            toast.success(`${person.name} was added.`, {
                label: 'Open profile',
                run: () => navigate(`/candidates/${person._id}`),
            });
            onClose();
        },
    });
    const submit = (event: FormEvent) => {
        event.preventDefault();
        setChecked(true);
        if (form.name.trim().length >= 2 && jobId) add.mutate();
    };

    return (
        <form onSubmit={submit} noValidate>
            <div className="dialog__body stack">
                {top}
                <FileDrop
                    accept=".pdf,.docx,.txt"
                    title={resume ? 'Change resume' : 'Choose resume'}
                    hint={
                        resume
                            ? `${resume.filename} will be saved with this person.`
                            : 'PDF, Word or text. It fills in the form, and you check it.'
                    }
                    busy={read.isPending}
                    onFile={(file) => read.mutate(file)}
                />
                {read.error && <Note tone="danger">{read.error.message}</Note>}
                {read.data && !read.data.readable && (
                    <Note tone="warn">
                        No text could be read from this file. It will be attached, so please type
                        the details.
                    </Note>
                )}
                <PersonFields form={form} onChange={set} checked={checked} />
                <Checkbox checked={score} onChange={(event) => setScore(event.target.checked)}>
                    Score against this role after adding
                </Checkbox>
                {add.error && (
                    <Note tone="danger">
                        {add.error instanceof ApiError && add.error.code === 'CANDIDATE_EXISTS'
                            ? 'Someone with this email or LinkedIn is already in this role.'
                            : add.error.message}
                    </Note>
                )}
            </div>
            <div className="dialog__foot">
                <Button onClick={onClose}>Cancel</Button>
                <Button type="submit" variant="primary" busy={add.isPending} disabled={!jobId}>
                    Add candidate
                </Button>
            </div>
        </form>
    );
}

const EXAMPLE = `Name,Email,Phone,Title,Company,Location,LinkedIn,Skills
Ayesha Rahman,ayesha@example.com,+8801700000000,Backend Engineer,Example Ltd,Dhaka,https://linkedin.com/in/example,"Node.js, MongoDB"
`;

const ROW_LABELS: Record<ImportResult['rows'][number]['status'], string> = {
    ready: 'Ready',
    duplicate: 'Skipped',
    invalid: 'Fix needed',
};

function CsvFile({ jobId, top, onClose }: FormProps) {
    const [file, setFile] = useState<{ name: string; csv: string }>();
    const [score, setScore] = useState(true);
    const check = useMutation({
        mutationFn: async (picked: File) => {
            const csv = await picked.text();
            const result = await importCandidates(jobId, { csv, preview: true });
            setFile({ name: picked.name, csv });
            return result;
        },
        meta: { quiet: true },
    });
    const add = useMutation({
        mutationFn: () => importCandidates(jobId, { csv: file!.csv, preview: false, score }),
        meta: { quiet: true },
        onSuccess: ({ added }) => {
            toast.success(`${added} ${added === 1 ? 'candidate was' : 'candidates were'} added.`);
            onClose();
        },
    });
    const result = check.data;
    const error = check.error ?? add.error;
    const skipped = result ? result.rows.length - result.ready : 0;

    return (
        <>
            <div className="dialog__body stack">
                {top}
                <FileDrop
                    accept=".csv,text/csv"
                    title={file ? 'Change file' : 'Choose CSV file'}
                    hint={file?.name ?? 'Up to 500 people. Only a Name column is required.'}
                    busy={check.isPending}
                    onFile={(picked) => jobId && check.mutate(picked)}
                />
                <button
                    type="button"
                    className="link-btn"
                    onClick={() =>
                        saveBlob(new Blob([EXAMPLE], { type: 'text/csv' }), 'example.csv')
                    }
                >
                    Download an example file
                </button>
                {error && <Note tone="danger">{error.message}</Note>}
                {result && (
                    <>
                        <p className="strong" role="status">
                            {result.ready} ready to add
                            {skipped > 0 && `, ${skipped} will be skipped`}
                        </p>
                        {result.ignoredColumns.length > 0 && (
                            <Note>Columns not used: {result.ignoredColumns.join(', ')}.</Note>
                        )}
                        <div className="panel table-wrap">
                            <table className="table">
                                <thead>
                                    <tr>
                                        <th scope="col">Line</th>
                                        <th scope="col">Person</th>
                                        <th scope="col">Result</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {result.rows.map((row) => (
                                        <tr key={row.line}>
                                            <td>{row.line}</td>
                                            <td>
                                                {row.name || 'No name'}
                                                <span className="caption block">{row.email}</span>
                                            </td>
                                            <td>
                                                <Pill
                                                    tone={
                                                        row.status === 'ready'
                                                            ? 'good'
                                                            : row.status === 'invalid'
                                                              ? 'danger'
                                                              : undefined
                                                    }
                                                >
                                                    {ROW_LABELS[row.status]}
                                                </Pill>
                                                {row.problem && (
                                                    <span className="caption block">
                                                        {row.problem}
                                                    </span>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <Checkbox
                            checked={score}
                            onChange={(event) => setScore(event.target.checked)}
                        >
                            Score everyone against this role after adding
                        </Checkbox>
                    </>
                )}
            </div>
            <div className="dialog__foot">
                <Button onClick={onClose}>Cancel</Button>
                <Button
                    variant="primary"
                    disabled={!result?.ready}
                    busy={add.isPending}
                    onClick={() => add.mutate()}
                >
                    {result?.ready ? `Add ${result.ready}` : 'Add'}
                </Button>
            </div>
        </>
    );
}
