import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { downloadText, toCsv, type ApiError } from '../lib/api'
import { useApp } from '../lib/store'
import type { Filter, Row, TableInfo } from '../lib/types'
import { DataGrid, type GridCol } from '../components/DataGrid'
import { CopyBtn, Empty, Field, Icon, Modal, Spinner, fmtNum } from '../components/ui'

const OPS: Filter['op'][] = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'like', 'ilike', 'is']

function colKind(tb: TableInfo | undefined, name: string): 'text' | 'num' | 'bool' | 'json' | 'date' {
  const c = tb?.columns.find((x) => x.name === name)
  if (!c) return 'text'
  if (c.type === 'boolean') return 'bool'
  if (['integer', 'number'].includes(c.type)) return 'num'
  if (c.type === 'object' || c.type === 'array') return 'json'
  if (c.format === 'date-time' || c.format === 'date') return 'date'
  return 'text'
}

function rowFilters(tb: TableInfo | undefined, row: Row): Filter[] {
  if (tb?.pk && row[tb.pk] !== undefined && row[tb.pk] !== null) {
    return [{ column: tb.pk, op: 'eq', value: String(row[tb.pk]) }]
  }
  const out: Filter[] = []
  for (const [k, v] of Object.entries(row)) {
    if (k.startsWith('__')) continue
    if (v === null || v === undefined) { out.push({ column: k, op: 'is', value: 'null' }); continue }
    if (typeof v === 'object') continue
    out.push({ column: k, op: 'eq', value: String(v) })
  }
  return out
}

export function Tables() {
  const { t, api, tables, tablesLoading, refreshSchema, toast, notify, addLog, settings } = useApp()
  const [sel, setSel] = useState<{ schema: string; name: string } | null>(null)
  const [searchTbl, setSearchTbl] = useState('')
  const [rows, setRows] = useState<Row[]>([])
  const [total, setTotal] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [filters, setFilters] = useState<Filter[]>([])
  const [order, setOrder] = useState<{ column: string; dir: 'asc' | 'desc' } | null>(null)
  const [limit, setLimit] = useState(50)
  const [offset, setOffset] = useState(0)
  const [q, setQ] = useState('')
  const [qCol, setQCol] = useState('')
  const [editIdx, setEditIdx] = useState<number | null>(null)
  const [inserting, setInserting] = useState(false)
  const [showCols, setShowCols] = useState(false)
  const [hidden, setHidden] = useState<string[]>([])
  const [showStruct, setShowStruct] = useState(false)
  const [saving, setSaving] = useState(false)
  const [showFilters, setShowFilters] = useState(false)

  useEffect(() => {
    if (!sel && tables.length) setSel({ schema: tables[0].schema, name: tables[0].name })
  }, [tables, sel])

  const tb = useMemo(() => tables.find((x) => x.name === sel?.name && x.schema === sel?.schema), [tables, sel])

  const load = useCallback(async () => {
    if (!api || !sel) return
    setLoading(true); setError(null)
    try {
      const f: Filter[] = [...filters]
      if (q.trim() && qCol) f.push({ column: qCol, op: 'ilike', value: `%${q.trim()}%` })
      const res = await api.select(sel.name, { schema: sel.schema, columns: '*', filters: f, order, limit, offset, withCount: true })
      setRows(res.rows)
      setTotal(res.total)
    } catch (e) {
      setError((e as Error).message)
      setRows([])
    } finally { setLoading(false) }
  }, [api, sel, filters, order, limit, offset, q, qCol])

  useEffect(() => { void load() }, [load])
  useEffect(() => { void refreshSchema() }, [refreshSchema])
  useEffect(() => { setOffset(0); setFilters([]); setOrder(null); setQ(''); setHidden([]) }, [sel?.name, sel?.schema])
  useEffect(() => {
    if (!tb) return
    const preferred = ['name', 'title', 'email', 'label', 'slug']
    const byName = tb.columns.find((c) => preferred.includes(c.name))
    const textCol = byName?.name || tb.columns.find((c) => c.type === 'string')?.name || tb.columns[0]?.name || ''
    setQCol(textCol)
  }, [tb?.name])

  const visibleCols: GridCol[] = useMemo(() => {
    if (!tb) return []
    return tb.columns.filter((c) => !hidden.includes(c.name)).map((c) => ({
      key: c.name,
      label: c.name,
      kind: ['integer', 'number'].includes(c.type) ? 'num' : (c.format === 'date-time' || c.format === 'date') ? 'date' : 'text',
    }))
  }, [tb, hidden])

  const filtered = tables.filter((x) => x.name.toLowerCase().includes(searchTbl.toLowerCase()))

  const doSave = async (patch: Row, row: Row) => {
    if (!api || !sel || !tb) return
    setSaving(true)
    try {
      await api.update(sel.name, rowFilters(tb, row), patch, sel.schema)
      toast('ok', t('tb.updated'))
      addLog(`${t('tb.updated')} · ${sel.name}`, 'ok')
      setEditIdx(null)
      await load()
    } catch (e) {
      const err = e as ApiError
      setError(err.message)
      notify('error', t('common.error'), err.message, 'tables')
    } finally { setSaving(false) }
  }

  const doInsert = async (row: Row) => {
    if (!api || !sel) return
    setSaving(true)
    try {
      await api.insert(sel.name, row, sel.schema)
      toast('ok', t('tb.inserted'))
      addLog(`${t('tb.inserted')} · ${sel.name}`, 'ok')
      setInserting(false)
      await load()
    } catch (e) {
      setError((e as Error).message)
      notify('error', t('common.error'), (e as Error).message, 'tables')
    } finally { setSaving(false) }
  }

  const doDelete = async (row: Row) => {
    if (!api || !sel || !tb) return
    if (!window.confirm(t('tb.deleteConfirm'))) return
    try {
      await api.remove(sel.name, rowFilters(tb, row), sel.schema)
      toast('ok', t('tb.deleted'))
      addLog(`${t('tb.deleted')} · ${sel.name}`, 'warn')
      setEditIdx(null)
      await load()
    } catch (e) {
      setError((e as Error).message)
      notify('error', t('common.error'), (e as Error).message, 'tables')
    }
  }

  const page = Math.floor(offset / limit) + 1
  const pages = total ? Math.max(1, Math.ceil(total / limit)) : 1

  return (
    <div className="content tight">
      <div className="split">
        <div className="split-side">
          <div className="side-search">
            <input className="input" placeholder={t('tb.searchTables')} value={searchTbl} onChange={(e) => setSearchTbl(e.target.value)} />
          </div>
          {tablesLoading && <div className="row" style={{ padding: 12, gap: 8 }}><Spinner size={12} /><span className="small muted">{t('common.loading')}</span></div>}
          {filtered.map((x) => (
            <div key={`${x.schema}.${x.name}`} data-table={x.name} className={`tbl-item ${sel?.name === x.name && sel?.schema === x.schema ? 'active' : ''}`}
              onClick={() => setSel({ schema: x.schema, name: x.name })}>
              <Icon name="table" size={13} />
              <span className="ellipsis flex1">{x.name}</span>
              {x.schema !== 'public' && <span className="badge" style={{ height: 16, fontSize: 9 }}>{x.schema}</span>}
            </div>
          ))}
          {!filtered.length && !tablesLoading && <div className="empty small">{t('common.empty')}</div>}
        </div>

        <div className="split-main">
          {!sel && <Empty title={t('tb.selectTable')} icon="table" />}
          {sel && (
            <>
              <div className="pane-head" style={{ flexWrap: 'wrap', gap: 6 }}>
                <span className="mono strong">{sel.name}</span>
                {tb?.pk && <span className="badge acc" title={t('tb.pk')}><Icon name="key" size={10} />{tb.pk}</span>}
                <span className="badge">{loading ? '…' : fmtNum(total)} {t('common.rows')}</span>
                <div className="spacer" />
                <div className="row" style={{ gap: 4 }}>
                  <input className="input" style={{ width: 150, height: 28 }} placeholder={t('tb.searchIn')} value={q} onChange={(e) => { setQ(e.target.value); setOffset(0) }} />
                  <select className="select" style={{ width: 110, height: 28 }} value={qCol} onChange={(e) => setQCol(e.target.value)} title={t('tb.searchCol')}>
                    {tb?.columns.filter((c) => c.type === 'string').map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
                  </select>
                  <button className={`btn sm ${showFilters || filters.length ? 'primary' : ''}`} onClick={() => setShowFilters((v) => !v)}><Icon name="filter" size={12} />{t('tb.filters')}{filters.length ? ` (${filters.length})` : ''}</button>
                  <button className="btn sm" onClick={() => setShowCols(true)}><Icon name="grid" size={12} />{t('tb.columns')}</button>
                  <button className="btn sm" onClick={() => setShowStruct((v) => !v)}><Icon name="info" size={12} /></button>
                  <button className="btn sm" onClick={() => {
                    const csv = toCsv(visibleCols.map((c) => c.key), rows.map((r) => visibleCols.map((c) => r[c.key])))
                    downloadText(`${sel.name}.csv`, csv)
                  }}><Icon name="download" size={12} />CSV</button>
                  <button className="btn sm" onClick={() => void load()} disabled={loading}>{loading ? <Spinner size={11} /> : <Icon name="refresh" size={12} />}</button>
                  <button className="btn sm primary" data-testid="new-row" disabled={!api?.hasService} onClick={() => setInserting(true)}><Icon name="plus" size={12} />{t('tb.newRow')}</button>
                </div>
              </div>

              {showFilters && (
                <div style={{ padding: '8px 12px', borderBottom: '1px solid var(--line)', background: '#0a1210' }}>
                  {filters.map((f, i) => (
                    <div key={i} className="row mb-2" style={{ gap: 6 }}>
                      <select className="select" style={{ width: 160, height: 28 }} value={f.column} onChange={(e) => {
                        const nf = [...filters]; nf[i] = { ...f, column: e.target.value }; setFilters(nf); setOffset(0)
                      }}>
                        {tb?.columns.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
                      </select>
                      <select className="select" style={{ width: 90, height: 28 }} value={f.op} onChange={(e) => {
                        const nf = [...filters]; nf[i] = { ...f, op: e.target.value as Filter['op'] }; setFilters(nf); setOffset(0)
                      }}>
                        {OPS.map((o) => <option key={o} value={o}>{o}</option>)}
                      </select>
                      <input className="input mono" style={{ height: 28, flex: 1 }} value={f.value} placeholder={f.op === 'is' ? 'null' : '…'} onChange={(e) => {
                        const nf = [...filters]; nf[i] = { ...f, value: e.target.value }; setFilters(nf); setOffset(0)
                      }} />
                      <button className="btn sm ghost" onClick={() => setFilters(filters.filter((_, j) => j !== i))}><Icon name="x" size={12} /></button>
                    </div>
                  ))}
                  <div className="row" style={{ gap: 6 }}>
                    <button className="btn sm" onClick={() => setFilters([...filters, { column: tb?.columns[0]?.name || '', op: 'eq', value: '' }])}>
                      <Icon name="plus" size={12} />{t('tb.addFilter')}
                    </button>
                    {filters.length > 0 && <button className="btn sm ghost" onClick={() => setFilters([])}>{t('tb.clearFilters')}</button>}
                  </div>
                </div>
              )}

              {showStruct && tb && (
                <div style={{ padding: '8px 12px', borderBottom: '1px solid var(--line)', background: '#091110', maxHeight: 140, overflow: 'auto' }}>
                  <div className="row wrap" style={{ gap: 6 }}>
                    {tb.columns.map((c) => (
                      <span key={c.name} className="badge mono" title={c.format || c.type}>{c.name}<span style={{ color: 'var(--txt-3)' }}>:{c.type}{c.format ? `(${c.format})` : ''}</span></span>
                    ))}
                  </div>
                </div>
              )}

              {error && <div className="err-box" style={{ margin: 10 }}>{error}</div>}
              {tb && !tb.pk && <div className="warn-box" style={{ margin: 10 }}>{t('tb.noPk')}</div>}

              <DataGrid
                cols={visibleCols}
                rows={rows}
                selectedKey={editIdx === null ? null : String(editIdx)}
                onRowClick={(_, i) => setEditIdx(i)}
                empty={<Empty title={loading ? t('common.loading') : t('tb.noRows')} />}
              />

              <div className="row" style={{ padding: '8px 12px', borderTop: '1px solid var(--line)', background: '#0a1210', gap: 8 }}>
                <span className="small muted">{t('tb.page', { p: page })} {total !== null ? t('tb.of', { n: pages }) : ''}</span>
                <select className="select" style={{ width: 80, height: 26 }} value={limit} onChange={(e) => { setLimit(Number(e.target.value)); setOffset(0) }}>
                  {[25, 50, 100, 200].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
                <div className="spacer" />
                <button className="btn sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - limit))}>{t('auth.prev')}</button>
                <button className="btn sm" disabled={total !== null ? offset + limit >= total : rows.length < limit} onClick={() => setOffset(offset + limit)}>{t('auth.next')}</button>
              </div>
            </>
          )}
        </div>
      </div>

      {showCols && tb && (
        <Modal title={t('tb.columns')} onClose={() => setShowCols(false)} footer={<button className="btn primary" onClick={() => setShowCols(false)}>{t('common.close')}</button>}>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            {tb.columns.map((c) => (
              <button key={c.name} className={`chip-btn ${hidden.includes(c.name) ? '' : 'active'}`}
                style={hidden.includes(c.name) ? { opacity: 0.45 } : { borderColor: 'var(--acc-line)', color: 'var(--acc)' }}
                onClick={() => setHidden((h) => (h.includes(c.name) ? h.filter((x) => x !== c.name) : [...h, c.name]))}>{c.name}</button>
            ))}
          </div>
          <div className="row"><button className="btn sm ghost" onClick={() => setHidden([])}>{t('tb.selectAll')}</button></div>
        </Modal>
      )}

      {editIdx !== null && rows[editIdx] && tb && (
        <RowEditor tb={tb} row={rows[editIdx]} saving={saving} t={t}
          onClose={() => setEditIdx(null)}
          onSave={(patch) => doSave(patch, rows[editIdx])}
          onDelete={() => doDelete(rows[editIdx])}
          canWrite={!!api?.hasService}
        />
      )}

      {inserting && tb && (
        <RowEditor tb={tb} row={null} saving={saving} t={t} insertMode
          onClose={() => setInserting(false)}
          onSave={(patch) => doInsert(patch)}
          canWrite={!!api?.hasService}
        />
      )}
    </div>
  )
}

function RowEditor({ tb, row, onSave, onDelete, onClose, saving, t, canWrite, insertMode }: {
  tb: TableInfo
  row: Row | null
  onSave: (patch: Row) => void
  onDelete?: () => void
  onClose: () => void
  saving: boolean
  t: (k: string, v?: Record<string, string | number>) => string
  canWrite: boolean
  insertMode?: boolean
}) {
  const [mode, setMode] = useState<'form' | 'json'>('form')
  const [vals, setVals] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {}
    for (const c of tb.columns) {
      const v = row ? row[c.name] : undefined
      out[c.name] = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v, null, 2) : String(v)
    }
    return out
  })
  const [json, setJson] = useState(() => JSON.stringify(row ? Object.fromEntries(Object.entries(row).filter(([k]) => !k.startsWith('__'))) : {}, null, 2))
  const [jsonErr, setJsonErr] = useState<string | null>(null)

  const submit = () => {
    if (mode === 'json') {
      try {
        const obj = JSON.parse(json)
        setJsonErr(null)
        onSave(obj)
      } catch (e) { setJsonErr((e as Error).message) }
      return
    }
    const out: Row = {}
    for (const c of tb.columns) {
      const raw = vals[c.name] ?? ''
      const kind = colKind(tb, c.name)
      if (insertMode) {
        if (raw === '') continue
      } else {
        const orig = row ? row[c.name] : undefined
        const origStr = orig === null || orig === undefined ? '' : typeof orig === 'object' ? JSON.stringify(orig) : String(orig)
        if (raw === origStr) continue
      }
      if (raw === '') { out[c.name] = null; continue }
      if (kind === 'num') out[c.name] = Number(raw)
      else if (kind === 'bool') out[c.name] = raw === 'true'
      else if (kind === 'json') { try { out[c.name] = JSON.parse(raw) } catch { out[c.name] = raw } }
      else out[c.name] = raw
    }
    onSave(out)
  }

  return (
    <Modal wide title={insertMode ? t('tb.newRow') : t('tb.editRow')} onClose={onClose}
      footer={
        <>
          {onDelete && <button className="btn danger" onClick={onDelete}><Icon name="trash" size={13} />{t('tb.deleteRow')}</button>}
          <div className="spacer" />
          <button className="btn" onClick={onClose}>{t('common.cancel')}</button>
          <button className="btn primary" data-testid="row-save" onClick={submit} disabled={saving || !canWrite}>{saving ? <Spinner size={13} /> : <Icon name="save" size={13} />}{t('common.save')}</button>
        </>
      }>
      <div className="row">
        <div className="pill-tabs">
          <button className={`pill ${mode === 'form' ? 'active' : ''}`} onClick={() => setMode('form')}>{t('tb.formEdit')}</button>
          <button className={`pill ${mode === 'json' ? 'active' : ''}`} onClick={() => setMode('json')}>{t('tb.jsonEdit')}</button>
        </div>
        <div className="spacer" />
        <span className="badge mono">{tb.name}</span>
      </div>
      {mode === 'form' ? (
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
          {tb.columns.map((c) => {
            const kind = colKind(tb, c.name)
            const isPk = tb.pk === c.name
            return (
              <Field key={c.name} label={`${c.name}${isPk ? ' · pk' : ''}`} hint={`${c.type}${c.format ? ` (${c.format})` : ''}`}>
                {kind === 'bool' ? (
                  <select className="select" value={vals[c.name]} onChange={(e) => setVals({ ...vals, [c.name]: e.target.value })}>
                    <option value="">null</option>
                    <option value="true">true</option>
                    <option value="false">false</option>
                  </select>
                ) : kind === 'json' ? (
                  <textarea className="textarea mono" rows={3} value={vals[c.name]} onChange={(e) => setVals({ ...vals, [c.name]: e.target.value })} />
                ) : (
                  <input className="input mono" data-field={c.name} type={kind === 'num' ? 'number' : 'text'} value={vals[c.name]} dir="ltr"
                    onChange={(e) => setVals({ ...vals, [c.name]: e.target.value })} placeholder={insertMode ? t('tb.nullHint') : ''} />
                )}
              </Field>
            )
          })}
        </div>
      ) : (
        <>
          <textarea className="textarea mono" rows={14} value={json} onChange={(e) => setJson(e.target.value)} dir="ltr" />
          {jsonErr && <div className="err-box">{jsonErr}</div>}
          <div className="hint">{insertMode ? t('tb.nullHint') : t('common.details')}</div>
        </>
      )}
      {!canWrite && <div className="warn-box">{t('tb.readonly')}</div>}
    </Modal>
  )
}
