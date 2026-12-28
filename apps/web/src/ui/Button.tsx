import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router-dom';

interface Look {
    variant?: 'primary' | 'secondary' | 'quiet' | 'link' | 'danger' | 'sun';
    size?: 'sm' | 'lg';
    block?: boolean;
}

function look({ variant = 'secondary', size, block }: Look, extra = '') {
    return [
        'btn',
        `btn--${variant}`,
        size && `btn--${size}`,
        block && 'btn--block',
        extra || undefined,
    ]
        .filter(Boolean)
        .join(' ');
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
    Look & { busy?: boolean; icon?: ReactNode };

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
    { variant, size, block, busy, icon, className, children, disabled, type = 'button', ...rest },
    ref,
) {
    return (
        <button
            ref={ref}
            type={type}
            className={look({ variant, size, block }, className)}
            disabled={disabled || busy}
            aria-busy={busy || undefined}
            {...rest}
        >
            {busy ? <span className="spinner" aria-hidden /> : icon}
            {children}
        </button>
    );
});

/** A button that is only an icon. `label` is what a screen reader says and what hover shows. */
export const IconButton = forwardRef<HTMLButtonElement, ButtonProps & { label: string }>(
    function IconButton({ label, className = '', variant = 'quiet', ...rest }, ref) {
        return (
            <Button
                ref={ref}
                variant={variant}
                className={`btn--icon ${className}`}
                aria-label={label}
                title={label}
                {...rest}
            />
        );
    },
);

export function ButtonLink({
    variant,
    size,
    block,
    icon,
    className,
    children,
    ...rest
}: LinkProps & Look & { icon?: ReactNode }) {
    return (
        <Link className={look({ variant, size, block }, className)} {...rest}>
            {icon}
            {children}
        </Link>
    );
}
