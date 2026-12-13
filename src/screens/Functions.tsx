import React, { useCallback, useEffect, useState } from 'react'
import { useApp } from '../lib/store'
import type { FunctionItem } from '../lib/types'
import { Empty, Field, Icon, Modal, Spinner } from '../components/ui'

export function Functions() {
  const { t, api, project, settings, saveSettings, toast, notify, addLog, setScreen } = useApp()
  const [tab, setTab] = useState<'edge' | 'rpc'>('edge')
  const [items, setItems] = useState<FunctionItem[]>([])
  const [rpcs, setRpcs] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sel, setSel] = useState<string | null>(null)
  const [payload, setPayload] = useState('{\n  "hello": "nitro"\n}')
  const [resp, setResp] = useState<{ status: number; ms: number; body: unknown } | null>(null)
  const [invoking, setInvoking] = useState(false)
  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState('')

  const manual = (project && settings.manualFunctions[project.id]) || []

  const load = useCallback(async () => {
    if (!api) return
    setLoading(true); setError(null)
    const out: FunctionItem[] = []
    if (api.project.managementToken) {
      try { out.push(...await api.managementFunctions()) } catch (e) { setError((e as Error).message) }
    }
    for (const m of manual) if (!out.some((x) => x.name === m)) out.push({ name: m, source: 'manual' })
    setItems(out)
    try {
      const { rpcs } = await api.openapi()
      setRpcs(rpcs)
    } catch { /* ignore */ }
    setLoading(false)
  }, [api, manual.join(',')])

  useEffect(() => { void load() }, [load])

  const addManual = () => {
    if (!project || !newName.trim()) return
    const list = Array.from(new Set([...(settings.manualFunctions[project.id] || []), newName.trim()]))
    saveSettings({ manualFunctions: { ...settings.manualFunctions, [project.id]: list } })
    setNewName(''); setAdding(false)
    toast('ok', t('common.add'))
  }

  const removeManual = (name: string) => {
    if (!project) return
    const list = (settings.manualFunctions[project.id] || []).filter((x) => x !== name)
    saveSettings({ manualFunctions: { ...settings.manualFunctions, [project.id]: list } })
  }

  const invoke = async () => {
    if (!api || !sel) return
    let body: unknown = payload
    try { body = JSON.parse(payload) } catch { setError(t('fn.invalidJson')); return }
    setInvoking(true); setError(null)
    try {
      const r = await api.invokeFunction(sel, body)
      setResp(r)
      addLog(`fn ${sel} · ${r.status}`, r.status < 400 ? 'ok' : 'error')
      if (r.status >= 400) notify('warn', `${t('fn.title')}: ${sel}`, `HTTP ${r.status}`, 'functions')
    } catch (e) {
      setError((e as Error).message)
      notify('error', t('common.error'), (e as Error).message, 'functions')
    } finally { setInvoking(false) }
  }

  const callRpc = async (name: string) => {
    if (!api) return
    setInvoking(true); setError(null)
    try {
      const r = await api.runSql(`select * from public.${name}();`)
      setResp({ status: 200, ms: r.ms, body: r.objects })
    } catch (e) {
      setError((e as Error).message)
    } finally { setInvoking(false) }
  }

  return (
    <div className="content" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="row">
        <div className="pill-tabs">
          <button className={`pill ${tab === 'edge' ? 'active' : ''}`} onClick={() => setTab('edge')}>{t('fn.edge')} · {items.length}</button>
          <button className={`pill ${tab === 'rpc' ? 'active' : ''}`} onClick={() => setTab('rpc')}>{t('fn.rpc')} · {rpcs.length}</button>
        </div>
        <div className="spacer" />
        <button className="btn sm" onClick={() => void load()} disabled={loading}>{loading ? <Spinner size={12} /> : <Icon name="refresh" size={12} />}</button>
        {tab === 'edge' && <button className="btn sm primary" data-testid="fn-add" onClick={() => setAdding(true)}><Icon name="plus" size={12} />{t('fn.manualAdd')}</button>}
      </div>

      {error && <div className="err-box">{error}</div>}

      <div className="grid grid-fn">
        <div className="card pad-0">
          <div className="pane-head"><span className="card-title flex1">{tab === 'edge' ? t('fn.edge') : t('fn.rpc')}</span></div>
          <div style={{ maxHeight: 420, overflow: 'auto' }}>
            {tab === 'edge' && items.map((f) => (
              <div key={f.name} data-fn={f.name} className={`tbl-item ${sel === f.name ? 'active' : ''}`} onClick={() => { setSel(f.name); setResp(null) }}>
                <Icon name="fn" size={13} />
                <span className="ellipsis flex1">{f.name}</span>
                <span className="badge" style={{ height: 15, fontSize: 9 }}>{f.source}</span>
                {f.source === 'manual' && <button className="btn icon sm ghost" onClick={(e) => { e.stopPropagation(); removeManual(f.name) }}><Icon name="x" size={11} /></button>}
              </div>
            ))}
            {tab === 'edge' && !items.length && <Empty title={loading ? t('common.loading') : t('fn.noFunctions')} body={t('fn.needMgmt')} icon="fn" />}
            {tab === 'rpc' && rpcs.map((name) => (
              <div key={name} className={`tbl-item ${sel === name ? 'active' : ''}`} onClick={() => { setSel(name); setResp(null) }}>
                <Icon name="database" size={13} />
                <span className="ellipsis flex1 mono">{name}</span>
                <button className="btn sm ghost" onClick={(e) => { e.stopPropagation(); void callRpc(name) }}><Icon name="play" size={11} /></button>
              </div>
            ))}
            {tab === 'rpc' && !rpcs.length && <Empty title={t('common.empty')} icon="database" />}
          </div>
          <div className="hint" style={{ padding: '8px 12px', borderTop: '1px solid var(--line)' }}>{t('fn.hint')}</div>
        </div>

        <div className="card pad-0" style={{ display: 'flex', flexDirection: 'column' }}>
          <div className="pane-head">
            <span className="card-title flex1">{sel || '—'}</span>
            {tab === 'edge' && (
              <button className="btn sm primary" data-testid="fn-invoke" onClick={() => void invoke()} disabled={!sel || invoking}>
                {invoking ? <Spinner size={12} /> : <Icon name="bolt" size={12} />}{t('fn.invoke')}
              </button>
            )}
            {tab === 'rpc' && sel && (
              <button className="btn sm primary" onClick={() => { localStorage.setItem('nb.draft.sql', `select * from public.${sel}();`); setScreen('sql') }}>
                <Icon name="code" size={12} />{t('ai.editInEditor')}
              </button>
            )}
          </div>
          <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {tab === 'edge' && (
              <Field label={t('fn.payload')}>
                <textarea className="textarea mono" data-testid="fn-payload" rows={5} dir="ltr" value={payload} onChange={(e) => setPayload(e.target.value)} />
              </Field>
            )}
            {resp && (
              <>
                <div className="row" style={{ gap: 6 }}>
                  <span className="badge acc">{t('fn.status')}: {resp.status}</span>
                  <span className="badge info" dir="ltr">{resp.ms} ms</span>
                </div>
                <pre className="sql-preview" style={{ maxHeight: 300, overflow: 'auto' }} dir="ltr">{typeof resp.body === 'string' ? resp.body : JSON.stringify(resp.body, null, 2)}</pre>
              </>
            )}
            {!resp && <div className="hint">{tab === 'edge' ? t('fn.hint') : t('fn.rpc')}</div>}
          </div>
        </div>
      </div>

      {adding && (
        <Modal title={t('fn.manualAdd')} onClose={() => setAdding(false)}
          footer={<>
            <button className="btn" onClick={() => setAdding(false)}>{t('common.cancel')}</button>
            <button className="btn primary" data-testid="fn-name-save" onClick={addManual} disabled={!newName.trim()}>{t('common.add')}</button>
          </>}>
          <Field label={t('fn.fnName')}><input className="input mono" data-testid="fn-name" dir="ltr" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="hello-world" /></Field>
          <div className="hint">{t('fn.hint')}</div>
        </Modal>
      )}
    </div>
  )
}
