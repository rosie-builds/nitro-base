import React, { useState } from 'react'
import { useApp } from '../lib/store'
import type { Project } from '../lib/types'
import { Field, Icon, Modal, Switch } from '../components/ui'

export function Settings() {
  const { t, settings, saveSettings, project, projects, removeProject, setActiveProject, addProject, updateProject, tables, toast } = useApp()
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState({ name: '', url: '', anon: '', service: '' })
  const [aiDraft, setAiDraft] = useState(settings.ai)
  const [pkDraft, setPkDraft] = useState<Record<string, string>>(settings.pkOverrides)

  const addNew = () => {
    if (!form.url.trim() || !(form.anon.trim() || form.service.trim())) return
    let host = 'Supabase'
    try { host = new URL(form.url.trim()).hostname } catch { /* keep */ }
    const p: Project = {
      id: `p_${Math.random().toString(36).slice(2, 9)}`,
      name: form.name.trim() || host,
      url: form.url.trim(), anonKey: form.anon.trim(), serviceKey: form.service.trim(),
      sqlMode: 'auto', createdAt: Date.now(),
    }
    addProject(p)
    setAdding(false)
    setForm({ name: '', url: '', anon: '', service: '' })
    toast('ok', t('toast.connected'))
  }

  const patchProject = (patch: Partial<Project>) => {
    if (!project) return
    updateProject({ ...project, ...patch })
    toast('ok', t('set.saved'))
  }

  return (
    <div className="content" style={{ maxWidth: 900 }}>
      <div className="grid" style={{ gap: 14 }}>
        <div className="card">
          <div className="card-head"><div className="card-title flex1">{t('connect.saved')}</div>
            <button className="btn sm primary" onClick={() => setAdding(true)}><Icon name="plus" size={12} />{t('connect.addNew')}</button>
          </div>
          <div className="grid" style={{ gap: 6 }}>
            {projects.map((p) => (
              <div key={p.id} className="row" style={{ border: `1px solid ${p.id === project?.id ? 'var(--acc-line)' : 'var(--line)'}`, borderRadius: 8, padding: '9px 11px' }}>
                <span className={`dot ${p.id === project?.id ? 'on' : ''}`} />
                <div className="flex1" style={{ minWidth: 0 }}>
                  <div className="strong">{p.name}</div>
                  <div className="small muted mono ellipsis" dir="ltr">{p.url}</div>
                </div>
                <span className="badge">{p.serviceKey ? 'service' : 'anon'}</span>
                {p.id !== project?.id && <button className="btn sm" onClick={() => setActiveProject(p.id)}>{t('connect.use')}</button>}
                <button className="btn sm ghost" onClick={() => removeProject(p.id)}><Icon name="trash" size={12} /></button>
              </div>
            ))}
          </div>
          {project && (
            <dl className="kv mt-2">
              <dt>{t('connect.url')}</dt><dd dir="ltr">{project.url}</dd>
              <dt>{t('connect.anon')}</dt><dd dir="ltr">{project.anonKey ? `${project.anonKey.slice(0, 14)}…${project.anonKey.slice(-6)}` : '—'}</dd>
              <dt>{t('connect.service')}</dt><dd dir="ltr">{project.serviceKey ? `${project.serviceKey.slice(0, 14)}…${project.serviceKey.slice(-6)}` : '—'}</dd>
            </dl>
          )}
        </div>

        <div className="card">
          <div className="card-head"><div className="card-title">{t('set.general')}</div></div>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            <Field label={t('set.language')}>
              <div className="pill-tabs" style={{ width: 'fit-content' }}>
                <button className={`pill ${settings.lang === 'ar' ? 'active' : ''}`} onClick={() => saveSettings({ lang: 'ar' })}>العربية</button>
                <button className={`pill ${settings.lang === 'en' ? 'active' : ''}`} onClick={() => saveSettings({ lang: 'en' })}>English</button>
              </div>
            </Field>
            <Field label={t('set.poll')}>
              <input className="input" type="number" min={15} value={settings.pollSeconds} onChange={(e) => saveSettings({ pollSeconds: Math.max(15, Number(e.target.value)) })} />
            </Field>
            <Field label={t('set.desktop')}>
              <div className="row"><Switch on={settings.notifyDesktop} onChange={(v) => saveSettings({ notifyDesktop: v })} /><span className="small muted">{t('nt.desktop')}</span></div>
            </Field>
          </div>
        </div>

        <div className="card">
          <div className="card-head"><div className="card-title flex1">{t('set.ai')}</div>
            <Switch on={aiDraft.enabled} onChange={(v) => setAiDraft({ ...aiDraft, enabled: v })} />
          </div>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            <Field label={t('set.baseUrl')} hint={t('set.aiHint')}>
              <input className="input mono" dir="ltr" value={aiDraft.baseUrl} onChange={(e) => setAiDraft({ ...aiDraft, baseUrl: e.target.value })} placeholder="https://api.openai.com/v1" />
            </Field>
            <Field label={t('set.apiKey')}>
              <input className="input mono" dir="ltr" type="password" value={aiDraft.apiKey} onChange={(e) => setAiDraft({ ...aiDraft, apiKey: e.target.value })} placeholder="sk-…" />
            </Field>
            <Field label={t('set.model')}>
              <input className="input mono" dir="ltr" value={aiDraft.model} onChange={(e) => setAiDraft({ ...aiDraft, model: e.target.value })} placeholder="gpt-4o-mini" />
            </Field>
          </div>
          <div className="row mt-2"><button className="btn primary" onClick={() => { saveSettings({ ai: aiDraft }); toast('ok', t('set.saved')) }}><Icon name="save" size={13} />{t('common.save')}</button></div>
        </div>

        <div className="card">
          <div className="card-head"><div className="card-title">{t('set.sql')}</div></div>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            <Field label={t('sql.mode')}>
              <select className="select" value={project?.sqlMode || 'auto'} onChange={(e) => patchProject({ sqlMode: e.target.value as Project['sqlMode'] })}>
                <option value="auto">{t('sql.modeAuto')}</option>
                <option value="rpc">{t('sql.modeRpc')}</option>
                <option value="pgmeta">{t('sql.modePg')}</option>
              </select>
            </Field>
            <Field label={t('set.pgMeta')} hint={t('set.pgMetaHint')}>
              <input className="input mono" dir="ltr" defaultValue={project?.pgMetaUrl || ''} placeholder={`${project?.url || 'https://x.supabase.co'}/pg`}
                onBlur={(e) => { if (e.target.value.trim() !== (project?.pgMetaUrl || '')) patchProject({ pgMetaUrl: e.target.value.trim() }) }} />
            </Field>
            <Field label={t('set.mgmt')} hint={t('set.mgmtHint')}>
              <input className="input mono" dir="ltr" type="password" defaultValue={project?.managementToken || ''} placeholder="sbp_…"
                onBlur={(e) => { if (e.target.value.trim() !== (project?.managementToken || '')) patchProject({ managementToken: e.target.value.trim() }) }} />
            </Field>
          </div>
        </div>

        <div className="card">
          <div className="card-head"><div className="card-title flex1">{t('set.pk')}</div><span className="hint">{t('set.pkHint')}</span></div>
          <div className="grid" style={{ gap: 6, maxHeight: 260, overflow: 'auto' }}>
            {tables.map((tb) => (
              <div key={`${tb.schema}.${tb.name}`} className="row" style={{ gap: 8 }}>
                <span className="mono small flex1 ellipsis">{tb.name}</span>
                <select className="select" style={{ width: 180, height: 28 }}
                  value={pkDraft[`${tb.schema}.${tb.name}`] ?? pkDraft[tb.name] ?? tb.pk ?? ''}
                  onChange={(e) => {
                    const key = `${tb.schema}.${tb.name}`
                    const next = { ...pkDraft, [key]: e.target.value }
                    setPkDraft(next)
                    saveSettings({ pkOverrides: next })
                  }}>
                  <option value="">—</option>
                  {tb.columns.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
                </select>
              </div>
            ))}
            {!tables.length && <div className="hint">{t('common.empty')}</div>}
          </div>
        </div>

        <div className="card" style={{ borderColor: 'rgba(242,100,106,0.3)' }}>
          <div className="card-head"><div className="card-title danger-text">{t('set.danger')}</div></div>
          <div className="row">
            <div className="flex1">
              <div className="small">{t('set.removeProject')}</div>
              <div className="hint">{t('set.removeProjectHint')}</div>
            </div>
            <button className="btn danger" disabled={!project} onClick={() => { if (project && window.confirm(t('set.removeProject'))) removeProject(project.id) }}>
              <Icon name="trash" size={13} />{t('set.removeProject')}
            </button>
          </div>
        </div>

        <div className="card">
          <div className="card-head"><div className="card-title">{t('set.about')}</div></div>
          <dl className="kv">
            <dt>{t('set.version')}</dt><dd>1.0.0</dd>
            <dt>{t('app.name')}</dt><dd dir="ltr">Electron + PWA console for Supabase</dd>
          </dl>
          <div className="hint mt-2">{t('set.storageNote')}</div>
        </div>
      </div>

      {adding && (
        <Modal title={t('connect.addNew')} onClose={() => setAdding(false)}
          footer={<>
            <button className="btn" onClick={() => setAdding(false)}>{t('common.cancel')}</button>
            <button className="btn primary" onClick={addNew} disabled={!form.url.trim()}>{t('connect.btn')}</button>
          </>}>
          <Field label={t('connect.name')}><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label={t('connect.url')}><input className="input mono" dir="ltr" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://xxxx.supabase.co" /></Field>
          <Field label={t('connect.anon')}><input className="input mono" dir="ltr" value={form.anon} onChange={(e) => setForm({ ...form, anon: e.target.value })} /></Field>
          <Field label={t('connect.service')} hint={t('connect.serviceHint')}><input className="input mono" dir="ltr" type="password" value={form.service} onChange={(e) => setForm({ ...form, service: e.target.value })} /></Field>
        </Modal>
      )}
    </div>
  )
}
