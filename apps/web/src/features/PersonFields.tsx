import type { CandidateInput } from '@/services/api';
import { Field, Input, TagInput, Textarea } from '@/ui';

export const BLANK_PERSON: CandidateInput = {
    name: '',
    email: '',
    phone: '',
    currentTitle: '',
    currentCompany: '',
    location: '',
    linkedinUrl: '',
    githubUrl: '',
    portfolioUrl: '',
    skills: [],
    experience: '',
    summary: '',
};

/** The details of a person, for adding someone and for changing them. */
export function PersonFields({
    form,
    onChange,
    checked,
}: {
    form: CandidateInput;
    onChange: (changes: Partial<CandidateInput>) => void;
    /** Show what is missing. */
    checked: boolean;
}) {
    const text = (key: Exclude<keyof CandidateInput, 'skills'>) => ({
        value: form[key],
        onChange: (event: { target: { value: string } }) => onChange({ [key]: event.target.value }),
        autoComplete: 'off',
    });
    return (
        <>
            <Field
                label="Full name"
                error={checked && form.name.trim().length < 2 ? 'Write the name.' : null}
            >
                <Input {...text('name')} />
            </Field>
            <div className="grid-2">
                <Field label="Email" optional hint="Needed to send email or invites.">
                    <Input type="email" {...text('email')} />
                </Field>
                <Field label="Phone" optional>
                    <Input type="tel" {...text('phone')} />
                </Field>
                <Field label="Current title" optional>
                    <Input {...text('currentTitle')} />
                </Field>
                <Field label="Current company" optional>
                    <Input {...text('currentCompany')} />
                </Field>
                <Field label="Location" optional>
                    <Input {...text('location')} />
                </Field>
                <Field label="LinkedIn" optional>
                    <Input {...text('linkedinUrl')} inputMode="url" />
                </Field>
                <Field label="GitHub" optional>
                    <Input {...text('githubUrl')} inputMode="url" />
                </Field>
                <Field label="Portfolio" optional>
                    <Input {...text('portfolioUrl')} inputMode="url" />
                </Field>
            </div>
            <Field label="Skills" optional hint="Press Enter after each one.">
                <TagInput value={form.skills} onChange={(skills) => onChange({ skills })} />
            </Field>
            <Field label="Experience" optional>
                <Textarea rows={4} {...text('experience')} />
            </Field>
        </>
    );
}
