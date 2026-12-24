import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { BarChart3, BookOpen, Building2, ClipboardList, Cpu, FolderKanban, LogOut, Moon, Settings, ShieldCheck, Sun, UserCog, Users } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useTheme } from '../../context/ThemeContext'

const NAV = [
  ['/admin', 'Dashboard', BarChart3, true],
  ['/admin/users', 'User Management', Users],
  ['/admin/companies', 'Company Management', Building2],
  ['/admin/workspaces', 'Workspace Management', FolderKanban],
  ['/admin/published-models', 'Published Models', BookOpen],
  ['/admin/assignments', 'Model Assignments', UserCog],
  ['/admin/audit-logs', 'Audit Logs', ClipboardList],
  ['/admin/settings', 'Admin Settings', Settings],
  ['/admin/llm', 'LLM Connections', Cpu],
]

export default function AdminLayout() {
  const { user, logout } = useAuth()
  const { theme, toggle } = useTheme() || {}
  const nav = useNavigate()
  return (
    <div className="flex min-h-screen bg-bg text-ink">
      <aside className="flex w-60 shrink-0 flex-col border-r border-line bg-surface p-3" aria-label="Admin navigation">
        <div className="flex items-center gap-2 px-2 py-3 text-sm font-semibold"><ShieldCheck size={18} className="text-brand" /> Admin Panel</div>
        <nav className="mt-2 flex flex-1 flex-col gap-1">
          {NAV.map(([to, label, Icon, end]) => (
            <NavLink key={to} to={to} end={end}
              className={({ isActive }) => `flex items-center gap-2 rounded-xl px-3 py-2 text-sm transition ${isActive ? 'bg-brand/10 font-medium text-brand' : 'text-muted hover:bg-surface2 hover:text-ink'}`}>
              <Icon size={16} /> {label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-line pt-3 text-xs text-muted">
          <div className="truncate px-2" title={user?.email}>{user?.display_name}</div>
          <div className="mt-2 flex gap-2">
            {toggle && <button className="btn-ghost btn-sm" aria-label="Toggle theme" onClick={toggle}>{theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}</button>}
            <button className="btn-ghost btn-sm flex-1" onClick={async () => { await logout(); nav('/login') }}><LogOut size={14} /> Sign out</button>
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1 overflow-y-auto p-6"><Outlet /></main>
    </div>
  )
}
