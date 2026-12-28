import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Pipette, Upload } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { CompanyLogo } from '@/features/CompanyLogo';
import { getCareersPage, removeLogo, saveLogo, updateWorkspace } from '@/services/api';
import { Button, Checkbox, Field, FilePick, Input, Panel, Textarea, toast } from '@/ui';
import { brandStyle, DEFAULT_COLOUR, isColour } from '@/utils/brand';
import { toUpload } from '@/utils/files';

const COLOURS = [
    ['Blue', '#2b3a8c'],
    ['Green', DEFAULT_COLOUR],
    ['Red', '#8c2f39'],
    ['Black', '#1c1c22'],
] as const;
const MAX_LOGO = 1024 * 1024;

/** Logo, colour and words of the careers page, with a small picture of the result. */
export function CareersLook({ url }: { url: string }) {
    const { user, canManage, reload } = useAuth();
    const company = user?.organization?.name ?? '';
    const slug = user?.organization?.slug ?? '';
    const saved = user?.organization?.settings?.careers;
    const [form, setForm] = useState({
        headline: saved?.headline ?? '',
        about: saved?.about ?? '',
        colour: saved?.colour ?? DEFAULT_COLOUR,
        showSteps: saved?.showSteps ?? true,
    });
    const page = useQuery({
        queryKey: ['careers', slug],
        queryFn: () => getCareersPage(slug),
        enabled: Boolean(slug),
    });
    const refresh = async () => {
        await Promise.all([reload(), page.refetch()]);
    };
    const save = useMutation({
        mutationFn: async () => {
            await updateWorkspace({ careers: form });
            await refresh();
        },
        onSuccess: () => toast.success('Careers page saved.'),
    });
    const upload = useMutation({
        mutationFn: async (file: File) => {
            if (file.size > MAX_LOGO) throw new Error('The logo must be 1 MB or smaller.');
            await saveLogo((await toUpload(file)).contentBase64);
            await refresh();
        },
        onSuccess: () => toast.success('Logo saved.'),
    });
    const remove = useMutation({
        mutationFn: async () => {
            await removeLogo();
            await refresh();
        },
        onSuccess: () => toast.success('Logo removed.'),
    });
    const logo = user?.organization?.logo;
    const valid = isColour(form.colour);
    const shown = valid ? form.colour : (saved?.colour ?? DEFAULT_COLOUR);
    const roles = page.data?.roles.length ?? 0;
    return (
        <Panel title="How it looks">
            <form
                className="stack stack--20"
                style={brandStyle(shown)}
                onSubmit={(event) => {
                    event.preventDefault();
                    if (valid) save.mutate();
                }}
            >
                <div className="field">
                    <span className="field__label">Logo</span>
                    <div className="row row--wrap">
                        <span className="logo-now">
                            <CompanyLogo name={company} logo={logo} />
                        </span>
                        {canManage && (
                            <FilePick
                                accept="image/png,image/jpeg"
                                variant="secondary"
                                icon={<Upload size={16} aria-hidden />}
                                busy={upload.isPending}
                                onFile={upload.mutate}
                            >
                                {logo ? 'Change logo' : 'Add a logo'}
                            </FilePick>
                        )}
                        {canManage && logo && (
                            <Button
                                variant="link"
                                busy={remove.isPending}
                                onClick={() => remove.mutate()}
                            >
                                Remove
                            </Button>
                        )}
                    </div>
                    <p className="field__hint">
                        PNG or JPG, up to 1 MB. It also shows on booking and offer pages.
                    </p>
                </div>
                <fieldset className="field" disabled={!canManage}>
                    <legend className="field__label">Colour</legend>
                    <div className="row row--wrap">
                        {COLOURS.map(([name, colour]) => (
                            <button
                                key={colour}
                                type="button"
                                className="swatch"
                                style={{ background: colour }}
                                aria-label={name}
                                aria-pressed={form.colour === colour}
                                onClick={() => setForm({ ...form, colour })}
                            />
                        ))}
                        <span className="swatch-own">
                            <input
                                className="swatch"
                                type="color"
                                aria-label="Choose your own colour"
                                value={shown}
                                onChange={(event) =>
                                    setForm({ ...form, colour: event.target.value })
                                }
                            />
                            <Pipette size={18} aria-hidden />
                        </span>
                        <Input
                            className="swatch__code"
                            aria-label="Colour code"
                            aria-invalid={!valid}
                            maxLength={7}
                            value={form.colour}
                            onChange={(event) =>
                                setForm({ ...form, colour: event.target.value.toLowerCase() })
                            }
                        />
                    </div>
                    {valid ? (
                        <p className="field__hint">
                            On a light colour the text turns dark by itself.
                        </p>
                    ) : (
                        <p className="field__error">Write # and six letters or numbers.</p>
                    )}
                </fieldset>
                <Field label="Headline" optional>
                    <Input
                        maxLength={80}
                        readOnly={!canManage}
                        placeholder={`Work at ${company}`}
                        value={form.headline}
                        onChange={(event) => setForm({ ...form, headline: event.target.value })}
                    />
                </Field>
                <Field
                    label="About the company"
                    optional
                    hint="Shown on the careers page and under every role."
                >
                    <Textarea
                        rows={4}
                        maxLength={2000}
                        readOnly={!canManage}
                        value={form.about}
                        onChange={(event) => setForm({ ...form, about: event.target.value })}
                    />
                </Field>
                <div className="field">
                    <span className="field__label">Preview</span>
                    <div className="look">
                        <CompanyLogo name={company} logo={logo} />
                        <strong>{form.headline.trim() || `Work at ${company}`}</strong>
                        {roles > 0 && (
                            <span className="look__button">
                                See {roles} open {roles === 1 ? 'role' : 'roles'}
                            </span>
                        )}
                    </div>
                </div>
                <Checkbox
                    checked={form.showSteps}
                    disabled={!canManage}
                    onChange={(event) => setForm({ ...form, showSteps: event.target.checked })}
                >
                    Show what happens after someone applies
                </Checkbox>
                <div className="row row--wrap">
                    {canManage && (
                        <Button type="submit" variant="primary" busy={save.isPending}>
                            Save
                        </Button>
                    )}
                    <a className="btn btn--secondary" href={url} target="_blank" rel="noreferrer">
                        Open the page
                    </a>
                </div>
            </form>
        </Panel>
    );
}
