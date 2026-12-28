import type { ReactElement } from 'react';
import { Check } from 'lucide-react';
import { Menu, MenuItem, MenuLabel } from '@/ui';
import { normalizeStage, STAGES } from '@/utils/stages';
import { useMoveStage } from './useMoveStage';
import type { Candidate } from '@/types';

export function StageMenu({
    person,
    trigger,
}: {
    person: Pick<Candidate, '_id' | 'name' | 'status' | 'jobId'>;
    trigger: ReactElement;
}) {
    const move = useMoveStage();
    const current = normalizeStage(person.status);
    return (
        <Menu trigger={trigger}>
            <MenuLabel>Move to</MenuLabel>
            {STAGES.map((stage) => (
                <MenuItem
                    key={stage.key}
                    disabled={stage.key === current}
                    onSelect={() => move(person, stage.key)}
                >
                    <span className="grow">{stage.label}</span>
                    {stage.key === current && <Check size={16} aria-label="Current stage" />}
                </MenuItem>
            ))}
        </Menu>
    );
}
