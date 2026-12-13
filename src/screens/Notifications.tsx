import React from 'react'
import { useApp } from '../lib/store'
import { Empty, Icon, fmtDate } from '../components/ui'

export function Notifications() {
  const { t, notifications, markAllRead, clearNotifications, notify } = useApp()
  return (
    <div className="content" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="row">
        <span className="strong">{t('nt.title')}</span>
        <span className="badge">{notifications.filter((n) => !n.read).length}</span>
        <div className="spacer" />
        <button className="btn sm" onClick={() => notify('info', t('nt.test'), t('nt.desktop'), 'test')}><Icon name="bell" size={12} />{t('nt.test')}</button>
        <button className="btn sm" onClick={markAllRead}>{t('nt.markAll')}</button>
        <button className="btn sm ghost" onClick={clearNotifications}>{t('nt.clear')}</button>
      </div>
      <div className="card pad-0">
        {notifications.length === 0 && <Empty title={t('nt.empty')} icon="bell" />}
        {notifications.map((n) => (
          <div key={n.id} className={`notif ${n.read ? '' : 'unread'}`}>
            <div className={`notif-ico ${n.level}`}><Icon name={n.level === 'error' ? 'alert' : n.level === 'warn' ? 'alert' : n.level === 'ok' ? 'check' : 'info'} size={13} /></div>
            <div className="flex1" style={{ minWidth: 0 }}>
              <div className="row" style={{ gap: 8 }}>
                <span className="strong">{n.title}</span>
                <span className="badge" style={{ height: 16, fontSize: 9 }}>{n.source}</span>
                <div className="spacer" />
                <span className="small muted">{fmtDate(new Date(n.ts).toISOString())}</span>
              </div>
              {n.body && <div className="small muted" style={{ wordBreak: 'break-word', whiteSpace: 'pre-wrap' }}>{n.body}</div>}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
