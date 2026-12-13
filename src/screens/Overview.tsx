import React, { useEffect, useState } from 'react'
import { useApp } from '../lib/store'
import { Icon, Spinner, fmtNum, Empty } from '../components/ui'

export function Overview() {
  const { t, api, project, tables, tablesLoading, refreshSchema, online, latency, setScreen, log, settings } = useApp()
  const [counts, setCounts] = useState<{ users: number | null; buckets: number | null; functions: number | null }>({ users: null, buckets: null, functions: null })
  const [rowCounts, setRowCounts] = useState<Record<string, number | null>>({})
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!api) return
    let alive = true
    setBusy(true)
    ;(async () => {
      const next: typeof counts = { users: null, buckets: null, functions: null }
      if (api.hasService) { try { const u = await api.authUsers(1, 1); next.users = u.length } catch { next.users = null } }
      try { const b = await api.buckets(); next.buckets = b.length } catch { next.buckets = null }
      try {
        const manual = settings.manualFunctions[project?.id || ''] || []
        const mgmt = api.project.managementToken ? await api.managementFunctions() : []
        next.functions = mgmt.length + manual.length
      } catch { next.functions = null }
      if (alive) { setCounts(next); setBusy(false) }
      // row counts for the first tables
      for (const tb of tables.slice(0, 10)) {
        try {
          const n = await api.rowCount(tb.name, tb.schema)
          if (!alive) return
          setRowCounts((r) => ({ ...r, [`${tb.schema}.${tb.name}`]: n }))
        } catch { /* skip */ }
      }
    })()
    return () => { alive = false }
  }, [api, tables, project?.id, settings.manualFunctions])

  const stats = [
    { label: t('ov.tables'), value: fmtNum(tables.length), foot: 'public', icon: 'table' },
    { label: t('ov.users'), value: counts.users === null ? '—' : fmtNum(counts.users), foot: counts.users === null ? t('auth.needService') : '', icon: 'users' },
    { label: t('ov.buckets'), value: counts.buckets === null ? '—' : fmtNum(counts.buckets), foot: '', icon: 'folder' },
    { label: t('ov.functions'), value: counts.functions === null ? '—' : fmtNum(counts.functions), foot: '', icon: 'fn' },
    { label: t('ov.latency'), value: latency === null ? '—' : `${latency} ms`, foot: online === 'on' ? t('ov.online') : online === 'off' ? t('ov.offline') : '', icon: 'bolt' },
  ]

  return (
    <div className="content">
      {!api?.hasService && <div className="warn-box mb-3">{t('ov.serviceWarn')}</div>}
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))' }}>
        {stats.map((s) => (
          <div key={s.label} className="stat">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <div className="stat-label">{s.label}</div>
              <span style={{ color: 'var(--txt-3)' }}><Icon name={s.icon} size={15} /></span>
            </div>
            <div className="stat-value" dir="ltr" style={{ textAlign: 'start' }}>{s.value}</div>
            {s.foot && <div className="stat-foot">{s.foot}</div>}
          </div>
        ))}
      </div>

      <div className="grid grid-2 mt-3">
        <div className="card pad-0">
          <div className="card-head" style={{ padding: '13px 15px', marginBottom: 0, borderBottom: '1px solid var(--line)' }}>
            <div className="card-title flex1">{t('ov.schema')}</div>
            <button className="btn sm" onClick={() => refreshSchema(true)} disabled={tablesLoading}>
              {tablesLoading ? <Spinner size={12} /> : <Icon name="refresh" size={13} />}{t('ov.refreshSchema')}
            </button>
          </div>
          <div style={{ maxHeight: 330, overflow: 'auto' }}>
            {tables.length === 0 && <Empty title={tablesLoading ? t('common.loading') : t('common.empty')} />}
            {tables.map((tb) => (
              <div key={`${tb.schema}.${tb.name}`} className="list-row" style={{ cursor: 'pointer' }} onClick={() => setScreen('tables')}>
                <Icon name="table" size={14} />
                <span className="mono flex1 ellipsis">{tb.name}</span>
                {tb.schema !== 'public' && <span className="badge">{tb.schema}</span>}
                <span className="small muted">{tb.columns.length} {t('ov.cols')}</span>
                <span className="badge">{rowCounts[`${tb.schema}.${tb.name}`] === undefined ? '…' : rowCounts[`${tb.schema}.${tb.name}`] === null ? '—' : fmtNum(rowCounts[`${tb.schema}.${tb.name}`])}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="grid" style={{ alignContent: 'start' }}>
          <div className="card">
            <div className="card-head"><div className="card-title">{t('ov.quick')}</div></div>
            <div className="grid" style={{ gap: 8 }}>
              <button className="btn" onClick={() => setScreen('sql')}><Icon name="code" size={14} />{t('nav.sql')}</button>
              <button className="btn" onClick={() => setScreen('ai')}><Icon name="sparkles" size={14} />{t('nav.ai')}</button>
              <button className="btn" onClick={() => setScreen('auth')}><Icon name="users" size={14} />{t('nav.auth')}</button>
              <button className="btn" onClick={() => setScreen('guide')}><Icon name="book" size={14} />{t('nav.guide')}</button>
            </div>
          </div>
          <div className="card pad-0">
            <div className="card-head" style={{ padding: '13px 15px', marginBottom: 0, borderBottom: '1px solid var(--line)' }}>
              <div className="card-title flex1">{t('ov.recent')}</div>
              {busy && <Spinner size={12} />}
            </div>
            <div style={{ maxHeight: 220, overflow: 'auto' }}>
              {log.length === 0 && <div className="empty small">{t('ov.noActivity')}</div>}
              {log.slice(0, 12).map((l) => (
                <div key={l.id} className="list-row">
                  <span className={`dot ${l.level === 'error' ? 'err' : l.level === 'ok' ? 'on' : ''}`} />
                  <span className="flex1 ellipsis">{l.text}</span>
                  <span className="small muted">{new Date(l.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
