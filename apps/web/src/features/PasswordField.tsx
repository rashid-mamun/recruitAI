import { useState } from 'react';
import { Check, Circle } from 'lucide-react';
import { Checkbox, Field, Input } from '@/ui';

const RULES: ReadonlyArray<readonly [string, (value: string) => boolean]> = [
    ['8 characters or more', (value) => value.length >= 8],
    ['A capital letter', (value) => /[A-Z]/.test(value)],
    ['A small letter', (value) => /[a-z]/.test(value)],
    ['A symbol, such as ! or #', (value) => /[^A-Za-z0-9]/.test(value)],
];

export const passwordIsGood = (value: string) => RULES.every(([, passes]) => passes(value));

/** A new password, with the rules shown before the server can refuse it. */
export function NewPasswordField({
    value,
    onChange,
    error,
}: {
    value: string;
    onChange: (value: string) => void;
    error?: string | null;
}) {
    const [shown, setShown] = useState(false);
    return (
        <div className="stack stack--8">
            <Field
                label="Password"
                error={error}
                hint={
                    <span className="rules">
                        {RULES.map(([text, passes]) => {
                            const done = passes(value);
                            return (
                                <span key={text} className={done ? 'rules__done' : ''}>
                                    {done ? <Check size={12} /> : <Circle size={12} />} {text}
                                    {done && <span className="sr-only">, done</span>}
                                </span>
                            );
                        })}
                    </span>
                }
            >
                <Input
                    type={shown ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={value}
                    onChange={(event) => onChange(event.target.value)}
                />
            </Field>
            <Checkbox checked={shown} onChange={(event) => setShown(event.target.checked)}>
                Show password
            </Checkbox>
        </div>
    );
}
