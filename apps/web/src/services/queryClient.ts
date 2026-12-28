import { MutationCache, QueryClient } from '@tanstack/react-query';
import { ApiError } from '@/services/api';
import { toast } from '@/ui';

declare module '@tanstack/react-query' {
    interface Register {
        /** `quiet` means the form shows the error itself. */
        mutationMeta: { quiet?: boolean };
    }
}

export const queryClient: QueryClient = new QueryClient({
    defaultOptions: {
        queries: {
            staleTime: 30_000,
            // A refusal will not change by asking again; a lost connection may.
            retry: (count, error) =>
                count < 2 && !(error instanceof ApiError && error.status && error.status < 500),
        },
    },
    mutationCache: new MutationCache({
        // One change can show up in several places, so refresh whatever is on screen.
        onSuccess: () => void queryClient.invalidateQueries(),
        onError: (error, _variables, _context, mutation) => {
            if (!mutation.meta?.quiet) toast.error(error.message);
        },
    }),
});
