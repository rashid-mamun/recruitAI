import { useEffect } from 'react';
import { useMutation } from '@tanstack/react-query';
import { shareBookingLink } from '@/services/api';
import { Dialog, Loading, Note } from '@/ui';
import { CopyLink } from './CopyLink';
import type { Interview } from '@/types';

/** The link where the candidate chooses a time, for sharing without email. */
export function BookingLink({ interview, onClose }: { interview: Interview; onClose: () => void }) {
    const link = useMutation({
        mutationFn: () => shareBookingLink(interview._id, false),
        meta: { quiet: true },
    });
    const { mutate } = link;
    useEffect(() => mutate(), [mutate]);
    return (
        <Dialog
            title="Link to choose a time"
            description={`Send this to ${interview.candidateName ?? 'the candidate'} yourself.`}
            onClose={onClose}
        >
            <div className="dialog__body">
                {link.data ? (
                    <CopyLink
                        label="Link"
                        hint="It works until a time is chosen."
                        url={link.data.url}
                    />
                ) : link.error ? (
                    <Note tone="danger">{link.error.message}</Note>
                ) : (
                    <Loading rows={2} />
                )}
            </div>
        </Dialog>
    );
}
