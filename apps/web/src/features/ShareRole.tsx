import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Share2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { publishJob } from '@/services/api';
import { Button, Dialog, Note, toast } from '@/ui';
import { CopyLink } from './CopyLink';
import type { Job } from '@/types';

export const careersUrl = (slug: string, jobId?: string) =>
    `${window.location.origin}/careers/${slug}${jobId ? `/${jobId}` : ''}`;

const PLACES = [
    ['LinkedIn', (url: string) => `https://www.linkedin.com/sharing/share-offsite/?url=${url}`],
    ['Facebook', (url: string) => `https://www.facebook.com/sharer/sharer.php?u=${url}`],
    ['WhatsApp', (url: string, title: string) => `https://wa.me/?text=${title}%20${url}`],
] as const;

/** Put a role on the public careers page, and share its link. */
export function ShareRole({ job }: { job: Job }) {
    const [open, setOpen] = useState(false);
    return (
        <>
            <Button icon={<Share2 size={16} />} onClick={() => setOpen(true)}>
                {isLive(job) ? 'Share link' : 'Publish'}
            </Button>
            {open && <ShareDialog job={job} onClose={() => setOpen(false)} />}
        </>
    );
}

export const isLive = (job: Job) => Boolean(job.isPublic && job.status === 'active');

export function ShareDialog({ job, onClose }: { job: Job; onClose: () => void }) {
    const { user } = useAuth();
    const publish = useMutation({
        mutationFn: (isPublic: boolean) => publishJob(job._id, isPublic),
        meta: { quiet: true },
        onSuccess: ({ isPublic }) =>
            toast.success(isPublic ? 'People can now apply.' : 'The public page is closed.'),
    });
    const url = careersUrl(user?.organization?.slug ?? '', job._id);
    const active = job.status === 'active';
    const live = isLive(job);

    return (
        <Dialog
            title={live ? 'This role is public' : 'Publish this role'}
            description={
                live
                    ? 'Anyone with the link can read it and apply. Applications arrive in the pipeline.'
                    : 'It gets its own page with a form, where people apply with their resume.'
            }
            onClose={onClose}
        >
            <div className="dialog__body stack">
                {!active && (
                    <Note tone="warn">
                        Make the role active first. Only active roles take applications.
                    </Note>
                )}
                {publish.error && <Note tone="danger">{publish.error.message}</Note>}
                {live ? (
                    <>
                        <CopyLink label="Link to share" url={url} />
                        <div className="row row--wrap">
                            <span className="muted">Post it on</span>
                            {PLACES.map(([name, address]) => (
                                <a
                                    key={name}
                                    className="btn btn--secondary btn--sm"
                                    href={address(
                                        encodeURIComponent(url),
                                        encodeURIComponent(job.title),
                                    )}
                                    target="_blank"
                                    rel="noreferrer"
                                >
                                    {name}
                                </a>
                            ))}
                        </div>
                    </>
                ) : (
                    <p className="muted">
                        The page shows the title, place, description and requirements from the Brief
                        tab. Your text about the company comes from{' '}
                        <Link to="/settings/careers">Settings</Link>.
                    </p>
                )}
            </div>
            <div className="dialog__foot">
                {live ? (
                    <>
                        <Button busy={publish.isPending} onClick={() => publish.mutate(false)}>
                            Stop applications
                        </Button>
                        <a className="btn btn--primary" href={url} target="_blank" rel="noreferrer">
                            Open the page
                        </a>
                    </>
                ) : (
                    <>
                        <Button onClick={onClose}>Cancel</Button>
                        <Button
                            variant="primary"
                            busy={publish.isPending}
                            disabled={!active}
                            onClick={() => publish.mutate(true)}
                        >
                            Publish
                        </Button>
                    </>
                )}
            </div>
        </Dialog>
    );
}
