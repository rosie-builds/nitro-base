import React, { useCallback, useEffect, useState } from 'react'
import { useApp } from '../lib/store'
import type { AuthUser } from '../lib/types'
import { DataGrid, type GridCol } from '../components/DataGrid'
import { CopyBtn, Empty, Field, Icon, Modal, Spinner, fmtDate } from '../components/ui'

export function Auth() {
  const { t, api, toast, notify, addLog } = useApp()
  const [users, setUsers] = useState<AuthUser[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [q, setQ] = useState('')
  const [creating, setCreating] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState(true)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!api) return
    if (!api.hasService) { setError(t('auth.needService')); return }
    setLoading(true); setError(null)
    try {
      const list = await api.authUsers(page, 50)
      setUsers(list)
    } catch (e) { setError((e as Error).message) } finally { setLoading(false) }
  }, [api, page, t])

  useEffect(() => { void load() }, [load])

  const filtered = users.filter((u) => {
    const s = q.toLowerCase()
    return !s || (u.email || '').toLowerCase().includes(s) || u.id.toLowerCase().includes(s) || (u.phone || '').includes(s)
  })

  const cols: GridCol[] = [
    { key: 'email', label: t('auth.email') },
    { key: 'phone', label: t('auth.phone') },
    { key: 'status', label: t('auth.confirmed') },
    { key: 'created_at', label: t('auth.created') },
    { key: 'last_sign_in_at', label: t('auth.lastSeen') },
    { key: 'id', label: t('auth.id') },
  ]
  const rows = filtered.map((u) => ({
    email: u.email || '—',
    phone: u.phone || '—',
    status: u.banned_until ? t('auth.banned') : u.email_confirmed_at || u.phone ? t('auth.confirmed') : t('auth.unconfirmed'),
    created_at: fmtDate(u.created_at),
    last_sign_in_at: fmtDate(u.last_sign_in_at),
    id: u.id,
  }))

  const create = async () => {
    if (!api || !email.trim()) return
    setBusy(true)
    try {
      await api.createUser({ email: email.trim(), password: password || undefined, email_confirm: confirm })
      toast('ok', t('auth.createdOk'))
      addLog(`${t('auth.createdOk')} · ${email.trim()}`, 'ok')
      setCreating(false); setEmail(''); setPassword('')
      await load()
    } catch (e) {
      setError((e as Error).message)
      notify('error', t('common.error'), (e as Error).message, 'auth')
    } finally { setBusy(false) }
  }

  const toggleBan = async (u: AuthUser) => {
    if (!api) return
    try {
      await api.updateUser(u.id, { ban_duration: u.banned_until ? 'none' : '876000h' })
      toast('ok', u.banned_until ? t('auth.unban') : t('auth.ban'))
      await load()
    } catch (e) { setError((e as Error).message) }
  }

  const del = async (u: AuthUser) => {
    if (!api || !window.confirm(t('auth.deleteConfirm'))) return
    try {
      await api.deleteUser(u.id)
      toast('ok', t('auth.deleted'))
      addLog(`${t('auth.deleted')} · ${u.email}`, 'warn')
      await load()
    } catch (e) { setError((e as Error).message) }
  }

  return (
    <div className="content" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="row">
        <div className="row" style={{ gap: 6 }}>
          <Icon name="users" size={16} />
          <span className="strong">{t('auth.title')}</span>
          <span className="badge">{users.length}</span>
        </div>
        <div className="spacer" />
        <input className="input" style={{ width: 230 }} placeholder={t('auth.searchPh')} value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn sm" onClick={() => void load()} disabled={loading}>{loading ? <Spinner size={12} /> : <Icon name="refresh" size={12} />}</button>
        <button className="btn sm primary" data-testid="auth-new" onClick={() => setCreating(true)} disabled={!api?.hasService}><Icon name="plus" size={12} />{t('auth.newUser')}</button>
      </div>

      {error && <div className="err-box">{error}</div>}

      <div className="card pad-0 flex1" style={{ display: 'flex', flexDirection: 'column' }}>
        <DataGrid cols={cols} rows={rows} empty={<Empty title={loading ? t('common.loading') : t('common.empty')} icon="users" />} />
        <div className="row" style={{ padding: '8px 12px', borderTop: '1px solid var(--line)', gap: 8 }}>
          <span className="small muted">{t('auth.count', { n: filtered.length })}</span>
          <div className="spacer" />
          <button className="btn sm" disabled={page === 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>{t('auth.prev')}</button>
          <span className="badge">{page}</span>
          <button className="btn sm" disabled={users.length < 50} onClick={() => setPage((p) => p + 1)}>{t('auth.next')}</button>
        </div>
      </div>

      <div className="card pad-0">
        <div className="pane-head"><span className="card-title">{t('common.details')}</span><div className="spacer" /><span className="hint">{t('auth.title')}</span></div>
        <div style={{ maxHeight: 220, overflow: 'auto' }}>
          {filtered.slice(0, 40).map((u) => (
            <div key={u.id} className="list-row">
              <span className={`dot ${u.banned_until ? 'err' : u.email_confirmed_at ? 'on' : ''}`} />
              <span className="flex1 ellipsis">{u.email || u.phone || u.id}</span>
              <span className="mono small muted ellipsis" style={{ maxWidth: 240 }}>{u.id}</span>
              <CopyBtn text={u.id} small />
              <button className="btn sm ghost" onClick={() => void toggleBan(u)}>{u.banned_until ? t('auth.unban') : t('auth.ban')}</button>
              <button className="btn sm ghost" onClick={() => void del(u)}><Icon name="trash" size={12} /></button>
            </div>
          ))}
          {!filtered.length && <Empty title={t('common.empty')} icon="users" />}
        </div>
      </div>

      {creating && (
        <Modal title={t('auth.newUser')} onClose={() => setCreating(false)}
          footer={<>
            <button className="btn" onClick={() => setCreating(false)}>{t('common.cancel')}</button>
            <button className="btn primary" data-testid="auth-create" onClick={() => void create()} disabled={busy || !email.trim()}>{busy ? <Spinner size={13} /> : <Icon name="plus" size={13} />}{t('auth.create')}</button>
          </>}>
          <Field label={t('auth.email')}><input className="input" data-testid="auth-email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="user@example.com" /></Field>
          <Field label={`${t('auth.password')} · ${t('common.optional')}`}><input className="input" dir="ltr" type="text" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" /></Field>
          <label className="row" style={{ gap: 8, cursor: 'pointer' }}>
            <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
            <span className="small">{t('auth.autoConfirm')}</span>
          </label>
        </Modal>
      )}
    </div>
  )
}
