import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useApp } from '../lib/store'
import type { Bucket, StorageObject } from '../lib/types'
import { CopyBtn, Empty, Field, Icon, Modal, Spinner, fmtBytes, fmtDate } from '../components/ui'

export function Storage() {
  const { t, api, toast, notify, addLog } = useApp()
  const [buckets, setBuckets] = useState<Bucket[]>([])
  const [sel, setSel] = useState<string | null>(null)
  const [objects, setObjects] = useState<StorageObject[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [bname, setBname] = useState('')
  const [isPublic, setIsPublic] = useState(false)
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const loadBuckets = useCallback(async () => {
    if (!api) return
    try {
      const b = await api.buckets()
      setBuckets(b)
      setSel((s) => s || b[0]?.name || null)
    } catch (e) { setError((e as Error).message) }
  }, [api])

  const loadObjects = useCallback(async () => {
    if (!api || !sel) return
    setLoading(true); setError(null)
    try { setObjects(await api.listObjects(sel, '')) } catch (e) { setError((e as Error).message); setObjects([]) } finally { setLoading(false) }
  }, [api, sel])

  useEffect(() => { void loadBuckets() }, [loadBuckets])
  useEffect(() => { void loadObjects() }, [loadObjects])

  const upload = async (files: FileList | null) => {
    if (!api || !sel || !files?.length) return
    setUploading(true)
    try {
      for (const f of Array.from(files)) await api.upload(sel, f.name, f)
      toast('ok', t('st.uploaded'))
      addLog(`${t('st.uploaded')} · ${sel}/${files[0].name}`, 'ok')
      await loadObjects()
    } catch (e) {
      setError((e as Error).message)
      notify('error', t('common.error'), (e as Error).message, 'storage')
    } finally { setUploading(false); if (fileRef.current) fileRef.current.value = '' }
  }

  const createBucket = async () => {
    if (!api || !bname.trim()) return
    try {
      await api.createBucket(bname.trim(), isPublic)
      toast('ok', t('common.add'))
      setCreating(false); setBname(''); setIsPublic(false)
      await loadBuckets()
    } catch (e) { setError((e as Error).message) }
  }

  const openLink = async (obj: StorageObject) => {
    if (!api || !sel) return
    const bucket = buckets.find((b) => b.name === sel)
    try {
      const url = bucket?.public ? api.publicUrl(sel, obj.name) : await api.signedUrl(sel, obj.name, 3600)
      window.open(url, '_blank')
    } catch (e) { setError((e as Error).message) }
  }

  const remove = async (obj: StorageObject) => {
    if (!api || !sel || !window.confirm(t('st.deleteConfirm'))) return
    try { await api.removeObjects(sel, [obj.name]); toast('ok', t('st.deleted')); await loadObjects() } catch (e) { setError((e as Error).message) }
  }

  return (
    <div className="content tight">
      <div className="split">
        <div className="split-side" style={{ width: 240, flexBasis: 240 }}>
          <div className="pane-head"><span className="card-title flex1">{t('st.buckets')}</span>
            <button className="btn sm primary" onClick={() => setCreating(true)}><Icon name="plus" size={12} /></button>
          </div>
          {buckets.map((b) => (
            <div key={b.name} className={`tbl-item ${sel === b.name ? 'active' : ''}`} onClick={() => setSel(b.name)}>
              <Icon name="folder" size={13} />
              <span className="ellipsis flex1">{b.name}</span>
              {b.public && <span className="badge acc" style={{ height: 15, fontSize: 9 }}>{t('st.public')}</span>}
            </div>
          ))}
          {!buckets.length && <Empty title={t('st.noBuckets')} icon="folder" />}
        </div>
        <div className="split-main">
          <div className="pane-head">
            <span className="mono strong">{sel || '—'}</span>
            <span className="badge">{objects.length}</span>
            <div className="spacer" />
            <input ref={fileRef} data-testid="st-file" type="file" multiple style={{ display: 'none' }} onChange={(e) => void upload(e.target.files)} />
            <button className="btn sm" onClick={() => void loadObjects()} disabled={loading}>{loading ? <Spinner size={12} /> : <Icon name="refresh" size={12} />}</button>
            <button className="btn sm primary" data-testid="st-upload" onClick={() => fileRef.current?.click()} disabled={!sel || uploading}>
              {uploading ? <Spinner size={12} /> : <Icon name="upload" size={12} />}{t('st.upload')}
            </button>
          </div>
          {error && <div className="err-box" style={{ margin: 10 }}>{error}</div>}
          <div className="dtable-wrap">
            <table className="dtable">
              <thead><tr><th>{t('common.details')}</th><th>{t('st.size')}</th><th>{t('st.type')}</th><th>{t('st.updated')}</th><th style={{ width: 120 }} /></tr></thead>
              <tbody>
                {objects.map((o) => (
                  <tr key={o.name}>
                    <td><span className="cell"><Icon name={o.isFolder ? 'folder' : 'download'} size={11} /> {o.name}</span></td>
                    <td className="num" dir="ltr">{fmtBytes(o.size)}</td>
                    <td><span className="small muted">{o.mimetype || '—'}</span></td>
                    <td><span className="small muted">{fmtDate(o.updated_at)}</span></td>
                    <td>
                      <div className="row" style={{ gap: 2 }}>
                        <button className="btn icon sm ghost" title={t('common.download')} onClick={() => void openLink(o)}><Icon name="download" size={12} /></button>
                        <CopyBtn text={buckets.find((b) => b.name === sel)?.public && api ? api.publicUrl(sel!, o.name) : ''} small />
                        <button className="btn icon sm ghost" onClick={() => void remove(o)}><Icon name="trash" size={12} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!objects.length && <tr><td colSpan={5}><Empty title={loading ? t('common.loading') : t('st.emptyFolder')} icon="folder" /></td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {creating && (
        <Modal title={t('st.newBucket')} onClose={() => setCreating(false)}
          footer={<>
            <button className="btn" onClick={() => setCreating(false)}>{t('common.cancel')}</button>
            <button className="btn primary" onClick={() => void createBucket()} disabled={!bname.trim()}>{t('common.add')}</button>
          </>}>
          <Field label={t('st.bucketName')}><input className="input mono" dir="ltr" value={bname} onChange={(e) => setBname(e.target.value)} placeholder="avatars" /></Field>
          <label className="row" style={{ gap: 8, cursor: 'pointer' }}>
            <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} />
            <span className="small">{t('st.publicBucket')}</span>
          </label>
        </Modal>
      )}
    </div>
  )
}
