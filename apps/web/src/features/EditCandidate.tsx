import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { updateCandidate, type CandidateInput } from '@/services/api';
import { Button, Dialog, Field, Note, Select, toast } from '@/ui';
import { BLANK_PERSON, PersonFields } from './PersonFields';
import type { Candidate } from '@/types';

const CONSENT = [
    ['unknown', 'Not recorded'],
    ['granted', 'Agreed to be contacted'],
    ['withdrawn', 'Withdrew: do not contact'],
] as const;

const link = (value: string) =>
    value.trim() && !/^https?:\/\//i.test(value.trim()) ? `https://${value.trim()}` : value.trim();

export function EditCandidate({ person, onClose }: { person: Candidate; onClose: () => void }) {
    const [form, setForm] = useState<CandidateInput>(
        () =>
            Object.fromEntries(
                Object.entries(BLANK_PERSON).map(([key, blank]) => [
                    key,
                    person[key as keyof Candidate] ?? blank,
                ]),
            ) as unknown as CandidateInput,
    );
    const [consentStatus, setConsent] = useState(person.consentStatus ?? 'unknown');
    const [checked, setChecked] = useState(false);
    const save = useMutation({
        mutationFn: () => {
            const { linkedinUrl, ...rest } = form;
            return updateCandidate(person._id, {
                ...rest,
                name: form.name.trim(),
                email: form.email.trim() || null,
                githubUrl: link(form.githubUrl),
                portfolioUrl: link(form.portfolioUrl),
                ...(linkedinUrl.trim() && { linkedinUrl: link(linkedinUrl) }),
                consentStatus,
            });
        },
        meta: { quiet: true },
        onSuccess: () => {
            toast.success('Details saved.');
            onClose();
        },
    });
    const submit = (event: FormEvent) => {
        event.preventDefault();
        setChecked(true);
        if (form.name.trim().length >= 2) save.mutate();
    };
    return (
        <Dialog title="Edit details" description={person.name} look="side" onClose={onClose}>
            <form onSubmit={submit} noValidate>
                <div className="dialog__body stack">
                    <PersonFields
                        form={form}
                        onChange={(changes) => setForm((current) => ({ ...current, ...changes }))}
                        checked={checked}
                    />
                    <Field label="Consent">
                        <Select
                            value={consentStatus}
                            onChange={(event) =>
                                setConsent(event.target.value as typeof consentStatus)
                            }
                            options={CONSENT}
                        />
                    </Field>
                    {save.error && <Note tone="danger">{save.error.message}</Note>}
                </div>
                <div className="dialog__foot">
                    <Button onClick={onClose}>Cancel</Button>
                    <Button type="submit" variant="primary" busy={save.isPending}>
                        Save
                    </Button>
                </div>
            </form>
        </Dialog>
    );
}
