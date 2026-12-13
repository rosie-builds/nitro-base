import React, { useState } from 'react'
import { useApp, type Screen } from '../lib/store'
import { Icon } from './ui'

const NAV: { group: string; items: { id: Screen; icon: string; key: string }[] }[] = [
  { group: 'nav.group.main', items: [
    { id: 'overview', icon: 'overview', key: 'nav.overview' },
    { id: 'tables', icon: 'table', key: 'nav.tables' },
    { id: 'sql', icon: 'code', key: 'nav.sql' },
    { id: 'auth', icon: 'users', key: 'nav.auth' },
    { id: 'storage', icon: 'folder', key: 'nav.storage' },
    { id: 'functions', icon: 'fn', key: 'nav.functions' },
  ] },
  { group: 'nav.group.tools', items: [
    { id: 'ai', icon: 'sparkles', key: 'nav.ai' },
    { id: 'watchers', icon: 'eye', key: 'nav.watchers' },
  ] },
  { group: 'nav.group.system', items: [
    { id: 'notifications', icon: 'bell', key: 'nav.notifications' },
    { id: 'settings', icon: 'settings', key: 'nav.settings' },
    { id: 'guide', icon: 'book', key: 'nav.guide' },
  ] },
]

export function Layout({ children }: { children: React.ReactNode }) {
  const { t, screen, setScreen, project, online, notifications, lang, setLang, sidebarOpen, setSidebarOpen, setActiveProject, projects } = useApp()
  const unread = notifications.filter((n) => !n.read).length
  const [switcher, setSwitcher] = useState(false)

  const titles: Record<Screen, [string, string]> = {
    overview: ['ov.title', 'ov.sub'], tables: ['tb.title', 'tb.sub'], sql: ['sql.title', 'sql.sub'],
    auth: ['auth.title', 'auth.sub'], storage: ['st.title', 'st.sub'], functions: ['fn.title', 'fn.sub'],
    ai: ['ai.title', 'ai.sub'], watchers: ['wt.title', 'wt.sub'], notifications: ['nt.title', 'nt.title'],
    settings: ['set.title', 'set.title'], guide: ['gd.title', 'gd.sub'],
  }
  const [tk, sk] = titles[screen]

  return (
    <div className="shell">
      {sidebarOpen && <div className="sidebar-scrim" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-mark">NB</div>
          <div>
            <div className="brand-name">{t('app.name')}</div>
            <div className="brand-sub">{t('app.tag')}</div>
          </div>
        </div>
        {NAV.map((g) => (
          <div key={g.group}>
            <div className="nav-group">{t(g.group)}</div>
            {g.items.map((it) => (
              <button key={it.id} data-nav={it.id} className={`nav-item ${screen === it.id ? 'active' : ''}`}
                onClick={() => { setScreen(it.id); setSidebarOpen(false) }}>
                <span className="nav-ico"><Icon name={it.icon} size={16} /></span>
                <span>{t(it.key)}</span>
                {it.id === 'notifications' && unread > 0 && <span className="nav-badge">{unread}</span>}
              </button>
            ))}
          </div>
        ))}
        <div className="sidebar-foot">
          <button className="conn-chip" onClick={() => setSwitcher(true)}>
            <span className={`dot ${online === 'on' ? 'on' : online === 'off' ? 'err' : ''}`} />
            <span className="ellipsis flex1" style={{ textAlign: 'start' }}>{project?.name || t('connect.title')}</span>
            <Icon name="chevron" size={13} />
          </button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button className="btn icon sm ghost menu-btn" onClick={() => setSidebarOpen(true)} aria-label="menu"><Icon name="menu" /></button>
          <div>
            <div className="page-title">{t(tk)}</div>
            <div className="page-sub">{t(sk)}</div>
          </div>
          <div className="topbar-spacer" />
          <div className="pill-tabs">
            <button className={`pill ${lang === 'ar' ? 'active' : ''}`} onClick={() => setLang('ar')}>عربي</button>
            <button className={`pill ${lang === 'en' ? 'active' : ''}`} onClick={() => setLang('en')}>EN</button>
          </div>
          <button className="btn icon sm" title={t('nav.notifications')} onClick={() => setScreen('notifications')} style={{ position: 'relative' }}>
            <Icon name="bell" size={15} />
            {unread > 0 && <span style={{ position: 'absolute', top: -4, insetInlineEnd: -4, background: 'var(--danger)', color: '#fff', fontSize: 9, borderRadius: 20, padding: '0 4px', minWidth: 14, textAlign: 'center' }}>{unread}</span>}
          </button>
        </header>
        {children}
      </div>

      {switcher && (
        <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) setSwitcher(false) }}>
          <div className="modal" style={{ maxWidth: 460 }}>
            <div className="modal-head"><div className="strong flex1">{t('connect.switch')}</div>
              <button className="btn icon sm ghost" onClick={() => setSwitcher(false)}><Icon name="x" size={14} /></button>
            </div>
            <div className="modal-body" style={{ gap: 6 }}>
              {projects.map((p) => (
                <button key={p.id} className={`list-row ${p.id === project?.id ? 'sel' : ''}`} style={{ background: 'none', border: '1px solid var(--line)', borderRadius: 8, cursor: 'pointer', width: '100%', color: 'inherit', textAlign: 'start', fontFamily: 'inherit' }}
                  onClick={() => { setActiveProject(p.id); setSwitcher(false) }}>
                  <span className={`dot ${p.id === project?.id ? 'on' : ''}`} />
                  <span className="flex1">
                    <div className="strong">{p.name}</div>
                    <div className="small muted mono ellipsis" style={{ maxWidth: 320 }}>{p.url}</div>
                  </span>
                  {p.id === project?.id && <Icon name="check" size={14} />}
                </button>
              ))}
            </div>
            <div className="modal-foot">
              <button className="btn" onClick={() => { setSwitcher(false); setScreen('settings') }}>{t('nav.settings')}</button>
              <button className="btn primary" onClick={() => { setSwitcher(false); setScreen('settings') }}>
                <Icon name="plus" size={14} />{t('connect.addNew')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export function Toasts() {
  const { toasts } = useApp()
  return (
    <div className="toasts">
      {toasts.map((x) => (
        <div key={x.id} className={`toast ${x.level}`}>
          <div className="toast-title">{x.title}</div>
          {x.body && <div className="small muted" style={{ wordBreak: 'break-word' }}>{x.body}</div>}
        </div>
      ))}
    </div>
  )
}
