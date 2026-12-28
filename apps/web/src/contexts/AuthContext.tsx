import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useState,
    type ReactNode,
} from 'react';
import { useNavigate } from 'react-router-dom';
import * as auth from '@/services/auth';
import { ApiError } from '@/services/api';
import { queryClient } from '@/services/queryClient';
import { Button, Empty } from '@/ui';
import type { User } from '@/types';

interface AuthValue {
    user: User | null;
    isLoading: boolean;
    /** Owners, admins and recruiters. */
    canEdit: boolean;
    /** Owners and admins. */
    canManage: boolean;
    isInterviewer: boolean;
    /** Run a sign-in request, then open the page the person came for. */
    signIn: (request: Promise<void>, next?: string) => Promise<void>;
    switchWorkspace: (organizationId: string) => Promise<void>;
    /** Read the profile again after it changed. */
    reload: () => Promise<void>;
    logout: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
    const navigate = useNavigate();

    const load = useCallback(async () => {
        if (!auth.getToken()) return setState('ready');
        setState('loading');
        try {
            setUser(await auth.getMe());
            setState('ready');
        } catch (error) {
            // A server that is waking up must not sign anyone out.
            const refused = error instanceof ApiError && error.status === 401;
            if (refused) await auth.logout(false);
            setState(refused ? 'ready' : 'failed');
        }
    }, []);
    useEffect(() => void load(), [load]);

    const value = useMemo<AuthValue>(() => {
        const role = user?.workspaceRole ?? '';
        const signIn = async (request: Promise<void>, next = '/today') => {
            await request;
            queryClient.clear();
            setUser(await auth.getMe());
            navigate(next, { replace: true });
        };
        return {
            user,
            isLoading: state === 'loading',
            canEdit: ['owner', 'admin', 'recruiter'].includes(role),
            canManage: ['owner', 'admin'].includes(role),
            isInterviewer: role === 'interviewer',
            signIn,
            switchWorkspace: (organizationId) => signIn(auth.switchWorkspace(organizationId)),
            reload: async () => setUser(await auth.getMe()),
            logout: () => void auth.logout(),
        };
    }, [user, state, navigate]);

    if (state === 'failed') {
        return (
            <main className="full-page">
                <Empty
                    title="The server did not answer"
                    action={
                        <Button variant="primary" onClick={() => void load()}>
                            Try again
                        </Button>
                    }
                >
                    You are still signed in. It may need a minute to start.
                </Empty>
            </main>
        );
    }
    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
    const value = useContext(AuthContext);
    if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
    return value;
}
