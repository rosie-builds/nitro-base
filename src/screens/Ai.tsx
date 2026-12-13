import React, { useRef, useState } from 'react'
import { planSql, type SqlPlan } from '../lib/ai'
import { useApp } from '../lib/store'
import { Icon, Spinner } from '../components/ui'

interface Msg { id: string; role: 'user' | 'ai'; text: string; plan?: SqlPlan; ran?: { rows: number; ms: number } }

export function Ai() {
  const { t, api, tables, settings, lang, notify, toast, addLog, setScreen } = useApp()
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)

  const send = async (text: string) => {
    const q = text.trim()
    if (!q || busy) return
    setMsgs((m) => [...m, { id: Math.random().toString(36).slice(2), role: 'user', text: q }])
    setInput('')
    setBusy(true)
    try {
      const plan = await planSql(q, tables, settings.ai, lang)
      setMsgs((m) => [...m, { id: Math.random().toString(36).slice(2), role: 'ai', text: plan.explanation || plan.sql, plan }])
      addLog(`AI · ${plan.source}`, 'info')
    } catch (e) {
      setMsgs((m) => [...m, { id: Math.random().toString(36).slice(2), role: 'ai', text: (e as Error).message }])
    } finally {
      setBusy(false)
      requestAnimationFrame(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight }) })
    }
  }

  const run = async (id: string, plan: SqlPlan) => {
    if (!api) return
    try {
      const res = await api.runSql(plan.sql)
      setMsgs((m) => m.map((x) => (x.id === id ? { ...x, ran: { rows: res.objects.length, ms: res.ms } } : x)))
      toast('ok', t('sql.affected'), `${res.objects.length} ${t('common.rows')} · ${res.ms}ms`)
      addLog(`AI SQL · ${res.objects.length} ${t('common.rows')}`, 'ok')
      if (plan.destructive) notify('warn', t('ai.title'), plan.sql.slice(0, 160), 'ai')
    } catch (e) {
      notify('error', t('common.error'), (e as Error).message, 'ai')
      setMsgs((m) => m.map((x) => (x.id === id ? { ...x, text: `${x.text}\n\n${(e as Error).message}` } : x)))
    }
  }

  const openEditor = (plan: SqlPlan) => {
    localStorage.setItem('nb.draft.sql', plan.sql)
    setScreen('sql')
  }

  const examples = ['ai.ex1', 'ai.ex2', 'ai.ex3', 'ai.ex4']

  return (
    <div className="content" style={{ display: 'flex', flexDirection: 'column', gap: 10, height: '100%' }}>
      <div className="row">
        <span className={`badge ${settings.ai.enabled && settings.ai.apiKey ? 'acc' : 'warn'}`}>
          <Icon name="sparkles" size={11} />{settings.ai.enabled && settings.ai.apiKey ? `${t('ai.model')}: ${settings.ai.model}` : t('ai.local')}
        </span>
        <div className="spacer" />
        <button className="btn sm ghost" onClick={() => setMsgs([])}>{t('nt.clear')}</button>
      </div>
      {!(settings.ai.enabled && settings.ai.apiKey) && <div className="warn-box">{t('ai.disabled')}</div>}

      <div className="card pad-0 flex1" style={{ display: 'flex', flexDirection: 'column', minHeight: 260 }}>
        <div className="chat-list" ref={listRef}>
          {msgs.length === 0 && (
            <div className="empty" style={{ padding: 24 }}>
              <div style={{ opacity: 0.6 }}><Icon name="sparkles" size={26} /></div>
              <div className="empty-title">{t('ai.title')}</div>
              <div className="small" style={{ maxWidth: 460 }}>{t('ai.welcome')}</div>
              <div className="row wrap" style={{ justifyContent: 'center', gap: 6, marginTop: 6 }}>
                {examples.map((k) => (
                  <button key={k} data-example={k} className="chip-btn" onClick={() => void send(t(k))}>{t(k)}</button>
                ))}
              </div>
            </div>
          )}
          {msgs.map((m) => (
            <div key={m.id} className={`chat-msg ${m.role}`}>
              <div style={{ whiteSpace: 'pre-wrap' }}>{m.text}</div>
              {m.plan && (
                <div className="mt-2">
                  <div className="row" style={{ gap: 6, marginBottom: 4 }}>
                    <span className="badge acc"><Icon name="code" size={10} />{t('ai.plan')}</span>
                    <span className="badge">{m.plan.source === 'model' ? t('ai.model') : t('ai.local')}</span>
                    {m.plan.destructive && <span className="badge danger">{t('ai.destructive')}</span>}
                  </div>
                  <pre className="sql-preview" dir="ltr">{m.plan.sql}</pre>
                  {m.plan.warnings.length > 0 && (
                    <div className="warn-box mt-1" style={{ fontSize: 11 }}>{m.plan.warnings.map((w, i) => <div key={i}>• {w}</div>)}</div>
                  )}
                  <div className="row mt-2" style={{ gap: 6 }}>
                    <button className="btn sm primary" data-testid="ai-run" onClick={() => void run(m.id, m.plan!)} disabled={!!m.ran}><Icon name="play" size={11} />{t('ai.runIt')}</button>
                    <button className="btn sm" onClick={() => openEditor(m.plan!)}><Icon name="edit" size={11} />{t('ai.editInEditor')}</button>
                    {m.ran && <span className="badge acc">{m.ran.rows} {t('common.rows')} · {m.ran.ms}ms</span>}
                  </div>
                </div>
              )}
            </div>
          ))}
          {busy && <div className="chat-msg ai row" style={{ gap: 8 }}><Spinner size={13} />{t('ai.thinking')}</div>}
        </div>
        <div className="pane-head" style={{ borderTop: '1px solid var(--line)', borderBottom: 0 }}>
          <input className="input flex1" data-testid="ai-input" placeholder={t('ai.placeholder')} value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void send(input) } }} />
          <button className="btn primary" data-testid="ai-send" onClick={() => void send(input)} disabled={busy || !input.trim()}><Icon name="sparkles" size={13} />{t('ai.send')}</button>
        </div>
      </div>
    </div>
  )
}
