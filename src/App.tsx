import React from 'react'
import { Layout, Toasts } from './components/Layout'
import { useApp, useWatcherEngineBridge } from './lib/store'
import { Ai } from './screens/Ai'
import { Auth } from './screens/Auth'
import { Connect } from './screens/Connect'
import { Functions } from './screens/Functions'
import { Guide } from './screens/Guide'
import { Notifications } from './screens/Notifications'
import { Overview } from './screens/Overview'
import { Settings } from './screens/Settings'
import { Sql } from './screens/Sql'
import { Storage } from './screens/Storage'
import { Tables } from './screens/Tables'
import { Watchers } from './screens/Watchers'

export default function App() {
  const { project, screen, lang } = useApp()
  useWatcherEngineBridge()

  if (!project) {
    return (
      <>
        <Connect />
        <Toasts />
      </>
    )
  }

  const body = (() => {
    switch (screen) {
      case 'tables': return <Tables />
      case 'sql': return <Sql />
      case 'auth': return <Auth />
      case 'storage': return <Storage />
      case 'functions': return <Functions />
      case 'ai': return <Ai />
      case 'watchers': return <Watchers />
      case 'notifications': return <Notifications />
      case 'settings': return <Settings />
      case 'guide': return <Guide />
      default: return <Overview />
    }
  })()

  return (
    <>
      <Layout key={lang}>{body}</Layout>
      <Toasts />
    </>
  )
}
