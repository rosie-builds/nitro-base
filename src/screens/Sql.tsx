import React, { useEffect, useRef, useState } from 'react'
import { downloadText, toCsv } from '../lib/api'
import { useApp } from '../lib/store'
import { HELPER_SQL } from '../lib/sqlHelper'
import type { SqlResult } from '../lib/types'
import { DataGrid, type GridCol } from '../components/DataGrid'
import { CopyBtn, Empty, Icon, Spinner } from '../components/ui'

export function Sql() {
  const { t, api, pushHistory, sqlHistory, clearHistory, savedQueries, saveQuery, removeQuery, toast, notify, addLog } = useApp()
  const [sql, setSql] = useState("select table_name, column_name, data_type\nfrom information_schema.columns\nwhere table_schema = 'public'\norder by table_name, ordinal_position\nlimit 50;")
  const [result, setResult] = useState<SqlResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const [tab, setTab] = useState<'result' | 'history' | 'saved'>('result')
  const [setupNeeded, setSetupNeeded] = useState(false)
  const [mode, setMode] = useState<'auto' | 'rpc' | 'pgmeta'>('auto')
  const [saveName, setSaveName] = useState('')
  const areaRef = useRef<HTMLTextAreaElement>(null)

  const lines = sql.split('\n').length

  const run = async () => {
    if (!api) return
    setRunning(true); setError(null); setSetupNeeded(false)
    try {
      const res = await api.runSql(sql, mode === 'auto' ? undefined : mode)
      setResult(res)
      setTab('result')
      pushHistory(sql)
      addLog(`SQL · ${res.objects.length} ${t('common.rows')} · ${res.ms}ms`, 'ok')
    } catch (e) {
      const msg = (e as Error).message
      setError(msg)
      setResult(null)
      if (/exec_sql|SQL execution is not set up/i.test(msg)) setSetupNeeded(true)
      notify('error', t('common.error'), msg, 'sql')
    } finally { setRunning(false) }
  }

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); void run() }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })

  const cols: GridCol[] = (result?.columns || []).map((c) => ({ key: c, label: c }))
  const gridRows = (result?.objects || []) as Record<string, unknown>[]

  return (
    <div className="content" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="editor-shell">
        <div className="editor-bar">
          <span className="badge acc"><Icon name="code" size={11} />SQL</span>
          <div className="spacer" />
          <select className="select" style={{ width: 150, height: 27 }} value={mode} onChange={(e) => setMode(e.target.value as typeof mode)} title={t('sql.mode')}>
            <option value="auto">{t('sql.modeAuto')}</option>
            <option value="rpc">{t('sql.modeRpc')}</option>
            <option value="pgmeta">{t('sql.modePg')}</option>
          </select>
          <CopyBtn text={sql} />
          <button className="btn sm primary" data-testid="sql-run" onClick={() => void run()} disabled={running}>
            {running ? <Spinner size={12} /> : <Icon name="play" size={12} />}{t('sql.run')} <span className="kbd">⌘↵</span>
          </button>
        </div>
        <div className="editor-body">
          <div className="gutter">{Array.from({ length: Math.max(lines, 8) }, (_, i) => <div key={i}>{i + 1}</div>)}</div>
          <textarea
            ref={areaRef}
            className="sql-input"
            data-testid="sql-input"
            spellCheck={false}
            dir="ltr"
            value={sql}
            onChange={(e) => setSql(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Tab') {
                e.preventDefault()
                const el = e.currentTarget
                const s = el.selectionStart, en = el.selectionEnd
                const next = `${sql.slice(0, s)}  ${sql.slice(en)}`
                setSql(next)
                requestAnimationFrame(() => { el.selectionStart = el.selectionEnd = s + 2 })
              }
            }}
          />
        </div>
      </div>

      {setupNeeded && (
        <div className="card">
          <div className="card-head">
            <div className="card-title flex1">{t('sql.setupNeeded')}</div>
            <CopyBtn text={HELPER_SQL} label={t('sql.copyHelper')} />
          </div>
          <div className="hint mb-2">{t('sql.setupBody')}</div>
          <pre className="sql-preview" style={{ maxHeight: 190, overflow: 'auto' }} dir="ltr">{HELPER_SQL}</pre>
        </div>
      )}

      <div className="card pad-0 flex1" style={{ display: 'flex', flexDirection: 'column', minHeight: 220 }}>
        <div className="pane-head">
          <div className="tabs">
            <button className={`tab ${tab === 'result' ? 'active' : ''}`} onClick={() => setTab('result')}>{t('sql.results')}{result ? ` · ${result.objects.length}` : ''}</button>
            <button className={`tab ${tab === 'history' ? 'active' : ''}`} onClick={() => setTab('history')}>{t('sql.history')} · {sqlHistory.length}</button>
            <button className={`tab ${tab === 'saved' ? 'active' : ''}`} onClick={() => setTab('saved')}>{t('sql.saved')} · {savedQueries.length}</button>
          </div>
          <div className="spacer" />
          {result && <>
            <span className="badge">{result.objects.length} {t('common.rows')}</span>
            <span className="badge info" dir="ltr">{t('sql.ms', { n: result.ms })}</span>
            <button className="btn sm" onClick={() => downloadText('result.csv', toCsv(result.columns, result.rows))}><Icon name="download" size={12} />CSV</button>
          </>}
          <button className="btn sm" disabled={!sql.trim()} onClick={() => { const n = saveName.trim() || `query-${savedQueries.length + 1}`; saveQuery(n, sql); setSaveName(''); toast('ok', t('common.save')) }}>
            <Icon name="save" size={12} />{t('sql.saveQuery')}
          </button>
        </div>

        {tab === 'result' && (
          <>
            {error && <div className="err-box" style={{ margin: 12 }}>{error}</div>}
            {!result && !error && <Empty title={t('sql.noResults')} icon="code" />}
            {result && result.objects.length === 0 && !error && <div className="ok-box" style={{ margin: 12 }}>{t('sql.affected')}</div>}
            {result && result.objects.length > 0 && <DataGrid cols={cols} rows={gridRows} />}
          </>
        )}

        {tab === 'history' && (
          <div style={{ overflow: 'auto' }}>
            {sqlHistory.length === 0 && <Empty title={t('common.empty')} />}
            <div className="row" style={{ padding: '6px 12px' }}>{sqlHistory.length > 0 && <button className="btn sm ghost" onClick={clearHistory}>{t('common.delete')}</button>}</div>
            {sqlHistory.map((h, i) => (
              <div key={i} className="list-row" style={{ cursor: 'pointer' }} onClick={() => { setSql(h); setTab('result') }}>
                <Icon name="clock" size={12} />
                <span className="mono small ellipsis flex1" dir="ltr">{h.replace(/\s+/g, ' ').slice(0, 120)}</span>
              </div>
            ))}
          </div>
        )}

        {tab === 'saved' && (
          <div style={{ overflow: 'auto' }}>
            <div className="row" style={{ padding: 10, gap: 6 }}>
              <input className="input" placeholder={t('sql.saveQuery')} value={saveName} onChange={(e) => setSaveName(e.target.value)} style={{ maxWidth: 260 }} />
              <button className="btn sm" onClick={() => { const n = saveName.trim() || `query-${savedQueries.length + 1}`; saveQuery(n, sql); setSaveName('') }}><Icon name="save" size={12} />{t('common.add')}</button>
            </div>
            {savedQueries.length === 0 && <Empty title={t('common.empty')} />}
            {savedQueries.map((s) => (
              <div key={s.id} className="list-row">
                <Icon name="star" size={12} />
                <span className="strong flex1 ellipsis" style={{ cursor: 'pointer' }} onClick={() => { setSql(s.sql); setTab('result') }}>{s.name}</span>
                <button className="btn sm ghost" onClick={() => { setSql(s.sql); setTab('result') }}><Icon name="play" size={12} /></button>
                <button className="btn sm ghost" onClick={() => removeQuery(s.id)}><Icon name="trash" size={12} /></button>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="hint">{t('sql.dangerHint')}</div>
    </div>
  )
}
