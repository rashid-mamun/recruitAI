import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, CircleAlert, CircleCheck, Info, Sparkles, TriangleAlert } from 'lucide-react';
import { stageLabel, stageTone } from '@/utils/stages';
import type { CandidateStatus } from '@/types';

export type Tone = 'good' | 'info' | 'warn' | 'danger' | 'ai';

export function usePageTitle(title: string | undefined) {
    useEffect(() => {
        document.title = title ? `${title} · RecruitAI` : 'RecruitAI';
    }, [title]);
}

export function PageHead({
    title,
    documentTitle,
    back,
    actions,
    inline,
    children,
}: {
    title: ReactNode;
    /** Needed when `title` is more than text. */
    documentTitle?: string;
    back?: { to: string; label: string };
    actions?: ReactNode;
    /** The actions stay next to a short title on a phone. */
    inline?: boolean;
    children?: ReactNode;
}) {
    usePageTitle(documentTitle ?? (typeof title === 'string' ? title : undefined));
    return (
        <header className={`page-head ${inline ? 'page-head--inline' : ''}`}>
            <div className="page-head__text">
                {back && (
                    <Link className="back" to={back.to}>
                        <ChevronLeft size={16} aria-hidden /> {back.label}
                    </Link>
                )}
                <h1>{title}</h1>
                {children}
            </div>
            {actions && <div className="page-head__actions">{actions}</div>}
        </header>
    );
}

export function Panel({
    title,
    actions,
    flush,
    className = '',
    id,
    children,
}: {
    title?: ReactNode;
    actions?: ReactNode;
    /** The content brings its own spacing, as lists and tables do. */
    flush?: boolean;
    className?: string;
    id?: string;
    children: ReactNode;
}) {
    return (
        <section id={id} className={`panel ${className}`}>
            {(title || actions) && (
                <div className="panel__head">
                    <h2>{title}</h2>
                    {actions && <div className="row row--wrap">{actions}</div>}
                </div>
            )}
            {flush ? children : <div className="panel__body">{children}</div>}
        </section>
    );
}

export const Pill = ({ tone, children }: { tone?: Tone; children: ReactNode }) => (
    <span className={`pill ${tone ? `pill--${tone}` : ''}`}>{children}</span>
);

export const StagePill = ({ status }: { status: CandidateStatus }) => (
    <Pill tone={stageTone(status)}>{stageLabel(status)}</Pill>
);

export const AiLabel = ({ children = 'Written by AI' }: { children?: ReactNode }) => (
    <Pill tone="ai">
        <Sparkles size={12} aria-hidden /> {children}
    </Pill>
);

/** The bar is always green. Red and orange would make a guess look like a verdict. */
export function Score({ value, large }: { value?: number | null; large?: boolean }) {
    if (value == null) return <span className="caption">Not scored</span>;
    const score = Math.round(value);
    if (large) {
        return (
            <span className="score score--lg">
                {score}
                <small>/100</small>
            </span>
        );
    }
    return (
        <span className="score">
            <span className="score__bar" aria-hidden>
                <span style={{ width: `${score}%` }} />
            </span>
            {score}
            <span className="sr-only"> of 100</span>
        </span>
    );
}

export function Meter({ value, mark, label }: { value: number; mark?: number; label: string }) {
    return (
        <div
            className="meter"
            role="img"
            aria-label={`${label}: ${Math.round(value)} of 100${mark == null ? '' : `, pass mark ${mark}`}`}
        >
            <div className="meter__fill" style={{ width: `${value}%` }} />
            {mark != null && <div className="meter__mark" style={{ left: `${mark}%` }} />}
        </div>
    );
}

/** One of five colours. The same name always gets the same one. */
const tint = (name: string) =>
    [...name].reduce((sum, letter) => sum + (letter.codePointAt(0) ?? 0), 0) % 5;

export function initials(name: string) {
    const letters = name
        .split(/\s+/)
        .filter(Boolean)
        .map((word) => word[0]);
    return [letters[0], letters.length > 1 && letters[letters.length - 1]]
        .filter(Boolean)
        .join('')
        .toUpperCase();
}

export function Avatar({ name, size }: { name: string; size?: 'sm' | 'lg' }) {
    return (
        <span
            className={`avatar avatar--${tint(name)} ${size ? `avatar--${size}` : ''}`}
            aria-hidden
        >
            {initials(name)}
        </span>
    );
}

const NOTE_ICONS = { info: Info, warn: TriangleAlert, danger: CircleAlert, good: CircleCheck };

export function Note({
    tone = 'info',
    children,
}: {
    tone?: keyof typeof NOTE_ICONS;
    children: ReactNode;
}) {
    const Icon = NOTE_ICONS[tone];
    return (
        <div className={`note note--${tone}`} role={tone === 'danger' ? 'alert' : undefined}>
            <Icon size={16} aria-hidden />
            <div className="grow">{children}</div>
        </div>
    );
}

export const Bullets = ({ items }: { items: string[] }) => (
    <ul className="bullets">
        {items.map((item, index) => (
            <li key={index}>{item}</li>
        ))}
    </ul>
);

/** Tabs with arrow keys. The page keeps the chosen tab in the address, so it can be linked. */
export function Tabs<T extends string>({
    label,
    value,
    tabs,
    onChange,
    children,
}: {
    label: string;
    value: T;
    tabs: ReadonlyArray<readonly [value: T, label: ReactNode]>;
    onChange: (value: T) => void;
    children: ReactNode;
}) {
    const id = useId();
    const list = useRef<HTMLDivElement>(null);
    // On a phone the chosen tab can be past the edge.
    useEffect(() => {
        const row = list.current;
        const chosen = row?.querySelector<HTMLElement>('[aria-selected="true"]');
        if (!row || !chosen) return;
        const right = chosen.offsetLeft - row.offsetLeft + chosen.offsetWidth;
        if (right > row.scrollLeft + row.clientWidth) row.scrollLeft = right - row.clientWidth;
        else row.scrollLeft = Math.min(row.scrollLeft, chosen.offsetLeft - row.offsetLeft);
    }, [value]);
    const move = (event: KeyboardEvent) => {
        const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
        if (!step) return;
        const index = tabs.findIndex(([key]) => key === value);
        const next = (index + step + tabs.length) % tabs.length;
        onChange(tabs[next][0]);
        list.current?.querySelectorAll('button')[next].focus();
    };
    return (
        <>
            <div className="tabs" role="tablist" aria-label={label} ref={list} onKeyDown={move}>
                {tabs.map(([key, text]) => (
                    <button
                        key={key}
                        type="button"
                        role="tab"
                        id={`${id}-${key}`}
                        className="tab"
                        aria-selected={key === value}
                        aria-controls={`${id}-panel`}
                        tabIndex={key === value ? 0 : -1}
                        onClick={() => onChange(key)}
                    >
                        {text}
                    </button>
                ))}
            </div>
            <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${value}`}>
                {children}
            </div>
        </>
    );
}

export function Pages({
    page,
    totalPages,
    onChange,
}: {
    page: number;
    totalPages: number;
    onChange: (page: number) => void;
}) {
    if (totalPages <= 1) return null;
    return (
        <nav className="panel__foot row row--between" aria-label="Pages">
            <button
                type="button"
                className="btn btn--sm btn--secondary"
                disabled={page <= 1}
                onClick={() => onChange(page - 1)}
            >
                Previous
            </button>
            <span className="small muted">
                Page {page} of {totalPages}
            </span>
            <button
                type="button"
                className="btn btn--sm btn--secondary"
                disabled={page >= totalPages}
                onClick={() => onChange(page + 1)}
            >
                Next
            </button>
        </nav>
    );
}
