import { Plus, Trash2 } from 'lucide-react';
import type { ScorecardInput } from '@/services/api';
import { Button, Field, IconButton, Input } from '@/ui';

export function scorecardProblem(value: ScorecardInput): string | null {
    if (value.name.trim().length < 2) return 'Give the scorecard a name.';
    if (value.competencies.length === 0) return 'Add at least one skill.';
    if (value.competencies.some((item) => item.name.trim().length < 2)) {
        return 'Give every skill a name.';
    }
    if (value.competencies.some((item) => !(item.weight >= 1 && item.weight <= 100))) {
        return 'Importance must be between 1 and 100.';
    }
    if (!(value.passingScore >= 0 && value.passingScore <= 100)) {
        return 'The pass mark must be between 0 and 100.';
    }
    return null;
}

/** Skills, their importance and the pass mark. Used for a role and for templates. */
export function ScorecardFields<T extends ScorecardInput>({
    value,
    onChange,
}: {
    value: T;
    onChange: (value: T) => void;
}) {
    const skills = value.competencies;
    const total = skills.reduce((sum, item) => sum + (item.weight || 0), 0);
    const setSkill = (index: number, changes: Partial<(typeof skills)[number]>) =>
        onChange({
            ...value,
            competencies: skills.map((item, i) => (i === index ? { ...item, ...changes } : item)),
        });

    return (
        <>
            <Field label="Pass mark" hint="Out of 100. A guide for people, not an automatic rule.">
                <Input
                    type="number"
                    min={0}
                    max={100}
                    value={value.passingScore}
                    onChange={(event) =>
                        onChange({ ...value, passingScore: event.target.valueAsNumber })
                    }
                />
            </Field>
            {skills.map((item, index) => (
                <fieldset key={item.id} className="skill">
                    <legend className="sr-only">Skill {index + 1}</legend>
                    <div className="skill__row">
                        <Field label={`Skill ${index + 1}`}>
                            <Input
                                value={item.name}
                                onChange={(event) => setSkill(index, { name: event.target.value })}
                            />
                        </Field>
                        <Field label="Importance">
                            <Input
                                type="number"
                                min={1}
                                max={100}
                                value={item.weight}
                                onChange={(event) =>
                                    setSkill(index, { weight: event.target.valueAsNumber })
                                }
                            />
                        </Field>
                        <IconButton
                            label={`Remove skill ${index + 1}`}
                            icon={<Trash2 size={16} />}
                            disabled={skills.length === 1}
                            onClick={() =>
                                onChange({
                                    ...value,
                                    competencies: skills.filter((_, i) => i !== index),
                                })
                            }
                        />
                    </div>
                    <Field label="What good looks like" optional>
                        <Input
                            value={item.description}
                            onChange={(event) =>
                                setSkill(index, { description: event.target.value })
                            }
                        />
                    </Field>
                </fieldset>
            ))}
            {skills.length < 12 && (
                <div>
                    <Button
                        size="sm"
                        icon={<Plus size={16} />}
                        onClick={() =>
                            onChange({
                                ...value,
                                competencies: [
                                    ...skills,
                                    {
                                        id: `skill-${crypto.randomUUID().slice(0, 8)}`,
                                        name: '',
                                        description: '',
                                        weight: 20,
                                    },
                                ],
                            })
                        }
                    >
                        Add skill
                    </Button>
                </div>
            )}
            {total !== 100 && Number.isFinite(total) && (
                <p className="caption">
                    Importance adds up to {total}. It is scaled to 100 when you save.
                </p>
            )}
        </>
    );
}
