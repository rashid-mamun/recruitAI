import { useMutation } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { sendVerification } from '@/services/auth';
import { Button, Note, toast } from '@/ui';

/** Shown until the person opens the link we emailed them. */
export function VerifyBanner() {
    const { user, isInterviewer } = useAuth();
    const send = useMutation({
        mutationFn: sendVerification,
        onSuccess: () => toast.success(`Link sent to ${user?.email}. Check spam as well.`),
    });
    if (!user?.needsVerification || isInterviewer) return null;
    return (
        <div className="gap-below">
            <Note tone="warn">
                <div className="row row--between row--wrap">
                    <span>
                        Confirm {user.email} so you can invite people, publish roles and write to
                        candidates.
                    </span>
                    <Button size="sm" busy={send.isPending} onClick={() => send.mutate()}>
                        Email me the link
                    </Button>
                </div>
            </Note>
        </div>
    );
}
