import {
    cloneElement,
    forwardRef,
    useId,
    useRef,
    useState,
    type InputHTMLAttributes,
    type ReactElement,
    type ReactNode,
    type SelectHTMLAttributes,
    type TextareaHTMLAttributes,
} from 'react';
import { Search, X } from 'lucide-react';
import { Button } from './Button';

/** Label, help text and error for one control, wired up for screen readers. */
export function Field({
    label,
    hint,
    error,
    optional,
    children,
}: {
    label: string;
    hint?: ReactNode;
    error?: string | null;
    optional?: boolean;
    children: ReactElement;
}) {
    const id = useId();
    const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
    return (
        <div className="field">
            <label className="field__label" htmlFor={id}>
                {label} {optional && <span>(optional)</span>}
            </label>
            {cloneElement(children, {
                id,
                'aria-describedby': described || undefined,
                'aria-invalid': error ? true : undefined,
            })}
            {error && (
                <p className="field__error" id={`${id}-error`}>
                    {error}
                </p>
            )}
            {hint && (
                <p className="field__hint" id={`${id}-hint`}>
                    {hint}
                </p>
            )}
        </div>
    );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
    function Input({ className = '', ...rest }, ref) {
        return <input ref={ref} className={`input ${className}`} {...rest} />;
    },
);

export const Textarea = forwardRef<
    HTMLTextAreaElement,
    TextareaHTMLAttributes<HTMLTextAreaElement>
>(function Textarea({ className = '', ...rest }, ref) {
    return <textarea ref={ref} className={`input ${className}`} {...rest} />;
});

export function Select({
    options,
    className = '',
    ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & {
    options: ReadonlyArray<readonly [value: string, label: string]>;
}) {
    return (
        <select className={`input ${className}`} {...rest}>
            {options.map(([value, label]) => (
                <option key={value} value={value}>
                    {label}
                </option>
            ))}
        </select>
    );
}

export function SearchInput({
    label,
    ...rest
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
    return (
        <span className="search">
            <Search size={16} aria-hidden />
            <input
                type="search"
                className="input input--search"
                aria-label={label}
                placeholder={label}
                {...rest}
            />
        </span>
    );
}

export function Checkbox({
    children,
    ...rest
}: InputHTMLAttributes<HTMLInputElement> & { children: ReactNode }) {
    return (
        <label className="check">
            <input type="checkbox" {...rest} />
            <span>{children}</span>
        </label>
    );
}

/** A filter that is on or off. A cross shows how to clear it. */
export const OnOff = ({
    on,
    onChange,
    icon,
    children,
}: {
    on: boolean;
    onChange: (on: boolean) => void;
    icon?: ReactNode;
    children: ReactNode;
}) => (
    <button
        type="button"
        className="toggle toggle--on-off"
        aria-pressed={on}
        onClick={() => onChange(!on)}
    >
        {on ? <X size={16} aria-hidden /> : icon}
        {children}
    </button>
);

/** Options shown as buttons, for short lists where seeing every choice helps. */
export function Toggles<T extends string>({
    label,
    value,
    options,
    onChange,
}: {
    label: string;
    value: T;
    options: ReadonlyArray<readonly [value: T, label: string]>;
    onChange: (value: T) => void;
}) {
    return (
        <div className="toggles" role="group" aria-label={label}>
            {options.map(([key, text]) => (
                <button
                    key={key}
                    type="button"
                    className="toggle"
                    aria-pressed={key === value}
                    onClick={() => onChange(key)}
                >
                    {text}
                </button>
            ))}
        </div>
    );
}

/** A list of short texts, such as skills. Enter or a comma adds one, and so does leaving the box. */
export function TagInput({
    value,
    onChange,
    id,
    ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
    value: string[];
    onChange: (value: string[]) => void;
}) {
    const [text, setText] = useState('');
    const add = (raw: string) => {
        const added = raw
            .split(/[,\n]/)
            .map((item) => item.trim())
            .filter(Boolean);
        if (added.length) onChange([...new Set([...value, ...added])]);
        setText('');
    };
    return (
        <div className="stack stack--8">
            <Input
                id={id}
                value={text}
                onChange={(event) =>
                    event.target.value.includes(',')
                        ? add(event.target.value)
                        : setText(event.target.value)
                }
                onKeyDown={(event) => {
                    if (event.key !== 'Enter') return;
                    event.preventDefault();
                    add(text);
                }}
                onBlur={() => add(text)}
                {...rest}
            />
            {value.length > 0 && (
                <ul className="chips">
                    {value.map((item) => (
                        <li key={item} className="chip">
                            {item}
                            <button
                                type="button"
                                aria-label={`Remove ${item}`}
                                onClick={() => onChange(value.filter((other) => other !== item))}
                            >
                                <X size={14} />
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

/** Choose a file by clicking or dropping. */
/** A button that asks for a file, where a whole drop area is too much. */
export function FilePick({
    accept,
    busy,
    icon,
    variant = 'link',
    onFile,
    children,
}: {
    accept: string;
    busy?: boolean;
    icon?: ReactNode;
    variant?: 'link' | 'secondary';
    onFile: (file: File) => void;
    children: ReactNode;
}) {
    const input = useRef<HTMLInputElement>(null);
    return (
        <>
            <input
                ref={input}
                type="file"
                accept={accept}
                hidden
                onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (file) onFile(file);
                }}
            />
            <Button
                variant={variant}
                icon={icon}
                busy={busy}
                onClick={() => input.current?.click()}
            >
                {children}
            </Button>
        </>
    );
}

export function FileDrop({
    accept,
    title,
    hint,
    busy,
    onFile,
}: {
    accept: string;
    title: string;
    hint: string;
    busy?: boolean;
    onFile: (file: File) => void;
}) {
    const id = useId();
    const [over, setOver] = useState(false);
    return (
        <div
            className={`drop ${over ? 'drop--over' : ''}`}
            onDragOver={(event) => {
                event.preventDefault();
                setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(event) => {
                event.preventDefault();
                setOver(false);
                const file = event.dataTransfer.files[0];
                if (file && !busy) onFile(file);
            }}
        >
            <input
                id={id}
                type="file"
                accept={accept}
                className="sr-only"
                disabled={busy}
                onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = '';
                    if (file) onFile(file);
                }}
            />
            <label htmlFor={id} className="btn btn--secondary" aria-disabled={busy}>
                {busy && <span className="spinner" aria-hidden />}
                {title}
            </label>
            <p className="caption">{hint}</p>
        </div>
    );
}
