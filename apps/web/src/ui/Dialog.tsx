import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import * as Radix from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { Button, IconButton } from './Button';

export function Dialog({
    title,
    description,
    look = 'center',
    onClose,
    children,
}: {
    title: ReactNode;
    description?: ReactNode;
    look?: 'center' | 'wide' | 'side';
    onClose: () => void;
    children: ReactNode;
}) {
    return (
        <Radix.Root open onOpenChange={(open) => !open && onClose()}>
            <Radix.Portal>
                <Radix.Overlay className="overlay" />
                <Radix.Content
                    className={`dialog dialog--${look === 'wide' ? 'center dialog--wide' : look}`}
                    {...(!description && { 'aria-describedby': undefined })}
                >
                    <header className="dialog__head">
                        <div className="grow">
                            <Radix.Title asChild>
                                <h2>{title}</h2>
                            </Radix.Title>
                            {description && (
                                <Radix.Description asChild>
                                    <p>{description}</p>
                                </Radix.Description>
                            )}
                        </div>
                        <Radix.Close asChild>
                            <IconButton label="Close" icon={<X size={18} />} />
                        </Radix.Close>
                    </header>
                    {children}
                </Radix.Content>
            </Radix.Portal>
        </Radix.Root>
    );
}

interface Question {
    title: string;
    text: string;
    action: string;
}

const ConfirmContext = createContext<(question: Question) => Promise<boolean>>(async () => false);

/** Ask before something that cannot be undone: `if (await confirm({...})) remove()`. */
export const useConfirm = () => useContext(ConfirmContext);

export function ConfirmProvider({ children }: { children: ReactNode }) {
    const [asked, setAsked] = useState<{ question: Question; answer: (yes: boolean) => void }>();
    const confirm = useCallback(
        (question: Question) =>
            new Promise<boolean>((resolve) => setAsked({ question, answer: resolve })),
        [],
    );
    const finish = (yes: boolean) => {
        asked?.answer(yes);
        setAsked(undefined);
    };
    return (
        <ConfirmContext.Provider value={confirm}>
            {children}
            {asked && (
                <Dialog
                    title={asked.question.title}
                    description={asked.question.text}
                    onClose={() => finish(false)}
                >
                    <div className="dialog__foot">
                        <Button onClick={() => finish(false)}>Cancel</Button>
                        <Button variant="danger" onClick={() => finish(true)}>
                            {asked.question.action}
                        </Button>
                    </div>
                </Dialog>
            )}
        </ConfirmContext.Provider>
    );
}
