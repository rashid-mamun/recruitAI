import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { InterviewForm } from '@/features/InterviewForm';
import { InterviewRow } from '@/features/InterviewRow';
import { useQueryParams } from '@/hooks/useQueryParams';
import { getInterviews, type InterviewFilters } from '@/services/api';
import { Button, Empty, Loaded, PageHead, Pages, Panel, Toggles } from '@/ui';
import { dayLabel } from '@/utils/dates';
import type { Interview } from '@/types';

const VIEWS = [
    ['upcoming', 'Coming up'],
    ['unscheduled', 'No time yet'],
    ['review', 'To review'],
    ['past', 'Past'],
] as const;
type View = (typeof VIEWS)[number][0];

const EMPTY: Record<View, [title: string, text: string]> = {
    upcoming: ['No interviews coming up', 'Planned interviews show here, day by day.'],
    unscheduled: ['Every interview has a time', 'Interviews without a date wait here.'],
    review: ['Nothing to review', 'Interviews show here once their analysis is ready.'],
    past: ['No past interviews', 'Interviews move here after they are held.'],
};

export default function InterviewsPage() {
    const { canEdit } = useAuth();
    const [params, setParams] = useQueryParams();
    const [planning, setPlanning] = useState(false);
    const view = (params.get('view') ?? 'upcoming') as View;
    const page = Number(params.get('page') ?? 1);
    const filters: InterviewFilters = {
        page,
        limit: 50,
        ...(view === 'review' ? { status: 'analysis_ready' } : { when: view }),
    };
    const interviews = useQuery({
        queryKey: ['interviews', filters],
        queryFn: () => getInterviews(filters),
    });
    const plan = canEdit && (
        <Button variant="primary" icon={<Plus size={16} />} onClick={() => setPlanning(true)}>
            Plan interview
        </Button>
    );

    return (
        <>
            <PageHead title="Interviews" inline actions={plan} />
            <div className="filters">
                <Toggles
                    label="Show interviews"
                    value={view}
                    options={VIEWS}
                    onChange={(next) =>
                        setParams({ view: next === 'upcoming' ? null : next, page: null })
                    }
                />
            </div>
            <Loaded query={interviews}>
                {({ data, pagination }) =>
                    data.length === 0 ? (
                        <Panel>
                            <Empty title={EMPTY[view][0]} action={view === 'upcoming' && plan}>
                                {EMPTY[view][1]}
                            </Empty>
                        </Panel>
                    ) : (
                        <div className="stack">
                            {byDay(data).map(([day, items]) => (
                                <Panel key={day} title={day} flush>
                                    <ul className="list">
                                        {items.map((item) => (
                                            <li key={item._id}>
                                                <InterviewRow
                                                    interview={item}
                                                    onlyTime={Boolean(item.scheduledAt)}
                                                />
                                            </li>
                                        ))}
                                    </ul>
                                </Panel>
                            ))}
                            <Pages
                                page={page}
                                totalPages={pagination.totalPages}
                                onChange={(next) => setParams({ page: String(next) })}
                            />
                        </div>
                    )
                }
            </Loaded>
            {planning && <InterviewForm onClose={() => setPlanning(false)} />}
        </>
    );
}

function byDay(interviews: Interview[]): Array<[string, Interview[]]> {
    const days = new Map<string, Interview[]>();
    for (const item of interviews) {
        const day = item.scheduledAt ? dayLabel(item.scheduledAt) : 'No time yet';
        days.set(day, [...(days.get(day) ?? []), item]);
    }
    return [...days];
}
