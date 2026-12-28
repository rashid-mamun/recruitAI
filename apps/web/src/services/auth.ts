import { api } from './api';
import type { User } from '@/types';

const TOKEN_KEY = 'recruit-ai-token';
const LEGACY_TOKEN_KEY = 'token';
const REFRESH_TOKEN_KEY = 'recruit-ai-refresh-token';

export function getToken(): string | null {
    const token = localStorage.getItem(TOKEN_KEY) || localStorage.getItem(LEGACY_TOKEN_KEY);
    if (token && !localStorage.getItem(TOKEN_KEY)) {
        localStorage.setItem(TOKEN_KEY, token);
        localStorage.removeItem(LEGACY_TOKEN_KEY);
    }
    return token;
}

function keepTokens(payload: { token?: string; refreshToken?: string }) {
    if (!payload?.token) throw new Error('Sign-in failed. Please try again.');
    localStorage.setItem(TOKEN_KEY, payload.token);
    if (payload.refreshToken) localStorage.setItem(REFRESH_TOKEN_KEY, payload.refreshToken);
}

const signInWith = async (path: string, body: unknown) => {
    const { data } = await api.post(`/api/auth/${path}`, body);
    keepTokens(data.data ?? data);
};

export const login = (email: string, password: string) => signInWith('login', { email, password });
export const loginWithGoogle = (credential: string) => signInWith('google', { credential });
/** With an invite the new account joins that workspace instead of getting its own. */
export const register = (dto: {
    name: string;
    email: string;
    password: string;
    inviteToken?: string;
}) => signInWith('register', dto);
export const switchWorkspace = (organizationId: string) =>
    signInWith('switch-workspace', { organizationId });

export async function getMe(): Promise<User> {
    const { data } = await api.get('/api/auth/me');
    const user = data.data?.user ?? data.data ?? data.user;
    return { ...user, id: user.id ?? user._id };
}

export async function requestPasswordReset(email: string): Promise<{ message: string }> {
    const res = await api.post('/api/auth/password-reset/request', { email });
    return res.data?.data;
}

export async function confirmPasswordReset(token: string, password: string): Promise<void> {
    await api.post('/api/auth/password-reset/confirm', { token, password });
}

export const sendVerification = () => api.post('/api/auth/verify-email/send');
export const verifyEmail = (key: string) => api.post('/api/auth/verify-email', { key });

export async function logout(redirect = true) {
    const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY);
    try {
        if (refreshToken) {
            await api.post('/api/auth/logout', { refreshToken });
        }
    } catch {
        // Local logout should still complete if the session is already expired.
    }
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(LEGACY_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    if (redirect) {
        window.location.href = '/login';
    }
}
