import React, { useState } from 'react'
import { SupabaseApi } from '../lib/api'
import { useApp } from '../lib/store'
import type { Project } from '../lib/types'
import { Field, Icon, Spinner } from '../components/ui'

export function Connect({ onDone }: { onDone?: () => void }) {
  const { t, projects, addProject, removeProject, setActiveProject, setScreen, lang, setLang } = useApp()
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [anon, setAnon] = useState('')
  const [service, setService] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null)

  const build = (): Project => ({
    id: `p_${Math.random().toString(36).slice(2, 9)}`,
    name: name.trim() || (() => { try { return new URL(url.trim()).hostname } catch { return 'Supabase' } })(),
    url: url.trim(),
    anonKey: anon.trim(),
    serviceKey: service.trim(),
    sqlMode: 'auto',
    createdAt: Date.now(),
  })

  const test = async () => {
    if (!url.trim() || !(service.trim() || anon.trim())) { setResult({ ok: false, msg: t('connect.needUrl') }); return }
    setBusy(true); setResult(null)
    try {
      const api = new SupabaseApi(build())
      const tables = await api.tables(true)
      setResult({ ok: true, msg: t('connect.ok', { n: tables.length }) })
    } catch (e) {
      setResult({ ok: false, msg: (e as Error).message })
    } finally { setBusy(false) }
  }

  const connect = async () => {
    if (!url.trim() || !(service.trim() || anon.trim())) { setResult({ ok: false, msg: t('connect.needUrl') }); return }
    setBusy(true)
    try {
      const p = build()
      addProject(p)
      setResult({ ok: true, msg: t('toast.connected') })
      if (onDone) onDone()
      else setScreen('overview')
    } finally { setBusy(false) }
  }

  return (
    <div className="connect-wrap">
      <div className="connect-card">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 18 }}>
          <div className="connect-hero" style={{ marginBottom: 0 }}>
            <div className="brand-mark">NB</div>
            <div>
              <div className="connect-title">{t('app.name')}</div>
              <div className="brand-sub">{t('app.tag')}</div>
            </div>
          </div>
          <div className="pill-tabs">
            <button className={`pill ${lang === 'ar' ? 'active' : ''}`} onClick={() => setLang('ar')}>عربي</button>
            <button className={`pill ${lang === 'en' ? 'active' : ''}`} onClick={() => setLang('en')}>EN</button>
          </div>
        </div>

        <div className="card">
          <div className="connect-tag">{t('connect.tag')}</div>
          <div className="grid" style={{ gap: 12 }}>
            <Field label={t('connect.name')}>
              <input className="input" data-testid="connect-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('connect.namePh')} />
            </Field>
            <Field label={t('connect.url')}>
              <input className="input mono" data-testid="connect-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder={t('connect.urlPh')} dir="ltr" />
            </Field>
            <Field label={t('connect.anon')}>
              <input className="input mono" data-testid="connect-anon" value={anon} onChange={(e) => setAnon(e.target.value)} placeholder="eyJhbGciOi..." dir="ltr" />
            </Field>
            <Field label={`${t('connect.service')} · ${t('common.optional')}`} hint={t('connect.serviceHint')}>
              <input className="input mono" data-testid="connect-service" type="password" value={service} onChange={(e) => setService(e.target.value)} placeholder="service_role …" dir="ltr" />
            </Field>
            {result && <div className={result.ok ? 'ok-box' : 'err-box'}>{result.msg}</div>}
            <div className="row">
              <button className="btn" data-testid="connect-test" onClick={test} disabled={busy}>
                {busy ? <Spinner /> : <Icon name="bolt" size={14} />}{t('connect.test')}
              </button>
              <button className="btn primary flex1" data-testid="connect-go" onClick={connect} disabled={busy}>
                <Icon name="link" size={14} />{t('connect.btn')}
              </button>
            </div>
          </div>
        </div>

        {projects.length > 0 && (
          <div className="card mt-2">
            <div className="card-head"><div className="card-title">{t('connect.saved')}</div></div>
            <div className="grid" style={{ gap: 6 }}>
              {projects.map((p) => (
                <div key={p.id} className="row" style={{ border: '1px solid var(--line)', borderRadius: 8, padding: '8px 10px' }}>
                  <span className="dot on" />
                  <div className="flex1" style={{ minWidth: 0 }}>
                    <div className="strong ellipsis">{p.name}</div>
                    <div className="small muted mono ellipsis" dir="ltr">{p.url}</div>
                  </div>
                  <button className="btn sm" onClick={() => { setActiveProject(p.id); if (onDone) onDone(); else setScreen('overview') }}>{t('connect.use')}</button>
                  <button className="btn sm ghost" onClick={() => removeProject(p.id)} title={t('connect.remove')}><Icon name="trash" size={13} /></button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
