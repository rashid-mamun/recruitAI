import type { RoleSteps } from '@/types';

const STEPS = ['new', 'talking', 'interview', 'hired'] as const;

/** How far people in a role are, as a bar and in words. */
export function StepsBar({ steps }: { steps: RoleSteps }) {
    const taken = STEPS.map((key, index) => [key, index + 1] as const).filter(
        ([key]) => steps[key] > 0,
    );
    return (
        <>
            <div className="steps-bar" aria-hidden>
                {taken.map(([key, colour]) => (
                    <span
                        key={key}
                        style={{ flexGrow: steps[key], background: `var(--step-${colour})` }}
                    />
                ))}
            </div>
            <span className="small muted">
                {taken.map(([key]) => `${steps[key]} ${key}`).join(', ')}
            </span>
        </>
    );
}
