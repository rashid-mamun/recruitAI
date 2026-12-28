import { useEffect, useRef } from 'react';
import { loginWithGoogle } from '@/services/auth';

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
const SCRIPT = 'https://accounts.google.com/gsi/client';

let loading: Promise<void> | undefined;
const loadGoogle = () =>
    (loading ??= new Promise<void>((resolve, reject) => {
        const script = document.createElement('script');
        script.src = SCRIPT;
        script.async = true;
        script.onload = () => resolve();
        script.onerror = () => {
            loading = undefined;
            reject(new Error('Google sign-in did not load. Please use your email and password.'));
        };
        document.head.appendChild(script);
    }));

/** Google's own button. Nothing shows when the site has no Google client ID. */
export function GoogleSignIn({
    onSignIn,
    onError,
}: {
    onSignIn: (request: Promise<void>) => void;
    onError: (message: string) => void;
}) {
    const box = useRef<HTMLDivElement>(null);
    const latest = useRef({ onSignIn, onError });
    latest.current = { onSignIn, onError };

    useEffect(() => {
        if (!CLIENT_ID) return;
        let active = true;
        loadGoogle()
            .then(() => {
                if (!active || !box.current || !window.google) return;
                window.google.accounts.id.initialize({
                    client_id: CLIENT_ID,
                    callback: ({ credential }) => {
                        if (credential) latest.current.onSignIn(loginWithGoogle(credential));
                        else latest.current.onError('Google did not confirm who you are.');
                    },
                });
                box.current.replaceChildren();
                window.google.accounts.id.renderButton(box.current, {
                    theme: 'outline',
                    size: 'large',
                    text: 'continue_with',
                    width: box.current.clientWidth,
                });
            })
            .catch((error: Error) => active && latest.current.onError(error.message));
        return () => {
            active = false;
        };
    }, []);

    if (!CLIENT_ID) return null;
    return (
        <>
            <p className="or">or</p>
            <div ref={box} className="google" />
        </>
    );
}
