import React, { useState } from 'react'
import { useApp } from '../lib/store'
import { checkWatch } from '../lib/watchers'
import type { Watch } from '../lib/types'
import { Empty, Field, Icon, Modal, Spinner, Switch, fmtDate } from '../components/ui'

export function Watchers() {
  const { t, api, watches, setWatches, notify, toast, addLog } = useApp()
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [sql, setSql] = useState('select count(*)::int as total from public.customers;')
  const [interval, setInterval] = useState(300)
  const [checking, setChecking] = useState<string | null>(null)

  const create = () => {
    if (!name.trim() || !sql.trim()) return
    const w: Watch = { id: Math.random().toString(36).slice(2), name: name.trim(), sql: sql.trim(), intervalSec: Math.max(15, interval), enabled: true, lastValue: null, lastRun: null }
    setWatches([w, ...watches])
    setCreating(false); setName(''); setInterval(300)
    toast('ok', t('wt.created'))
  }

  const now = async (w: Watch) => {
    if (!api) return
    setChecking(w.id)
    const out = await checkWatch(api, w)
    setWatches(watches.map((x) => (x.id === w.id ? out.watch : x)))
    if (out.error) notify('warn', t('wt.title'), out.error, 'watcher')
    else addLog(`${w.name} = ${out.watch.lastValue}`, 'info')
    setChecking(null)
  }

  return (
    <div className="content" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="row">
        <div className="row" style={{ gap: 6 }}><Icon name="eye" size={16} /><span className="strong">{t('wt.title')}</span><span className="badge">{watches.length}</span></div>
        <div className="spacer" />
        <button className="btn sm primary" data-testid="wt-new" onClick={() => setCreating(true)}><Icon name="plus" size={12} />{t('wt.new')}</button>
      </div>

      <div className="card pad-0">
        {watches.length === 0 && <Empty title={t('wt.empty')} icon="eye" />}
        {watches.map((w) => (
          <div key={w.id} className="list-row" style={{ alignItems: 'flex-start', gap: 12 }}>
            <Switch on={w.enabled} onChange={(v) => setWatches(watches.map((x) => (x.id === w.id ? { ...x, enabled: v } : x)))} />
            <div className="flex1" style={{ minWidth: 0 }}>
              <div className="row" style={{ gap: 8 }}>
                <span className="strong">{w.name}</span>
                <span className="badge">{(w.intervalSec / 60).toFixed(w.intervalSec % 60 ? 1 : 0)} {t('common.minutes')}</span>
                {w.lastValue !== null && w.lastValue !== undefined && <span className="badge acc mono">{w.lastValue}</span>}
                {w.lastError && <span className="badge danger">{w.lastError.slice(0, 40)}</span>}
              </div>
              <div className="mono small muted ellipsis" dir="ltr" style={{ marginTop: 3 }}>{w.sql.replace(/\s+/g, ' ').slice(0, 140)}</div>
              <div className="small muted" style={{ marginTop: 2 }}>{t('wt.lastRun')}: {w.lastRun ? fmtDate(new Date(w.lastRun).toISOString()) : '—'}</div>
            </div>
            <button className="btn sm" onClick={() => void now(w)} disabled={checking === w.id}>{checking === w.id ? <Spinner size={11} /> : <Icon name="refresh" size={11} />}{t('wt.checkNow')}</button>
            <button className="btn sm ghost" onClick={() => setWatches(watches.filter((x) => x.id !== w.id))}><Icon name="trash" size={12} /></button>
          </div>
        ))}
      </div>

      {creating && (
        <Modal title={t('wt.new')} onClose={() => setCreating(false)}
          footer={<>
            <button className="btn" onClick={() => setCreating(false)}>{t('common.cancel')}</button>
            <button className="btn primary" data-testid="wt-save" onClick={create} disabled={!name.trim() || !sql.trim()}>{t('common.add')}</button>
          </>}>
          <Field label={t('wt.name')}><input className="input" data-testid="wt-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('wt.name')} /></Field>
          <Field label={t('wt.query')}><textarea className="textarea mono" rows={4} dir="ltr" value={sql} onChange={(e) => setSql(e.target.value)} /></Field>
          <Field label={t('wt.interval')}><input className="input" type="number" min={15} value={interval} onChange={(e) => setInterval(Number(e.target.value))} /></Field>
        </Modal>
      )}
    </div>
  )
}
