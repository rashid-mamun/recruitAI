import { Suspense, useEffect, useRef, useState, type ReactElement } from 'react';
import { useQuery } from '@tanstack/react-query';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
    BarChart3,
    BriefcaseBusiness,
    CalendarDays,
    Check,
    ChevronsUpDown,
    Ellipsis,
    LogOut,
    Monitor,
    Moon,
    PanelLeft,
    Search,
    Settings,
    Sun,
    SunMedium,
    Users,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { getMyWorkspaces } from '@/services/api';
import { Avatar, IconButton, Loading, Menu, MenuItem, MenuLabel, MenuLine } from '@/ui';
import { Notifications } from './Notifications';
import { VerifyBanner } from './VerifyBanner';
import { SearchDialog } from './SearchDialog';
import { setTheme, useTheme, type ThemeChoice } from './theme';

const PAGES = [
    { to: '/today', label: 'Today', icon: SunMedium, everyone: true },
    { to: '/jobs', label: 'Roles', icon: BriefcaseBusiness },
    { to: '/candidates', label: 'Candidates', icon: Users },
    { to: '/interviews', label: 'Interviews', icon: CalendarDays, everyone: true },
    { to: '/reports', label: 'Reports', icon: BarChart3 },
    { to: '/settings', label: 'Settings', icon: Settings, everyone: true },
];

const NARROW_KEY = 'recruitai-nav-narrow';

export default function Shell() {
    const { isInterviewer } = useAuth();
    const [narrow, setNarrow] = useState(() => localStorage.getItem(NARROW_KEY) === '1');
    const [searching, setSearching] = useState(false);
    const main = useRef<HTMLElement>(null);
    const { pathname } = useLocation();
    const pages = PAGES.filter((page) => page.everyone || !isInterviewer);

    useEffect(() => localStorage.setItem(NARROW_KEY, narrow ? '1' : '0'), [narrow]);
    useEffect(() => {
        window.scrollTo(0, 0);
        // Screen readers start from the new page, not from the link that was pressed.
        main.current?.focus({ preventScroll: true });
    }, [pathname]);
    useEffect(() => {
        if (isInterviewer) return;
        const open = (event: KeyboardEvent) => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
                event.preventDefault();
                setSearching(true);
            }
        };
        window.addEventListener('keydown', open);
        return () => window.removeEventListener('keydown', open);
    }, [isInterviewer]);

    const searchButton = !isInterviewer && (
        <IconButton
            label="Search (Ctrl K)"
            icon={<Search size={18} />}
            onClick={() => setSearching(true)}
        />
    );

    return (
        <div className={`app ${narrow ? 'app--narrow' : ''}`}>
            <a className="skip" href="#main">
                Skip to content
            </a>
            <aside className="nav" aria-label="Workspace">
                <div className="nav__top">
                    <WorkspaceMenu />
                    <IconButton
                        className="nav__fold"
                        label={narrow ? 'Widen menu' : 'Narrow menu'}
                        icon={<PanelLeft size={18} />}
                        onClick={() => setNarrow(!narrow)}
                    />
                </div>
                <div className="nav__tools">
                    {searchButton}
                    <Notifications />
                </div>
                <nav aria-label="Main">
                    {pages.map(({ to, label, icon: Icon }) => (
                        <NavLink key={to} to={to} className="nav__link" title={label}>
                            <Icon size={18} aria-hidden />
                            <span>{label}</span>
                        </NavLink>
                    ))}
                </nav>
                <AccountMenu />
            </aside>

            <header className="topbar">
                <WorkspaceMenu />
                <div className="row">
                    {searchButton}
                    <Notifications />
                </div>
            </header>

            <main id="main" ref={main} tabIndex={-1}>
                <VerifyBanner />
                <Suspense fallback={<Loading />}>
                    <Outlet />
                </Suspense>
            </main>

            <nav className="bottombar" aria-label="Main">
                {pages
                    .filter((page) => !['/reports', '/settings'].includes(page.to))
                    .map(({ to, label, icon: Icon }) => (
                        <NavLink key={to} to={to} className="bottombar__item">
                            <Icon size={20} aria-hidden />
                            {label}
                        </NavLink>
                    ))}
                <MoreMenu pages={pages} />
            </nav>
            {searching && <SearchDialog onClose={() => setSearching(false)} />}
        </div>
    );
}

function WorkspaceMenu() {
    const { user, switchWorkspace } = useAuth();
    const name = user?.organization?.name ?? 'Workspace';
    const { data: memberships = [] } = useQuery({
        queryKey: ['my-workspaces'],
        queryFn: getMyWorkspaces,
    });
    const label = (
        <>
            <Avatar name={name} />
            <span className="nav__name truncate">{name}</span>
        </>
    );
    if (memberships.length < 2) return <div className="nav__workspace">{label}</div>;
    return (
        <Menu
            align="start"
            trigger={
                <button type="button" className="nav__workspace" title="Change workspace">
                    {label}
                    <ChevronsUpDown size={14} className="nav__name" aria-hidden />
                </button>
            }
        >
            <MenuLabel>Workspaces</MenuLabel>
            {memberships.map((item) => (
                <MenuItem
                    key={item._id}
                    onSelect={() => void switchWorkspace(item.organizationId)}
                    disabled={item.organizationId === user?.organization?._id}
                >
                    <span className="grow">{item.organization?.name ?? 'Workspace'}</span>
                    {item.organizationId === user?.organization?._id && <Check size={16} />}
                </MenuItem>
            ))}
        </Menu>
    );
}

const THEMES: Array<[ThemeChoice, string, ReactElement]> = [
    ['system', 'Same as device', <Monitor key="s" size={16} />],
    ['light', 'Light', <Sun key="l" size={16} />],
    ['dark', 'Dark', <Moon key="d" size={16} />],
];

function AccountItems() {
    const { logout } = useAuth();
    const theme = useTheme();
    return (
        <>
            <MenuLabel>Colours</MenuLabel>
            {THEMES.map(([key, label, icon]) => (
                <MenuItem key={key} icon={icon} onSelect={() => setTheme(key)}>
                    <span className="grow">{label}</span>
                    {theme === key && <Check size={16} aria-label="Selected" />}
                </MenuItem>
            ))}
            <MenuLine />
            <MenuItem icon={<LogOut size={16} />} onSelect={logout}>
                Sign out
            </MenuItem>
        </>
    );
}

function AccountMenu() {
    const { user } = useAuth();
    const name = user?.name ?? '';
    return (
        <Menu
            align="start"
            trigger={
                <button type="button" className="nav__account" title="Your account">
                    <Avatar name={name} />
                    <span className="nav__name truncate">
                        {name}
                        <span className="caption truncate">{user?.email}</span>
                    </span>
                </button>
            }
        >
            <AccountItems />
        </Menu>
    );
}

function MoreMenu({ pages }: { pages: typeof PAGES }) {
    const navigate = useNavigate();
    return (
        <Menu
            trigger={
                <button type="button" className="bottombar__item">
                    <Ellipsis size={20} aria-hidden />
                    More
                </button>
            }
        >
            {pages
                .filter((page) => ['/reports', '/settings'].includes(page.to))
                .map(({ to, label, icon: Icon }) => (
                    <MenuItem key={to} icon={<Icon size={16} />} onSelect={() => navigate(to)}>
                        {label}
                    </MenuItem>
                ))}
            <MenuLine />
            <AccountItems />
        </Menu>
    );
}
