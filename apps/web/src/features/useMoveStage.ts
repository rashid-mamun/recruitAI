import { useMutation } from '@tanstack/react-query';
import { updateCandidate } from '@/services/api';
import { queryClient } from '@/services/queryClient';
import { toast } from '@/ui';
import { stageLabel } from '@/utils/stages';
import type { Candidate, CandidateStatus } from '@/types';

type Person = Pick<Candidate, '_id' | 'name' | 'status' | 'jobId'>;

/** Move a candidate at once on screen, save it, and offer to take it back. */
export function useMoveStage() {
    const { mutate } = useMutation({
        mutationFn: ({ person, to }: { person: Person; to: CandidateStatus; undo?: boolean }) =>
            updateCandidate(person._id, { status: to }),
        onMutate: ({ person, to }) =>
            queryClient.setQueryData<Candidate[]>(['job-candidates', person.jobId], (people) =>
                people?.map((item) => (item._id === person._id ? { ...item, status: to } : item)),
            ),
        onSuccess: (_saved, { person, to, undo }) => {
            if (undo) return;
            const back = person.status === 'sourced' ? 'new' : person.status;
            toast.success(`${person.name} moved to ${stageLabel(to)}.`, {
                label: 'Undo',
                run: () => mutate({ person: { ...person, status: to }, to: back, undo: true }),
            });
        },
        onError: () => void queryClient.invalidateQueries({ queryKey: ['job-candidates'] }),
    });
    return (person: Person, to: CandidateStatus) => mutate({ person, to });
}
