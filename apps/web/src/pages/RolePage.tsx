import { useState } from 'react';
import { Search, Share2 } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { AddCandidatesButton } from '@/features/AddCandidates';
import { Evaluate } from '@/features/Evaluate';
import { FindCandidates, useCandidateSearch } from '@/features/FindCandidates';
import { Pipeline } from '@/features/Pipeline';
import { RoleBrief } from '@/features/RoleBrief';
import { RoleMenu } from '@/features/RoleMenu';
import { isLive, ShareDialog, ShareRole } from '@/features/ShareRole';
import { PHONE, useMedia } from '@/hooks/useMedia';
import { useTab } from '@/hooks/useQueryParams';
import { getJob } from '@/services/api';
import { Loaded, MenuItem, MenuLine, PageHead, Pill, Tabs } from '@/ui';
import { daysSince } from '@/utils/dates';
import type { Job } from '@/types';

function openFor(since: string) {
    const days = daysSince(since);
    return days < 1 ? 'Opened today' : `Open for ${days} ${days === 1 ? 'day' : 'days'}`;
}

const TABS = ['pipeline', 'evaluate', 'brief'] as const;

export default function RolePage() {
    const { jobId = '' } = useParams();
    const { canEdit } = useAuth();
    const [tab, setTab] = useTab(TABS);
    const job = useQuery({ queryKey: ['job', jobId], queryFn: () => getJob(jobId) });

    return (
        <Loaded query={job}>
            {(role) => (
                <>
                    <PageHead
                        title={
                            <span className="row row--wrap title-row">
                                {role.title}
                                <Pill tone={role.status === 'active' ? 'good' : 'warn'}>
                                    {{ active: 'Open', paused: 'Paused' }[role.status as string] ??
                                        'Closed'}
                                </Pill>
                            </span>
                        }
                        documentTitle={role.title}
                        inline
                        back={{ to: '/jobs', label: 'Roles' }}
                        actions={canEdit && <RoleActions role={role} />}
                    >
                        <p>
                            {[
                                role.location,
                                role.status === 'active' && openFor(role.createdAt),
                                role.status === 'active' && role.isPublic && 'On your careers page',
                            ]
                                .filter(Boolean)
                                .join(' · ')}
                        </p>
                    </PageHead>
                    <Tabs
                        label="Role"
                        value={tab}
                        onChange={setTab}
                        tabs={[
                            ['pipeline', 'Pipeline'],
                            ['evaluate', 'Evaluate'],
                            ['brief', 'Brief'],
                        ]}
                    >
                        {tab === 'pipeline' && <Pipeline jobId={role._id} />}
                        {tab === 'evaluate' && <Evaluate jobId={role._id} />}
                        {tab === 'brief' && <RoleBrief job={role} />}
                    </Tabs>
                </>
            )}
        </Loaded>
    );
}

/** On a phone only adding people stays next to the title. The rest is in the menu. */
function RoleActions({ role }: { role: Job }) {
    const navigate = useNavigate();
    const phone = useMedia(PHONE);
    const search = useCandidateSearch(role);
    const [sharing, setSharing] = useState(false);
    const [finding, setFinding] = useState(false);
    return (
        <>
            {!phone && <ShareRole job={role} />}
            <FindCandidates job={role} open={finding} onOpenChange={setFinding} inMenu={phone} />
            <AddCandidatesButton jobId={role._id} variant="primary" />
            <RoleMenu
                job={role}
                variant="secondary"
                onArchived={() => navigate('/jobs')}
                first={
                    phone && (
                        <>
                            <MenuItem icon={<Share2 size={16} />} onSelect={() => setSharing(true)}>
                                {isLive(role) ? 'Share link' : 'Publish'}
                            </MenuItem>
                            {search && (
                                <MenuItem
                                    icon={<Search size={16} />}
                                    onSelect={() => setFinding(true)}
                                >
                                    Find candidates
                                </MenuItem>
                            )}
                            <MenuLine />
                        </>
                    )
                }
            />
            {sharing && <ShareDialog job={role} onClose={() => setSharing(false)} />}
        </>
    );
}
