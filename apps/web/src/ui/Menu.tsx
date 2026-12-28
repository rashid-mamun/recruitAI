import type { ReactElement, ReactNode } from 'react';
import * as Radix from '@radix-ui/react-dropdown-menu';

/** A button that opens a list of actions. Arrow keys, typing and Escape all work. */
export function Menu({
    trigger,
    align = 'end',
    side,
    children,
}: {
    trigger: ReactElement;
    align?: 'start' | 'end';
    side?: 'top';
    children: ReactNode;
}) {
    return (
        <Radix.Root modal={false}>
            <Radix.Trigger asChild>{trigger}</Radix.Trigger>
            <Radix.Portal>
                <Radix.Content
                    className="menu"
                    align={align}
                    side={side}
                    sideOffset={4}
                    collisionPadding={8}
                    // The menu can sit inside a clickable card, which should not open with it.
                    onClick={(event) => event.stopPropagation()}
                >
                    {children}
                </Radix.Content>
            </Radix.Portal>
        </Radix.Root>
    );
}

export function MenuItem({
    icon,
    danger,
    disabled,
    onSelect,
    children,
}: {
    icon?: ReactNode;
    danger?: boolean;
    disabled?: boolean;
    onSelect: () => void;
    children: ReactNode;
}) {
    return (
        <Radix.Item
            className={`menu__item ${danger ? 'menu__item--danger' : ''}`}
            disabled={disabled}
            onSelect={onSelect}
        >
            {icon}
            {children}
        </Radix.Item>
    );
}

export const MenuLabel = ({ children }: { children: ReactNode }) => (
    <Radix.Label className="menu__label">{children}</Radix.Label>
);
export const MenuLine = () => <Radix.Separator className="menu__line" />;
