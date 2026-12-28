import { useState, type ComponentType, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Navigate, NavLink, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Ellipsis, Plus } from 'lucide-react';
import { setTheme, useTheme, type ThemeChoice } from '@/app/theme';
import { useAuth } from '@/contexts/AuthContext';
import { ScorecardFields, scorecardProblem } from '@/features/ScorecardFields';
import { CopyLink } from '@/features/CopyLink';
import { careersUrl } from '@/features/ShareRole';
import { useMemberName } from '@/features/TeamNotes';
import {
    deleteEmailTemplate,
    deleteScorecardTemplate,
    getAuditLogs,
    getBilling,
    getEmailTemplates,
    getIntegrations,
    getJobs,
    getMembers,
    getScorecardTemplates,
    inviteMember,
    saveEmailTemplate,
    saveScorecardTemplate,
    sendTestEmail,
    startCheckout,
    updateMember,
    updateWorkspace,
    type ScorecardInput,
    type TemplateInput,
} from '@/services/api';
import { requestPasswordReset } from '@/services/auth';
import {
    Button,
    ButtonLink,
    Checkbox,
    Dialog,
    Empty,
    Field,
    IconButton,
    Input,
    Loaded,
    Menu,
    MenuItem,
    MenuLabel,
    MenuLine,
    Meter,
    Note,
    PageHead,
    Panel,
    Pill,
    Select,
    Textarea,
    Toggles,
    toast,
    useConfirm,
} from '@/ui';
import { dateTime, shortDate } from '@/utils/dates';
import type { CommunicationTemplate, Membership, ScorecardTemplate } from '@/types';

interface Topic {
    key: string;
    label: string;
    page: ComponentType;
    /** Interviewers only need their own account. */
    everyone?: boolean;
    managers?: boolean;
}

const TOPICS: Topic[] = [
    { key: 'workspace', label: 'Workspace', page: Workspace },
    { key: 'careers', label: 'Careers page', page: Careers },
    { key: 'members', label: 'Members', page: Members },
    { key: 'scorecards', label: 'Scorecards', page: Scorecards },
    { key: 'templates', label: 'Email templates', page: EmailTemplates },
    { key: 'billing', label: 'Billing', page: Billing, managers: true },
    { key: 'activity', label: 'Activity log', page: Activity, managers: true },
    { key: 'account', label: 'Your account', page: Account, everyone: true },
];

export default function SettingsPage() {
    const { topic } = useParams();
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const { canManage, isInterviewer } = useAuth();
    const topics = TOPICS.filter(
        (item) => item.everyone || (!isInterviewer && (canManage || !item.managers)),
    );
    const current = topics.find((item) => item.key === topic);
    if (!current) {
        // The payment provider sends people back to /settings?billing=…
        const to = params.has('billing') && canManage ? 'billing' : topics[0].key;
        return <Navigate to={`/settings/${to}?${params}`} replace />;
    }
    const Page = current.page;
    return (
        <>
            <PageHead title="Settings" documentTitle={`${current.label} settings`} />
            <div className="settings">
                <nav className="settings__nav" aria-label="Settings">
                    {topics.map((item) => (
                        <NavLink key={item.key} to={`/settings/${item.key}`} className="nav__link">
                            {item.label}
                        </NavLink>
                    ))}
                </nav>
                <Select
                    className="settings__pick"
                    aria-label="Settings topic"
                    value={current.key}
                    onChange={(event) => navigate(`/settings/${event.target.value}`)}
                    options={topics.map((item) => [item.key, item.label])}
                />
                <div className="settings__page">
                    <Page />
                </div>
            </div>
        </>
    );
}

function Workspace() {
    const { user, canManage, reload } = useAuth();
    const saved = user?.organization?.name ?? '';
    const [name, setName] = useState(saved);
    const integrations = useQuery({ queryKey: ['integrations'], queryFn: getIntegrations });
    const rename = useMutation({
        mutationFn: async () => {
            await updateWorkspace({ name: name.trim() });
            await reload();
        },
        onSuccess: () => toast.success('Name saved.'),
    });
    const test = useMutation({
        mutationFn: sendTestEmail,
        onSuccess: ({ sentTo }) => toast.success(`Test email sent to ${sentTo}.`),
    });
    return (
        <div className="stack">
            <Panel title="Name">
                <form
                    className="stack"
                    onSubmit={(event) => {
                        event.preventDefault();
                        if (name.trim().length >= 2) rename.mutate();
                    }}
                >
                    <Field
                        label="Workspace name"
                        hint="Candidates see this as the sender of your emails."
                    >
                        <Input
                            value={name}
                            maxLength={120}
                            readOnly={!canManage}
                            onChange={(event) => setName(event.target.value)}
                        />
                    </Field>
                    {canManage && (
                        <div className="form-actions">
                            <Button
                                type="submit"
                                busy={rename.isPending}
                                disabled={name.trim().length < 2 || name.trim() === saved}
                            >
                                Save
                            </Button>
                        </div>
                    )}
                </form>
            </Panel>
            <Panel title="What is connected" flush>
                <Loaded query={integrations} rows={4}>
                    {(on) => (
                        <ul className="list">
                            <Connection
                                name="Email"
                                on={on.email}
                                text={
                                    on.email
                                        ? 'Outreach, interview invites and team invites are sent for real.'
                                        : 'Nothing is emailed. Copy messages and links and send them yourself.'
                                }
                                action={
                                    on.email &&
                                    canManage && (
                                        <Button
                                            size="sm"
                                            busy={test.isPending}
                                            onClick={() => test.mutate()}
                                        >
                                            Send test email
                                        </Button>
                                    )
                                }
                            />
                            <Connection
                                name="AI"
                                on={on.ai}
                                text={
                                    on.ai
                                        ? 'Scores, drafts and interview analysis are written by AI.'
                                        : 'Scores and analysis use simple keyword rules.'
                                }
                            />
                            <Connection
                                name="Candidate search"
                                on={on.candidateSearch === 'live'}
                                label={
                                    on.candidateSearch === 'sample' ? 'Sample people' : undefined
                                }
                                text={
                                    {
                                        live: '“Find candidates” in a role searches public profiles.',
                                        sample: '“Find candidates” returns made-up people for trying things out.',
                                        off: 'Add people from resumes or CSV files.',
                                    }[on.candidateSearch]
                                }
                            />
                            <Connection
                                name="Online payment"
                                on={on.payments}
                                text={
                                    on.payments
                                        ? 'Change your plan under Billing.'
                                        : 'Contact us to change your plan.'
                                }
                            />
                        </ul>
                    )}
                </Loaded>
            </Panel>
        </div>
    );
}

function Careers() {
    const { user, canManage, reload } = useAuth();
    const saved = user?.organization?.settings?.careers;
    const savedSlug = user?.organization?.slug ?? '';
    const [slug, setSlug] = useState(savedSlug);
    const [about, setAbout] = useState(saved?.about ?? '');
    const [confirms, setConfirms] = useState(saved?.confirmApplications ?? true);
    const integrations = useQuery({ queryKey: ['integrations'], queryFn: getIntegrations });
    const jobs = useQuery({ queryKey: ['jobs'], queryFn: () => getJobs() });
    const open = jobs.data?.filter((job) => job.isPublic && job.status === 'active').length;
    const save = useMutation({
        mutationFn: async () => {
            await updateWorkspace({
                slug: slug.trim(),
                careers: { about: about.trim(), confirmApplications: confirms },
            });
            await reload();
        },
        onSuccess: () => toast.success('Careers page saved.'),
    });
    const url = careersUrl(savedSlug);
    return (
        <div className="stack">
            <Panel title="Your careers page">
                <div className="stack">
                    <p>
                        {open
                            ? `It lists ${open} open ${open === 1 ? 'role' : 'roles'} now.`
                            : 'It is empty now. Open a role and press Publish to add it.'}
                    </p>
                    <CopyLink
                        label="Link"
                        hint="Put it on your website or social pages."
                        url={url}
                    />
                    <div>
                        <a
                            className="btn btn--secondary"
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                        >
                            Open the page
                        </a>
                    </div>
                </div>
            </Panel>
            <Panel title="Page settings">
                <form
                    className="stack"
                    onSubmit={(event) => {
                        event.preventDefault();
                        save.mutate();
                    }}
                >
                    <Field
                        label="Page address"
                        hint={
                            slug === savedSlug
                                ? 'The last part of the link. Use small letters, numbers and dashes.'
                                : 'Links you already shared stop working when you change this.'
                        }
                    >
                        <Input
                            value={slug}
                            maxLength={60}
                            readOnly={!canManage}
                            onChange={(event) =>
                                setSlug(
                                    event.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
                                )
                            }
                        />
                    </Field>
                    <Field
                        label="About the company"
                        optional
                        hint="Shown on the careers page and under every role."
                    >
                        <Textarea
                            rows={6}
                            maxLength={2000}
                            readOnly={!canManage}
                            value={about}
                            onChange={(event) => setAbout(event.target.value)}
                        />
                    </Field>
                    <Checkbox
                        checked={confirms}
                        disabled={!canManage}
                        onChange={(event) => setConfirms(event.target.checked)}
                    >
                        Email people a short thank-you when they apply
                    </Checkbox>
                    {confirms && integrations.data?.email === false && (
                        <Note>This starts once email is set up on the server.</Note>
                    )}
                    {canManage && (
                        <div className="form-actions">
                            <Button type="submit" busy={save.isPending}>
                                Save
                            </Button>
                        </div>
                    )}
                </form>
            </Panel>
        </div>
    );
}

function Connection({
    name,
    on,
    label,
    text,
    action,
}: {
    name: string;
    on: boolean;
    label?: string;
    text: string;
    action?: ReactNode;
}) {
    return (
        <li className="list__row row--wrap">
            <span className="grow">
                <span className="strong">{name}</span>
                <span className="muted block">{text}</span>
            </span>
            {action}
            <Pill tone={on ? 'good' : undefined}>{label ?? (on ? 'On' : 'Off')}</Pill>
        </li>
    );
}

const ROLES: Record<Membership['role'], { label: string; can: string }> = {
    owner: { label: 'Owner', can: 'Everything, including billing and other owners' },
    admin: { label: 'Admin', can: 'Everything except changing owners' },
    recruiter: { label: 'Recruiter', can: 'Works on roles, candidates and interviews' },
    interviewer: { label: 'Interviewer', can: 'Only sees interviews they are part of' },
    viewer: { label: 'Viewer', can: 'Can look, but not change or export' },
};
const roleOptions = (keys: Membership['role'][]) =>
    keys.map((key) => [key, `${ROLES[key].label}: ${ROLES[key].can.toLowerCase()}`] as const);

function Members() {
    const { user, canManage } = useAuth();
    const confirm = useConfirm();
    const [inviting, setInviting] = useState(false);
    const [link, setLink] = useState<InviteResult>();
    const members = useQuery({ queryKey: ['members'], queryFn: getMembers });
    const change = useMutation({
        mutationFn: ({ id, ...dto }: { id: string } & Parameters<typeof updateMember>[1]) =>
            updateMember(id, dto),
        onSuccess: () => toast.success('Access changed.'),
    });
    const resend = useMutation({ mutationFn: inviteMember, onSuccess: setLink });
    const isOwner = user?.workspaceRole === 'owner';
    const active = members.data?.filter((item) => item.status === 'active').length ?? 0;

    return (
        <Panel
            title="Members"
            flush
            actions={
                canManage && (
                    <Button
                        size="sm"
                        variant="primary"
                        icon={<Plus size={14} />}
                        onClick={() => setInviting(true)}
                    >
                        Invite
                    </Button>
                )
            }
        >
            <Loaded query={members}>
                {(items) => (
                    <ul className="list">
                        {items.map((item) => {
                            const name = item.user?.name ?? item.invitedEmail ?? 'Unknown';
                            const self = item.user?.id === user?.id;
                            const invited = item.status === 'invited';
                            // Only an owner may change an owner, and nobody their own access.
                            const canChange =
                                canManage && !self && (item.role !== 'owner' || isOwner);
                            return (
                                <li key={item._id} className="list__row">
                                    <span className="grow">
                                        <span className="strong">
                                            {name} {self && <span className="caption">You</span>}
                                        </span>
                                        <span className="caption block">
                                            {item.user && item.user.email !== name
                                                ? item.user.email
                                                : ROLES[item.role].can}
                                        </span>
                                    </span>
                                    {invited && <Pill tone="warn">Invited</Pill>}
                                    {item.status === 'disabled' && (
                                        <Pill tone="danger">No access</Pill>
                                    )}
                                    <span className="small">{ROLES[item.role].label}</span>
                                    {canChange ? (
                                        <Menu
                                            trigger={
                                                <IconButton
                                                    label={`Actions for ${name}`}
                                                    icon={<Ellipsis size={18} />}
                                                />
                                            }
                                        >
                                            {invited ? (
                                                <MenuItem
                                                    onSelect={() =>
                                                        resend.mutate({
                                                            email: item.invitedEmail!,
                                                            role: item.role,
                                                        })
                                                    }
                                                >
                                                    Send a new invite
                                                </MenuItem>
                                            ) : (
                                                <>
                                                    <MenuLabel>Change role to</MenuLabel>
                                                    {(Object.keys(ROLES) as Membership['role'][])
                                                        .filter((key) => key !== 'owner' || isOwner)
                                                        .map((key) => (
                                                            <MenuItem
                                                                key={key}
                                                                disabled={key === item.role}
                                                                onSelect={async () => {
                                                                    const yes = await confirm({
                                                                        title: `Make ${name} ${/^[aeio]/i.test(key) ? 'an' : 'a'} ${ROLES[key].label.toLowerCase()}?`,
                                                                        text: `${ROLES[key].can}.`,
                                                                        action: 'Change role',
                                                                    });
                                                                    if (yes) {
                                                                        change.mutate({
                                                                            id: item._id,
                                                                            role: key,
                                                                        });
                                                                    }
                                                                }}
                                                            >
                                                                {ROLES[key].label}
                                                            </MenuItem>
                                                        ))}
                                                </>
                                            )}
                                            <MenuLine />
                                            {item.status === 'disabled' ? (
                                                <MenuItem
                                                    onSelect={() =>
                                                        change.mutate({
                                                            id: item._id,
                                                            status: 'active',
                                                        })
                                                    }
                                                >
                                                    Give access back
                                                </MenuItem>
                                            ) : (
                                                <MenuItem
                                                    danger
                                                    disabled={item.role === 'owner'}
                                                    onSelect={async () => {
                                                        const yes = await confirm({
                                                            title: `Remove access for ${name}?`,
                                                            text: invited
                                                                ? 'Their invite link stops working.'
                                                                : 'They are signed out of this workspace. Their work stays.',
                                                            action: 'Remove access',
                                                        });
                                                        if (yes) {
                                                            change.mutate({
                                                                id: item._id,
                                                                status: 'disabled',
                                                            });
                                                        }
                                                    }}
                                                >
                                                    Remove access
                                                </MenuItem>
                                            )}
                                        </Menu>
                                    ) : (
                                        canManage && <span className="btn--icon" />
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </Loaded>
            {active === 1 && canManage && (
                <p className="panel__foot muted">
                    You are the only one here. Invite interviewers so they can add notes and
                    reviews.
                </p>
            )}
            {inviting && (
                <InviteDialog
                    onClose={() => setInviting(false)}
                    onInvited={(result) => {
                        setInviting(false);
                        setLink(result);
                    }}
                />
            )}
            {link && <InviteLink invite={link} onClose={() => setLink(undefined)} />}
        </Panel>
    );
}

type InviteResult = Awaited<ReturnType<typeof inviteMember>>;

function InviteDialog({
    onClose,
    onInvited,
}: {
    onClose: () => void;
    onInvited: (result: InviteResult) => void;
}) {
    const [email, setEmail] = useState('');
    const [role, setRole] = useState<Membership['role']>('recruiter');
    const [checked, setChecked] = useState(false);
    const valid = /^\S+@\S+\.\S+$/.test(email.trim());
    const invite = useMutation({
        mutationFn: () => inviteMember({ email: email.trim(), role }),
        meta: { quiet: true },
        onSuccess: onInvited,
    });
    const submit = (event: FormEvent) => {
        event.preventDefault();
        setChecked(true);
        if (valid) invite.mutate();
    };
    return (
        <Dialog title="Invite someone" onClose={onClose}>
            <form onSubmit={submit} noValidate>
                <div className="dialog__body stack">
                    <Field
                        label="Email"
                        error={checked && !valid ? 'Write a full email address.' : null}
                    >
                        <Input
                            type="email"
                            value={email}
                            onChange={(event) => setEmail(event.target.value)}
                        />
                    </Field>
                    <Field label="Role">
                        <Select
                            value={role}
                            onChange={(event) => setRole(event.target.value as Membership['role'])}
                            options={roleOptions(['recruiter', 'interviewer', 'viewer', 'admin'])}
                        />
                    </Field>
                    {invite.error && <Note tone="danger">{invite.error.message}</Note>}
                </div>
                <div className="dialog__foot">
                    <Button onClick={onClose}>Cancel</Button>
                    <Button type="submit" variant="primary" busy={invite.isPending}>
                        Invite
                    </Button>
                </div>
            </form>
        </Dialog>
    );
}

function InviteLink({ invite, onClose }: { invite: InviteResult; onClose: () => void }) {
    return (
        <Dialog
            title={invite.emailSent ? 'Invite sent' : 'Send them this link'}
            description={
                invite.emailSent
                    ? `${invite.invitedEmail} got an email. You can also send the link yourself.`
                    : `Email is not set up, so ${invite.invitedEmail} was not told yet.`
            }
            onClose={onClose}
        >
            <div className="dialog__body">
                <CopyLink
                    label="Invite link"
                    hint={`Works for 7 days, only for ${invite.invitedEmail}. Older links stop working.`}
                    url={invite.inviteUrl}
                />
            </div>
        </Dialog>
    );
}

function Scorecards() {
    const { canEdit } = useAuth();
    const confirm = useConfirm();
    const [editing, setEditing] = useState<ScorecardTemplate | 'new'>();
    const templates = useQuery({
        queryKey: ['scorecard-templates'],
        queryFn: getScorecardTemplates,
    });
    const remove = useMutation({
        mutationFn: deleteScorecardTemplate,
        onSuccess: () => toast.success('Template deleted.'),
    });
    return (
        <Panel
            title="Scorecard templates"
            flush
            actions={
                canEdit && (
                    <Button size="sm" icon={<Plus size={14} />} onClick={() => setEditing('new')}>
                        New template
                    </Button>
                )
            }
        >
            <Loaded query={templates}>
                {(items) =>
                    items.length === 0 ? (
                        <Empty title="No templates yet">
                            Save a set of skills once and use it in every similar role.
                        </Empty>
                    ) : (
                        <ul className="list">
                            {items.map((item) => (
                                <li key={item._id} className="list__row">
                                    <span className="grow">
                                        <span className="strong">{item.name}</span>
                                        <span className="caption block">
                                            {item.competencies
                                                .map((skill) => skill.name)
                                                .join(', ')}
                                        </span>
                                    </span>
                                    {canEdit && (
                                        <EditMenu
                                            name={item.name}
                                            onEdit={() => setEditing(item)}
                                            onDelete={async () => {
                                                const yes = await confirm({
                                                    title: `Delete “${item.name}”?`,
                                                    text: 'Roles that already use it keep their scorecard.',
                                                    action: 'Delete',
                                                });
                                                if (yes) remove.mutate(item._id);
                                            }}
                                        />
                                    )}
                                </li>
                            ))}
                        </ul>
                    )
                }
            </Loaded>
            {editing && (
                <ScorecardTemplateDialog
                    template={editing === 'new' ? undefined : editing}
                    onClose={() => setEditing(undefined)}
                />
            )}
        </Panel>
    );
}

function EditMenu({
    name,
    onEdit,
    onDelete,
}: {
    name: string;
    onEdit: () => void;
    onDelete: () => void;
}) {
    return (
        <Menu trigger={<IconButton label={`Actions for ${name}`} icon={<Ellipsis size={18} />} />}>
            <MenuItem onSelect={onEdit}>Edit</MenuItem>
            <MenuItem danger onSelect={onDelete}>
                Delete
            </MenuItem>
        </Menu>
    );
}

function ScorecardTemplateDialog({
    template,
    onClose,
}: {
    template?: ScorecardTemplate;
    onClose: () => void;
}) {
    const [value, setValue] = useState<ScorecardInput>({
        name: template?.name ?? '',
        passingScore: template?.passingScore ?? 70,
        competencies: template?.competencies ?? [
            { id: 'skill-1', name: '', description: '', weight: 100 },
        ],
    });
    const [checked, setChecked] = useState(false);
    const problem = scorecardProblem(value);
    const save = useMutation({
        mutationFn: () =>
            saveScorecardTemplate(
                { ...value, roleFamily: template?.roleFamily ?? value.name },
                template?._id,
            ),
        meta: { quiet: true },
        onSuccess: () => {
            toast.success('Template saved.');
            onClose();
        },
    });
    return (
        <Dialog
            title={template ? 'Edit template' : 'New scorecard template'}
            look="side"
            onClose={onClose}
        >
            <form
                noValidate
                onSubmit={(event) => {
                    event.preventDefault();
                    setChecked(true);
                    if (!problem) save.mutate();
                }}
            >
                <div className="dialog__body stack">
                    <Field label="Name">
                        <Input
                            value={value.name}
                            placeholder="Backend engineer"
                            onChange={(event) => setValue({ ...value, name: event.target.value })}
                        />
                    </Field>
                    <ScorecardFields value={value} onChange={setValue} />
                    {checked && problem && <Note tone="danger">{problem}</Note>}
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

const KINDS = [
    ['outreach', 'First contact'],
    ['interview_invite', 'About an interview'],
    ['rejection', 'Rejection'],
] as const;

function EmailTemplates() {
    const { canEdit } = useAuth();
    const confirm = useConfirm();
    const [editing, setEditing] = useState<CommunicationTemplate | 'new'>();
    const templates = useQuery({ queryKey: ['email-templates'], queryFn: getEmailTemplates });
    const remove = useMutation({
        mutationFn: deleteEmailTemplate,
        onSuccess: () => toast.success('Template deleted.'),
    });
    return (
        <Panel
            title="Email templates"
            flush
            actions={
                canEdit && (
                    <Button size="sm" icon={<Plus size={14} />} onClick={() => setEditing('new')}>
                        New template
                    </Button>
                )
            }
        >
            <Loaded query={templates}>
                {(items) =>
                    items.length === 0 ? (
                        <Empty title="No templates yet">
                            Write a message once and reuse it when you email a candidate.
                        </Empty>
                    ) : (
                        <ul className="list">
                            {items.map((item) => (
                                <li key={item._id} className="list__row">
                                    <span className="grow">
                                        <span className="strong">{item.name}</span>
                                        <span className="caption block">{item.subject}</span>
                                    </span>
                                    <Pill>{KINDS.find(([key]) => key === item.kind)?.[1]}</Pill>
                                    {canEdit && (
                                        <EditMenu
                                            name={item.name}
                                            onEdit={() => setEditing(item)}
                                            onDelete={async () => {
                                                const yes = await confirm({
                                                    title: `Delete “${item.name}”?`,
                                                    text: 'Emails already sent stay in the conversation.',
                                                    action: 'Delete',
                                                });
                                                if (yes) remove.mutate(item._id);
                                            }}
                                        />
                                    )}
                                </li>
                            ))}
                        </ul>
                    )
                }
            </Loaded>
            {editing && (
                <EmailTemplateDialog
                    template={editing === 'new' ? undefined : editing}
                    onClose={() => setEditing(undefined)}
                />
            )}
        </Panel>
    );
}

function EmailTemplateDialog({
    template,
    onClose,
}: {
    template?: CommunicationTemplate;
    onClose: () => void;
}) {
    const [form, setForm] = useState<TemplateInput>({
        name: template?.name ?? '',
        kind: template?.kind ?? 'outreach',
        subject: template?.subject ?? '',
        body: template?.body ?? '',
    });
    const ready = form.name.trim().length >= 2 && form.subject.trim() && form.body.trim();
    const save = useMutation({
        mutationFn: () => saveEmailTemplate(form, template?._id),
        meta: { quiet: true },
        onSuccess: () => {
            toast.success('Template saved.');
            onClose();
        },
    });
    return (
        <Dialog
            title={template ? 'Edit template' : 'New email template'}
            look="wide"
            onClose={onClose}
        >
            <form
                noValidate
                onSubmit={(event) => {
                    event.preventDefault();
                    if (ready) save.mutate();
                }}
            >
                <div className="dialog__body stack">
                    <div className="grid-2">
                        <Field label="Name">
                            <Input
                                value={form.name}
                                onChange={(event) => setForm({ ...form, name: event.target.value })}
                            />
                        </Field>
                        <Field label="Used for">
                            <Select
                                value={form.kind}
                                onChange={(event) =>
                                    setForm({
                                        ...form,
                                        kind: event.target.value as TemplateInput['kind'],
                                    })
                                }
                                options={KINDS}
                            />
                        </Field>
                    </div>
                    <Field label="Subject">
                        <Input
                            value={form.subject}
                            onChange={(event) => setForm({ ...form, subject: event.target.value })}
                        />
                    </Field>
                    <Field
                        label="Message"
                        hint="{{candidateName}}, {{jobTitle}} and {{companyName}} are filled in for each person."
                    >
                        <Textarea
                            rows={9}
                            value={form.body}
                            onChange={(event) => setForm({ ...form, body: event.target.value })}
                        />
                    </Field>
                    {save.error && <Note tone="danger">{save.error.message}</Note>}
                </div>
                <div className="dialog__foot">
                    <Button onClick={onClose}>Cancel</Button>
                    <Button type="submit" variant="primary" disabled={!ready} busy={save.isPending}>
                        Save
                    </Button>
                </div>
            </form>
        </Dialog>
    );
}

const PLANS = { free: 'Free', pro: 'Pro', enterprise: 'Enterprise' };

const USAGE = { roles: 'Active roles', candidates: 'Candidates', members: 'Members' };

function Billing() {
    const [params] = useSearchParams();
    const confirm = useConfirm();
    const billing = useQuery({ queryKey: ['billing'], queryFn: getBilling });
    const integrations = useQuery({ queryKey: ['integrations'], queryFn: getIntegrations });
    const checkout = useMutation({
        mutationFn: startCheckout,
        onSuccess: ({ mode, checkoutUrl }) => {
            if (mode === 'stripe') window.location.assign(checkoutUrl);
            else toast.success('Plan changed.');
        },
    });
    const result = params.get('billing');
    return (
        <div className="stack">
            {result === 'success' && (
                <Note tone="good">
                    Payment received. Your plan updates here within a minute or two.
                </Note>
            )}
            {result === 'cancelled' && <Note>Payment was cancelled. Nothing was charged.</Note>}
            <Panel title="Plan">
                <Loaded query={billing} rows={2}>
                    {(data) => (
                        <div className="stack">
                            <div>
                                <p className="figure">{PLANS[data.plan]}</p>
                                {data.subscriptionStatus === 'past_due' && (
                                    <Note tone="warn">The last payment did not go through.</Note>
                                )}
                                {data.currentPeriodEnd && (
                                    <p className="muted">
                                        Current period ends {shortDate(data.currentPeriodEnd)}.
                                    </p>
                                )}
                            </div>
                            {data.usage && (
                                <ul className="stack stack--12">
                                    {data.usage.map(({ key, used, limit }) => (
                                        <li key={key} className="usage">
                                            <span>{USAGE[key]}</span>
                                            <span className="num">
                                                {limit === null ? `${used}` : `${used} of ${limit}`}
                                            </span>
                                            {limit !== null && (
                                                <Meter
                                                    label={USAGE[key]}
                                                    value={Math.min(100, (used / limit) * 100)}
                                                />
                                            )}
                                        </li>
                                    ))}
                                </ul>
                            )}
                            {integrations.data?.payments ? (
                                <div className="row row--wrap">
                                    {(['pro', 'enterprise'] as const)
                                        .filter((plan) => plan !== data.plan)
                                        .map((plan) => (
                                            <Button
                                                key={plan}
                                                busy={
                                                    checkout.isPending &&
                                                    checkout.variables === plan
                                                }
                                                onClick={async () => {
                                                    const yes = await confirm({
                                                        title: `Go to payment for ${PLANS[plan]}?`,
                                                        text: 'The price shows on the next page, before you pay.',
                                                        action: 'Continue',
                                                    });
                                                    if (yes) checkout.mutate(plan);
                                                }}
                                            >
                                                Change to {PLANS[plan]}
                                            </Button>
                                        ))}
                                </div>
                            ) : (
                                <div>
                                    <ButtonLink to="/contact">Contact us to change plan</ButtonLink>
                                </div>
                            )}
                        </div>
                    )}
                </Loaded>
            </Panel>
        </div>
    );
}

const ACTIONS: Record<string, string> = {
    'billing.checkout_started': 'started a payment',
    'billing.plan_changed': 'changed the plan',
    'candidate.applied': 'received an application',
    'candidate.created': 'added a candidate',
    'candidate.email_sent': 'emailed a candidate',
    'candidate.exported': 'downloaded a candidate’s data',
    'candidate.imported': 'imported candidates',
    'candidate.list_exported': 'exported the candidate list',
    'candidate.merged': 'merged two candidates',
    'candidate.privacy_deleted': 'deleted a candidate',
    'candidate.updated': 'changed a candidate',
    'comment.created': 'commented',
    'evaluation.reviewed': 'checked a scorecard',
    'evaluation.score_overridden': 'changed a score',
    'hiring_decision.created': 'made a hiring decision',
    'interview.booking_link_created': 'made a link to choose an interview time',
    'interview.booking_sent': 'let a candidate choose an interview time',
    'interview.cancelled': 'cancelled an interview',
    'interview.deleted': 'deleted an interview',
    'interview.invite_previewed': 'prepared an interview invite',
    'interview.invite_sent': 'sent an interview invite',
    'job.published': 'published a role',
    'job.unpublished': 'stopped applications for a role',
    'job.deleted': 'archived a role',
    'member.invited': 'invited a member',
    'member.joined': 'joined the workspace',
    'member.updated': 'changed a member’s access',
    'offer.accepted': 'recorded an accepted offer',
    'offer.created': 'wrote an offer',
    'offer.declined': 'recorded a declined offer',
    'offer.sent': 'sent an offer',
    'offer.withdrawn': 'withdrew an offer',
    'organization.updated': 'changed the careers page',
    'organization.renamed': 'renamed the workspace',
    'review.created': 'asked for a review',
    'review.updated': 'answered a review',
};

function Activity() {
    const { nameOf } = useMemberName();
    const [type, setType] = useState('');
    const logs = useQuery({
        queryKey: ['audit', type],
        queryFn: () => getAuditLogs({ resourceType: type || undefined, limit: 200 }),
    });
    return (
        <Panel
            title="Activity log"
            flush
            actions={
                <Select
                    aria-label="Show"
                    value={type}
                    onChange={(event) => setType(event.target.value)}
                    options={[
                        ['', 'Everything'],
                        ['candidate', 'Candidates'],
                        ['interview', 'Interviews'],
                        ['evaluation', 'Scorecards'],
                        ['member', 'Members'],
                    ]}
                />
            }
        >
            <Loaded query={logs}>
                {(items) =>
                    items.length === 0 ? (
                        <Empty title="Nothing here yet">
                            Exports, deletions, decisions and access changes are recorded here.
                        </Empty>
                    ) : (
                        <ul className="list">
                            {items.map((item) => (
                                <li key={item._id} className="list__row">
                                    <span className="grow">
                                        <span className="strong">
                                            {item.actorUserId ? nameOf(item.actorUserId) : 'System'}
                                        </span>{' '}
                                        {ACTIONS[item.action] ?? item.action.replace(/[._]/g, ' ')}
                                    </span>
                                    <span className="caption">{dateTime(item.createdAt)}</span>
                                </li>
                            ))}
                        </ul>
                    )
                }
            </Loaded>
        </Panel>
    );
}

function Account() {
    const { user, logout } = useAuth();
    const theme = useTheme();
    const reset = useMutation({
        mutationFn: () => requestPasswordReset(user!.email),
        onSuccess: () =>
            toast.success('If email is set up, a link to change your password is on its way.'),
    });
    return (
        <div className="stack">
            <Panel title="You">
                <dl className="facts">
                    <dt>Name</dt>
                    <dd>{user?.name}</dd>
                    <dt>Email</dt>
                    <dd>{user?.email}</dd>
                    <dt>Role</dt>
                    <dd>
                        {user?.workspaceRole &&
                            `${ROLES[user.workspaceRole].label}: ${ROLES[user.workspaceRole].can.toLowerCase()}`}
                    </dd>
                </dl>
            </Panel>
            <Panel title="Colours">
                <Toggles<ThemeChoice>
                    label="Colours"
                    value={theme}
                    onChange={setTheme}
                    options={[
                        ['system', 'Same as device'],
                        ['light', 'Light'],
                        ['dark', 'Dark'],
                    ]}
                />
            </Panel>
            <Panel title="Password and sign-in">
                <div className="row row--wrap">
                    <Button busy={reset.isPending} onClick={() => reset.mutate()}>
                        Email me a password link
                    </Button>
                    <Button onClick={logout}>Sign out</Button>
                </div>
            </Panel>
        </div>
    );
}
