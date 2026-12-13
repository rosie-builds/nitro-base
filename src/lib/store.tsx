import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { SupabaseApi } from './api'
import { makeT, type TFn } from './i18n'
import { useWatcherEngine } from './watchers'
import { DEFAULT_SETTINGS, type AppNotification, type Lang, type NotifLevel, type Project, type Settings, type TableInfo } from './types'

const LS = {
  projects: 'nb.projects.v1',
  settings: 'nb.settings.v1',
  notifs: 'nb.notifications.v1',
  history: 'nb.sqlhistory.v1',
  saved: 'nb.sqlsaved.v1',
  watches: 'nb.watches.v1',
}

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    return { ...(fallback as object), ...(JSON.parse(raw) as object) } as T
  } catch { return fallback }
}
function loadArr<T>(key: string): T[] {
  try { const raw = localStorage.getItem(key); return raw ? (JSON.parse(raw) as T[]) : [] } catch { return [] }
}

export type Screen = 'overview' | 'tables' | 'sql' | 'auth' | 'storage' | 'functions' | 'ai' | 'watchers' | 'notifications' | 'settings' | 'guide'
export interface LogEntry { id: string; ts: number; text: string; level: NotifLevel }

interface Ctx {
  lang: Lang
  t: TFn
  dir: 'rtl' | 'ltr'
  setLang: (l: Lang) => void
  settings: Settings
  saveSettings: (patch: Partial<Settings>) => void
  projects: Project[]
  project: Project | null
  api: SupabaseApi | null
  addProject: (p: Project) => void
  updateProject: (p: Project) => void
  removeProject: (id: string) => void
  setActiveProject: (id: string) => void
  screen: Screen
  setScreen: (s: Screen) => void
  tables: TableInfo[]
  tablesLoading: boolean
  tablesError: string | null
  refreshSchema: (force?: boolean) => Promise<void>
  online: 'unknown' | 'on' | 'off'
  latency: number | null
  notifications: AppNotification[]
  notify: (level: NotifLevel, title: string, body?: string, source?: string) => void
  markAllRead: () => void
  clearNotifications: () => void
  toasts: { id: string; level: NotifLevel; title: string; body?: string }[]
  toast: (level: NotifLevel, title: string, body?: string) => void
  log: LogEntry[]
  addLog: (text: string, level?: NotifLevel) => void
  sqlHistory: string[]
  pushHistory: (sql: string) => void
  clearHistory: () => void
  savedQueries: { id: string; name: string; sql: string; ts: number }[]
  saveQuery: (name: string, sql: string) => void
  removeQuery: (id: string) => void
  watches: import('./types').Watch[]
  setWatches: (w: import('./types').Watch[]) => void
  sidebarOpen: boolean
  setSidebarOpen: (v: boolean) => void
}

const AppCtx = createContext<Ctx | null>(null)
export const useApp = () => {
  const c = useContext(AppCtx)
  if (!c) throw new Error('useApp outside provider')
  return c
}

const uid = () => Math.random().toString(36).slice(2, 10)

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<Settings>(() => load(LS.settings, DEFAULT_SETTINGS))
  const [projects, setProjects] = useState<Project[]>(() => loadArr<Project>(LS.projects))
  const [notifications, setNotifications] = useState<AppNotification[]>(() => loadArr<AppNotification>(LS.notifs))
  const [sqlHistory, setSqlHistory] = useState<string[]>(() => loadArr<string>(LS.history))
  const [savedQueries, setSavedQueries] = useState<{ id: string; name: string; sql: string; ts: number }[]>(() => loadArr(LS.saved))
  const [watches, setWatchesState] = useState<import('./types').Watch[]>(() => loadArr(LS.watches))
  const [screen, setScreen] = useState<Screen>('overview')
  const [tables, setTables] = useState<TableInfo[]>([])
  const [tablesLoading, setTablesLoading] = useState(false)
  const [tablesError, setTablesError] = useState<string | null>(null)
  const [online, setOnline] = useState<'unknown' | 'on' | 'off'>('unknown')
  const [latency, setLatency] = useState<number | null>(null)
  const [toasts, setToasts] = useState<{ id: string; level: NotifLevel; title: string; body?: string }[]>([])
  const [log, setLog] = useState<LogEntry[]>([])
  const [sidebarOpen, setSidebarOpen] = useState(false)

  const lang = settings.lang
  const dir = lang === 'ar' ? 'rtl' : 'ltr'
  const t = useMemo(() => makeT(lang), [lang])

  const project = useMemo(() => projects.find((p) => p.id === settings.activeProjectId) || projects[0] || null, [projects, settings.activeProjectId])
  const api = useMemo(() => (project ? new SupabaseApi(project) : null), [project])

  useEffect(() => {
    document.documentElement.lang = lang
    document.documentElement.dir = dir
  }, [lang, dir])

  useEffect(() => { localStorage.setItem(LS.settings, JSON.stringify(settings)) }, [settings])
  useEffect(() => { localStorage.setItem(LS.projects, JSON.stringify(projects)) }, [projects])
  useEffect(() => { localStorage.setItem(LS.notifs, JSON.stringify(notifications.slice(0, 300))) }, [notifications])
  useEffect(() => { localStorage.setItem(LS.history, JSON.stringify(sqlHistory.slice(0, 80))) }, [sqlHistory])
  useEffect(() => { localStorage.setItem(LS.saved, JSON.stringify(savedQueries)) }, [savedQueries])
  useEffect(() => { localStorage.setItem(LS.watches, JSON.stringify(watches)) }, [watches])

  const setLang = useCallback((l: Lang) => setSettings((s) => ({ ...s, lang: l })), [])
  const saveSettings = useCallback((patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch })), [])

  const toast = useCallback((level: NotifLevel, title: string, body?: string) => {
    const id = uid()
    setToasts((ts) => [...ts, { id, level, title, body }])
    setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), 4600)
  }, [])

  const notify = useCallback((level: NotifLevel, title: string, body?: string, source = 'app') => {
    const n: AppNotification = { id: uid(), ts: Date.now(), level, title, body, source, read: false }
    setNotifications((list) => [n, ...list].slice(0, 300))
    if (settings.notifyDesktop && typeof Notification !== 'undefined') {
      try {
        if (Notification.permission === 'granted') new Notification(title, { body })
        else if (Notification.permission !== 'denied') Notification.requestPermission().then((p) => { if (p === 'granted') new Notification(title, { body }) })
      } catch { /* ignore */ }
    }
  }, [settings.notifyDesktop])

  const markAllRead = useCallback(() => setNotifications((l) => l.map((n) => ({ ...n, read: true }))), [])
  const clearNotifications = useCallback(() => setNotifications([]), [])

  const addLog = useCallback((text: string, level: NotifLevel = 'info') => {
    setLog((l) => [{ id: uid(), ts: Date.now(), text, level }, ...l].slice(0, 60))
  }, [])

  const refreshSchema = useCallback(async (force = false) => {
    if (!api) return
    setTablesLoading(true); setTablesError(null)
    try {
      const list = await api.tables(force)
      const withPk = list.map((tb) => ({ ...tb, pk: settings.pkOverrides[`${tb.schema}.${tb.name}`] || settings.pkOverrides[tb.name] || tb.pk }))
      setTables(withPk)
      setOnline('on')
    } catch (e) {
      setTablesError((e as Error).message)
      setOnline('off')
    } finally { setTablesLoading(false) }
  }, [api, settings.pkOverrides])

  useEffect(() => { if (api) void refreshSchema(); else { setTables([]); setOnline('unknown') } }, [api, refreshSchema])

  const onlineRef = useRef(online)
  onlineRef.current = online
  useEffect(() => {
    if (!api) return
    let alive = true
    const tick = async () => {
      try {
        const ms = await api.ping()
        if (!alive) return
        setLatency(ms); setOnline('on')
        if (onlineRef.current === 'off') {
          notify('ok', t('toast.connBack'), project?.name, 'connection')
          addLog(t('toast.connBack'), 'ok')
        }
      } catch {
        if (!alive) return
        setOnline('off')
        if (onlineRef.current === 'on') {
          notify('error', t('toast.connLost'), project?.name, 'connection')
          addLog(t('toast.connLost'), 'error')
        }
      }
    }
    void tick()
    const ms = Math.max(15, settings.pollSeconds || 45) * 1000
    const id = setInterval(tick, ms)
    return () => { alive = false; clearInterval(id) }
  }, [api, settings.pollSeconds, notify, addLog, t, project?.name])

  const addProject = useCallback((p: Project) => {
    setProjects((list) => [...list.filter((x) => x.id !== p.id), p])
    setSettings((s) => ({ ...s, activeProjectId: p.id }))
  }, [])
  const updateProject = useCallback((p: Project) => setProjects((list) => list.map((x) => (x.id === p.id ? p : x))), [])
  const removeProject = useCallback((id: string) => {
    setProjects((list) => list.filter((x) => x.id !== id))
    setSettings((s) => ({ ...s, activeProjectId: s.activeProjectId === id ? null : s.activeProjectId }))
  }, [])
  const setActiveProject = useCallback((id: string) => setSettings((s) => ({ ...s, activeProjectId: id })), [])

  const pushHistory = useCallback((sql: string) => {
    const q = sql.trim(); if (!q) return
    setSqlHistory((h) => [q, ...h.filter((x) => x !== q)].slice(0, 80))
  }, [])
  const clearHistory = useCallback(() => setSqlHistory([]), [])
  const saveQuery = useCallback((name: string, sql: string) => setSavedQueries((l) => [{ id: uid(), name, sql, ts: Date.now() }, ...l].slice(0, 100)), [])
  const removeQuery = useCallback((id: string) => setSavedQueries((l) => l.filter((x) => x.id !== id)), [])
  const setWatches = useCallback((w: import('./types').Watch[]) => setWatchesState(w), [])

  const value: Ctx = {
    lang, t, dir, setLang,
    settings, saveSettings,
    projects, project, api, addProject, updateProject, removeProject, setActiveProject,
    screen, setScreen,
    tables, tablesLoading, tablesError, refreshSchema,
    online, latency,
    notifications, notify, markAllRead, clearNotifications,
    toasts, toast,
    log, addLog,
    sqlHistory, pushHistory, clearHistory,
    savedQueries, saveQuery, removeQuery,
    watches, setWatches,
    sidebarOpen, setSidebarOpen,
  }
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>
}


export function useWatcherEngineBridge() {
  const { api, watches, setWatches, notify, t } = useApp()
  const msg = useMemo(() => ({
    title: t('wt.title'),
    changed: (n: string, from: string, to: string) => t('wt.changed', { name: n, from, to }),
    failed: (n: string, m: string) => t('wt.failed', { name: n, msg: m }),
  }), [t])
  useWatcherEngine(api, watches, setWatches, notify, msg)
}
