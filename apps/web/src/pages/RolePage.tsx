import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { AddCandidatesButton } from '@/features/AddCandidates';
import { Evaluate } from '@/features/Evaluate';
import { FindCandidates } from '@/features/FindCandidates';
import { Pipeline } from '@/features/Pipeline';
import { RoleBrief } from '@/features/RoleBrief';
import { RoleMenu } from '@/features/RoleMenu';
import { ShareRole } from '@/features/ShareRole';
import { useTab } from '@/hooks/useQueryParams';
import { getJob } from '@/services/api';
import { Loaded, PageHead, Pill, Tabs } from '@/ui';

const TABS = ['pipeline', 'evaluate', 'brief'] as const;

export default function RolePage() {
    const { jobId = '' } = useParams();
    const { canEdit } = useAuth();
    const navigate = useNavigate();
    const [tab, setTab] = useTab(TABS);
    const job = useQuery({ queryKey: ['job', jobId], queryFn: () => getJob(jobId) });

    return (
        <Loaded query={job}>
            {(role) => (
                <>
                    <PageHead
                        title={role.title}
                        back={{ to: '/jobs', label: 'Roles' }}
                        actions={
                            canEdit && (
                                <>
                                    <ShareRole job={role} />
                                    <FindCandidates job={role} />
                                    <AddCandidatesButton jobId={role._id} variant="primary" />
                                    <RoleMenu job={role} onArchived={() => navigate('/jobs')} />
                                </>
                            )
                        }
                    >
                        <p>
                            {role.location}{' '}
                            {role.status !== 'active' && (
                                <Pill tone="warn">
                                    {role.status === 'paused' ? 'Paused' : 'Closed'}
                                </Pill>
                            )}
                            {role.status === 'active' && role.isPublic && (
                                <Pill tone="good">Public</Pill>
                            )}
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
