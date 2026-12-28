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
import { needsYou, useToday } from '@/hooks/useToday';
import { buildApiUrl, getMyWorkspaces } from '@/services/api';
import { IconButton, initials, Loading, Menu, MenuItem, MenuLabel, MenuLine } from '@/ui';
import { Notifications } from './Notifications';
import { VerifyBanner } from './VerifyBanner';
import { SearchDialog } from './SearchDialog';
import { useMedia } from '@/hooks/useMedia';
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
    const tablet = useMedia('(max-width: 1023px)');
    const today = useToday();
    const waiting = today.data ? needsYou(today.data) : 0;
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

    return (
        <div className={`app ${narrow || tablet ? 'app--narrow' : ''}`}>
            <a className="skip" href="#main">
                Skip to content
            </a>
            <aside className="nav" aria-label="Workspace">
                <div className="nav__top">
                    <WorkspaceMenu />
                    {!tablet && (
                        <IconButton
                            label={narrow ? 'Widen menu' : 'Narrow menu'}
                            icon={<PanelLeft size={18} />}
                            onClick={() => setNarrow(!narrow)}
                        />
                    )}
                </div>
                {!isInterviewer && (
                    <button
                        type="button"
                        className="nav__search"
                        title="Search (Ctrl K)"
                        onClick={() => setSearching(true)}
                    >
                        <Search size={16} aria-hidden />
                        <span>Search</span>
                        <kbd aria-hidden>Ctrl K</kbd>
                    </button>
                )}
                <nav aria-label="Main">
                    {pages.map(({ to, label, icon: Icon }) => (
                        <NavLink key={to} to={to} className="nav__link" title={label}>
                            <Icon size={18} aria-hidden />
                            <span>{label}</span>
                            {to === '/today' && waiting > 0 && (
                                <b className="nav__count">
                                    {waiting}
                                    <span className="sr-only"> waiting for you</span>
                                </b>
                            )}
                        </NavLink>
                    ))}
                </nav>
                <div className="nav__foot">
                    <AccountMenu />
                    <Notifications side="top" />
                </div>
            </aside>

            <header className="topbar">
                <WorkspaceMenu />
                <div className="row">
                    {!isInterviewer && (
                        <IconButton
                            label="Search"
                            icon={<Search size={20} />}
                            onClick={() => setSearching(true)}
                        />
                    )}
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
    const logo = user?.organization?.logo;
    const { data: memberships = [] } = useQuery({
        queryKey: ['my-workspaces'],
        queryFn: getMyWorkspaces,
    });
    const label = (
        <>
            {logo ? (
                <img className="nav__logo" src={buildApiUrl(logo)} alt="" />
            ) : (
                <span className="nav__logo" aria-hidden>
                    {initials(name)}
                </span>
            )}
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
    const { user, logout } = useAuth();
    const theme = useTheme();
    return (
        <>
            <MenuLabel>
                <span className="strong">{user?.name}</span>
                <span className="block">{user?.email}</span>
            </MenuLabel>
            <MenuLine />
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
                    <span className="nav__me" aria-hidden>
                        {initials(name)}
                    </span>
                    <span className="nav__name truncate">{name.split(' ')[0]}</span>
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
