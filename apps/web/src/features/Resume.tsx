import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Download, ExternalLink, Upload } from 'lucide-react';
import { PHONE, useMedia } from '@/hooks/useMedia';
import { downloadFile, getFiles, readFile, uploadResume } from '@/services/api';
import { Button, FileDrop, FilePick, Loading, Panel, toast } from '@/ui';
import { shortDate } from '@/utils/dates';
import type { Candidate, FileAsset } from '@/types';

const ACCEPT = '.pdf,.docx,.txt';

/** The newest resume, shown in the page so nobody has to download it to read it. */
export function Resume({ person, canEdit }: { person: Candidate; canEdit: boolean }) {
    const phone = useMedia(PHONE);
    const files = useQuery({
        queryKey: ['files', 'candidate', person._id],
        queryFn: () => getFiles('candidate', person._id),
    });
    const upload = useMutation({
        mutationFn: (file: File) => uploadResume(person._id, file),
        onSuccess: () => toast.success('Resume saved.'),
    });
    const download = useMutation({ mutationFn: downloadFile });
    const resumes = (files.data ?? []).filter((file) => file.kind === 'resume');
    const [resume, ...older] = resumes;

    return (
        <Panel
            title="Resume"
            flush
            actions={
                resume && (
                    <>
                        {canEdit && (
                            <FilePick
                                accept={ACCEPT}
                                busy={upload.isPending}
                                icon={<Upload size={16} />}
                                onFile={(file) => upload.mutate(file)}
                            >
                                Replace
                            </FilePick>
                        )}
                        <Button
                            variant="link"
                            icon={<Download size={16} />}
                            busy={download.isPending}
                            onClick={() => download.mutate(resume)}
                        >
                            Download
                        </Button>
                    </>
                )
            }
        >
            {files.isPending ? (
                <Loading rows={4} />
            ) : resume ? (
                <>
                    {phone ? (
                        <OnPhone file={resume} text={person.resumeText} />
                    ) : (
                        <Preview key={resume._id} file={resume} text={person.resumeText} />
                    )}
                    {older.length > 0 && (
                        <details className="fold">
                            <summary className="list__row small">
                                Older resumes ({older.length})
                            </summary>
                            <ul className="list list--top">
                                {older.map((file) => (
                                    <li key={file._id} className="list__row">
                                        <span className="grow truncate small">
                                            {file.filename}
                                            <span className="caption block">
                                                {shortDate(file.createdAt)}
                                            </span>
                                        </span>
                                        <Button
                                            size="sm"
                                            variant="link"
                                            aria-label={`Download ${file.filename}`}
                                            onClick={() => download.mutate(file)}
                                        >
                                            Download
                                        </Button>
                                    </li>
                                ))}
                            </ul>
                        </details>
                    )}
                </>
            ) : (
                <div className="panel__body">
                    {canEdit ? (
                        <FileDrop
                            accept={ACCEPT}
                            title="Upload resume"
                            hint="PDF, Word or text, up to 5 MB."
                            busy={upload.isPending}
                            onFile={(file) => upload.mutate(file)}
                        />
                    ) : (
                        <p className="muted">No resume.</p>
                    )}
                </div>
            )}
        </Panel>
    );
}

const isPdf = (file: FileAsset) => file.mimeType === 'application/pdf';

/** Some browsers cannot show a PDF inside a page. They get the text of it. */
const showsPdf = () => navigator.pdfViewerEnabled !== false;

/** Always read as a PDF. The type somebody gave the file on upload is not trusted. */
const asPdf = async (file: FileAsset) =>
    URL.createObjectURL(new Blob([await readFile(file)], { type: 'application/pdf' }));

function Preview({ file, text }: { file: FileAsset; text?: string }) {
    const pdf = isPdf(file) && showsPdf();
    const content = useQuery({
        queryKey: ['file', file._id],
        queryFn: () => readFile(file),
        enabled: pdf,
        // A file never changes. A new resume is a new file.
        staleTime: 'static',
        gcTime: 60_000,
    });
    const url = useMemo(
        () =>
            content.data &&
            URL.createObjectURL(new Blob([content.data], { type: 'application/pdf' })),
        [content.data],
    );
    useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

    if (!pdf || content.error) return <Paper text={text} />;
    if (!url) return <Loading rows={6} />;
    return (
        <iframe
            className="resume"
            src={`${url}#toolbar=0&navpanes=0&view=FitH`}
            title={`Resume: ${file.filename}`}
        />
    );
}

const Paper = ({ text }: { text?: string }) => (
    <div className="paper-well" tabIndex={0} role="region" aria-label="Text of the resume">
        <div className="paper">
            {text?.trim() ? (
                <p className="prewrap">{text.trim()}</p>
            ) : (
                <p>The text of this file could not be read. Download it to open it.</p>
            )}
        </div>
    </div>
);

/** A phone shows a PDF badly inside a page, so it opens on its own. */
function OnPhone({ file, text }: { file: FileAsset; text?: string }) {
    const [reading, setReading] = useState(false);
    const open = useMutation({
        mutationFn: async (tab: Window | null) => {
            const url = await asPdf(file).catch((error) => {
                tab?.close();
                throw error;
            });
            if (tab) tab.location.href = url;
            else window.location.assign(url);
        },
    });
    return (
        <>
            <div className="list__row">
                <span className="grow truncate">
                    {file.filename}
                    <span className="caption block">{shortDate(file.createdAt)}</span>
                </span>
                {isPdf(file) ? (
                    <Button
                        icon={<ExternalLink size={16} />}
                        busy={open.isPending}
                        // Opened before the file is there, or the browser takes it for an advert.
                        onClick={() => open.mutate(window.open('', '_blank'))}
                    >
                        Open
                    </Button>
                ) : (
                    <Button aria-expanded={reading} onClick={() => setReading(!reading)}>
                        {reading ? 'Close' : 'Read'}
                    </Button>
                )}
            </div>
            {reading && <Paper text={text} />}
        </>
    );
}
