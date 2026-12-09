import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bot,
  Code2,
  FolderKanban,
  History,
  Menu,
  MessageSquare,
  Mic,
  Moon,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  Sun,
  User,
  X,
} from 'lucide-react';
import { actaApi } from '../../services/api';
import type { HealthResponse, HistorySummary } from '../../shared/types';
import { ActaMark } from '../brand/ActaLogo';

interface AppShellProps {
  children: ReactNode;
  health: HealthResponse | null;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onNewChat?: () => void;
}

const PROJECTS = [
  { path: '/voice', label: 'Live Voice Agent', icon: Mic },
  { path: '/autonomous', label: 'Autonomous Agent', icon: Bot },
  { path: '/intelligence', label: 'Data Intelligence', icon: BarChart3 },
  { path: '/interaction', label: 'Multimodal Chat', icon: MessageSquare },
  { path: '/developer', label: 'Developer Studio', icon: Code2 },
  { path: '/brand', label: 'Brand Identity', icon: Palette },
];

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - Date.parse(iso);
  if (!Number.isFinite(diffMs) || diffMs < 60_000) return 'Just now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export function AppShell({ children, health, theme, onToggleTheme, onNewChat }: AppShellProps) {
  const location = useLocation();
  const navigate = useNavigate();

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [history, setHistory] = useState<HistorySummary | null>(null);

  useEffect(() => {
    void actaApi
      .getHistory()
      .then(setHistory)
      .catch(() => {});
  }, [location.pathname, location.search]);

  function handleNewChatClick() {
    onNewChat?.();
    navigate('/', { state: { resetHome: Date.now() } });
    setMobileMenuOpen(false);
  }

  const query = searchQuery.trim().toLowerCase();
  const recentExecutions = (history?.executions ?? []).filter(
    (s) => !query || s.goal.toLowerCase().includes(query),
  );

  const sidebarContent = (
    <div className="flex h-full flex-col bg-slate-50 dark:bg-[#0f1218]">
      {/* Sidebar Top */}
      <div className="flex h-14 items-center justify-between px-3.5">
        <button
          type="button"
          onClick={handleNewChatClick}
          className="inline-flex flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#171b24] dark:text-zinc-100 dark:hover:bg-[#1f2430]"
        >
          <Plus className="h-3.5 w-3.5 text-blue-500" aria-hidden="true" />
          <span>New Chat</span>
        </button>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Collapse sidebar"
          className="ml-2 hidden rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-zinc-100 lg:inline-flex"
        >
          <PanelLeftClose className="h-4 w-4" />
        </button>
      </div>

      {/* Search Conversations */}
      <div className="px-3.5 pb-3">
        <label htmlFor="sidebar-search" className="sr-only">
          Search conversations
        </label>
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-zinc-500"
            aria-hidden="true"
          />
          <input
            id="sidebar-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search conversations"
            className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-white/[0.07] dark:bg-[#141820] dark:text-zinc-200 dark:placeholder:text-zinc-500"
          />
        </div>
      </div>

      {/* Scrollable Sections */}
      <div className="flex-1 space-y-5 overflow-y-auto px-3 py-2">
        {/* Recent Conversations & Saved Tasks */}
        <div>
          <p className="px-2 pb-1.5 text-[11px] font-medium text-slate-500 dark:text-zinc-500">
            Recent Conversations
          </p>
          {recentExecutions.length === 0 ? (
            <p className="px-2 py-2 text-xs text-slate-400 dark:text-zinc-600">
              {query ? 'No matching tasks found.' : 'No recent sessions yet.'}
            </p>
          ) : (
            <ul className="space-y-0.5">
              {recentExecutions.slice(0, 7).map((sess) => (
                <li key={sess.id}>
                  <button
                    type="button"
                    onClick={() => {
                      navigate(`/?session=${encodeURIComponent(sess.id)}`);
                      setMobileMenuOpen(false);
                    }}
                    className="group flex w-full flex-col rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-slate-200/60 dark:hover:bg-white/[0.05]"
                  >
                    <span className="truncate text-xs font-medium text-slate-800 group-hover:text-slate-950 dark:text-zinc-200 dark:group-hover:text-white">
                      {sess.goal}
                    </span>
                    <span className="mt-0.5 text-[11px] text-slate-400 dark:text-zinc-500">
                      {sess.status.toLowerCase()} · {formatRelativeTime(sess.updatedAt)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Saved Tasks shortcut */}
        <div>
          <p className="px-2 pb-1.5 text-[11px] font-medium text-slate-500 dark:text-zinc-500">
            Saved Tasks
          </p>
          <Link
            to="/history"
            onClick={() => setMobileMenuOpen(false)}
            className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors ${
              location.pathname === '/history'
                ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
                : 'text-slate-700 hover:bg-slate-200/60 dark:text-zinc-300 dark:hover:bg-white/[0.05]'
            }`}
          >
            <History className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="flex-1 truncate">All Saved Executions</span>
            <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-zinc-500">
              {history?.stats.totalExecutions ?? 0}
            </span>
          </Link>
        </div>

        {/* Projects / Workspaces */}
        <div>
          <p className="flex items-center gap-1.5 px-2 pb-1.5 text-[11px] font-medium text-slate-500 dark:text-zinc-500">
            <FolderKanban className="h-3 w-3" aria-hidden="true" />
            <span>Projects &amp; Workspaces</span>
          </p>
          <nav className="space-y-0.5" aria-label="Workspaces">
            {PROJECTS.map((proj) => {
              const Icon = proj.icon;
              const active = location.pathname === proj.path;
              return (
                <Link
                  key={proj.path}
                  to={proj.path}
                  onClick={() => setMobileMenuOpen(false)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
                      : 'text-slate-700 hover:bg-slate-200/60 dark:text-zinc-300 dark:hover:bg-white/[0.05]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{proj.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Sidebar Footer: Settings */}
      <div className="border-t border-slate-200 p-3 dark:border-white/[0.07]">
        <button
          type="button"
          onClick={() => {
            setSettingsOpen(true);
            setMobileMenuOpen(false);
          }}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-200/60 dark:text-zinc-300 dark:hover:bg-white/[0.05]"
        >
          <Settings className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Settings</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-white text-slate-900 dark:bg-[#0b0d11] dark:text-zinc-100">
      <div className="flex min-h-screen">
        {/* Desktop Collapsible Left Sidebar */}
        {sidebarOpen && (
          <aside
            aria-label="Conversation sidebar"
            className="hidden w-64 shrink-0 border-r border-slate-200 dark:border-white/[0.07] lg:block"
          >
            <div className="sticky top-0 h-screen">{sidebarContent}</div>
          </aside>
        )}

        {/* Mobile Slide-Out Navigation Drawer */}
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-50 flex lg:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation"
          >
            <div
              className="fixed inset-0 bg-black/70 transition-opacity"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <aside className="relative z-10 h-full w-72 border-r border-slate-200 dark:border-white/[0.08]">
              {sidebarContent}
            </aside>
          </div>
        )}

        {/* Main Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Minimal 3-Zone Top Navigation Bar */}
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-6 border-b border-slate-200/80 bg-white/95 px-4 backdrop-blur-sm dark:border-white/[0.07] dark:bg-[#0b0d11]/95 sm:px-6">
            {/* Zone 1: Brand & Sidebar Toggle */}
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open menu"
                className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-zinc-400 dark:hover:bg-white/[0.06] lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>

              {!sidebarOpen && (
                <button
                  type="button"
                  onClick={() => setSidebarOpen(true)}
                  aria-label="Expand sidebar"
                  className="hidden rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-zinc-400 dark:hover:bg-white/[0.06] lg:inline-flex"
                >
                  <PanelLeftOpen className="h-4 w-4" />
                </button>
              )}

              <button
                type="button"
                onClick={handleNewChatClick}
                className="flex items-center gap-2.5 text-base font-bold tracking-[0.14em] text-slate-950 whitespace-nowrap shrink-0 dark:text-white"
              >
                <ActaMark variant={theme === 'dark' ? 'dark' : 'light'} size={24} />
                <span className="font-display">ACTA</span>
              </button>
            </div>

            {/* Zone 2: Minimal Center Navigation */}
            <nav
              aria-label="Top navigation"
              className="hidden items-center gap-6 text-sm font-medium text-slate-600 dark:text-zinc-400 md:flex"
            >
              <button
                type="button"
                onClick={handleNewChatClick}
                className="transition-colors hover:text-slate-950 whitespace-nowrap shrink-0 dark:hover:text-white"
              >
                New Chat
              </button>
              <Link
                to="/voice"
                className="transition-colors hover:text-slate-950 whitespace-nowrap shrink-0 dark:hover:text-white"
              >
                Live Voice
              </Link>
              <Link
                to="/autonomous"
                className="transition-colors hover:text-slate-950 whitespace-nowrap shrink-0 dark:hover:text-white"
              >
                Discover
              </Link>
              <Link
                to="/history"
                className="transition-colors hover:text-slate-950 whitespace-nowrap shrink-0 dark:hover:text-white"
              >
                History
              </Link>
            </nav>

            {/* Zone 3: Settings & User Profile */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 dark:text-zinc-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
              >
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                aria-label="Open settings and profile"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0 dark:border-white/[0.09] dark:bg-[#141820] dark:text-zinc-200 dark:hover:bg-[#1b202b]"
              >
                <User className="h-3.5 w-3.5 text-blue-500" aria-hidden="true" />
                <span className="hidden sm:inline">Settings</span>
              </button>
            </div>
          </header>

          <main className="flex-1">{children}</main>
        </div>
      </div>

      {/* Settings & Profile Dialog */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="acta-settings-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-white/[0.09] dark:bg-[#141820]">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4 dark:border-white/[0.07]">
              <h2 id="acta-settings-title" className="font-display text-base font-semibold">
                ACTA Settings &amp; Runtime
              </h2>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="Close settings"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-zinc-400 dark:hover:bg-white/[0.06]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex items-center justify-between border-b border-slate-100 py-2 dark:border-white/[0.06]">
                <dt className="text-slate-500 dark:text-zinc-400">Appearance</dt>
                <dd>
                  <button
                    type="button"
                    onClick={onToggleTheme}
                    className="rounded-lg border border-slate-200 px-3 py-1 text-xs font-medium dark:border-white/[0.1] dark:bg-[#1b202b]"
                  >
                    {theme === 'dark' ? 'Dark Charcoal' : 'Light Slate'}
                  </button>
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-slate-100 py-2 dark:border-white/[0.06]">
                <dt className="text-slate-500 dark:text-zinc-400">Gemini Model</dt>
                <dd className="font-mono text-xs text-slate-900 dark:text-zinc-100">
                  {health?.model ?? 'gemini-4-hydrogen'}
                </dd>
              </div>
              <div className="flex items-center justify-between border-b border-slate-100 py-2 dark:border-white/[0.06]">
                <dt className="text-slate-500 dark:text-zinc-400">Backend Engine</dt>
                <dd className="text-xs font-medium text-slate-900 dark:text-zinc-100">
                  {health?.geminiConfigured ? 'Connected' : 'Waiting for API secret'}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500 dark:text-zinc-400">Execution Safety</dt>
                <dd className="font-mono text-xs tabular-nums text-slate-900 dark:text-zinc-100">
                  12 max steps · 2 retries · 15s tool cap
                </dd>
              </div>
            </dl>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
