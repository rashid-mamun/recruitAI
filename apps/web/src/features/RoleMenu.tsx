import { useState, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Archive, Copy, Ellipsis, Pause, Pencil, Play } from 'lucide-react';
import { archiveJob, duplicateJob, restoreJob, updateJob } from '@/services/api';
import { IconButton, Menu, MenuItem, MenuLine, toast } from '@/ui';
import { RoleForm } from './RoleForm';
import type { Job } from '@/types';

export function RoleMenu({
    job,
    onArchived,
    first,
    variant,
}: {
    job: Job;
    onArchived?: () => void;
    /** Items that come before the usual ones. */
    first?: ReactNode;
    variant?: 'secondary';
}) {
    const navigate = useNavigate();
    const [editing, setEditing] = useState(false);
    const restore = useMutation({ mutationFn: () => restoreJob(job._id) });
    const archive = useMutation({
        mutationFn: () => archiveJob(job._id),
        onSuccess: () => {
            toast.success(`${job.title} is archived.`, { label: 'Undo', run: restore.mutate });
            onArchived?.();
        },
    });
    const copy = useMutation({
        mutationFn: () => duplicateJob(job._id),
        onSuccess: (created) => {
            toast.success('Copied. The new role is paused until you start it.');
            navigate(`/jobs/${created._id}?tab=brief`);
        },
    });
    const paused = job.status !== 'active';
    const toggle = useMutation({
        mutationFn: () => updateJob(job._id, { status: paused ? 'active' : 'paused' }),
        onSuccess: () => toast.success(paused ? 'Role is active.' : 'Role is paused.'),
    });

    return (
        <>
            <Menu
                trigger={
                    <IconButton
                        label={`Actions for ${job.title}`}
                        variant={variant}
                        icon={<Ellipsis size={18} />}
                    />
                }
            >
                {first}
                <MenuItem icon={<Pencil size={16} />} onSelect={() => setEditing(true)}>
                    Edit
                </MenuItem>
                <MenuItem
                    icon={paused ? <Play size={16} /> : <Pause size={16} />}
                    onSelect={toggle.mutate}
                >
                    {paused ? 'Make active' : 'Pause'}
                </MenuItem>
                <MenuItem icon={<Copy size={16} />} onSelect={copy.mutate}>
                    Make a copy
                </MenuItem>
                <MenuLine />
                <MenuItem icon={<Archive size={16} />} onSelect={archive.mutate}>
                    Archive
                </MenuItem>
            </Menu>
            {editing && <RoleForm job={job} onClose={() => setEditing(false)} />}
        </>
    );
}
