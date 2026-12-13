import { useEffect, useRef } from 'react'
import type { SupabaseApi } from './api'
import type { NotifLevel, Watch } from './types'

export function valueOf(objects: Record<string, unknown>[]): string {
  if (!objects.length) return '0'
  const first = objects[0]
  const keys = Object.keys(first)
  if (keys.length === 1) return String(first[keys[0]])
  return JSON.stringify(first)
}

export async function checkWatch(api: SupabaseApi, w: Watch): Promise<{ watch: Watch; changed: boolean; error?: string }> {
  try {
    const res = await api.runSql(w.sql)
    const val = valueOf(res.objects)
    const changed = w.lastValue !== undefined && w.lastValue !== null && w.lastValue !== val
    return { watch: { ...w, lastValue: val, lastRun: Date.now(), lastError: null }, changed }
  } catch (e) {
    return { watch: { ...w, lastRun: Date.now(), lastError: (e as Error).message }, changed: false, error: (e as Error).message }
  }
}

export function useWatcherEngine(
  api: SupabaseApi | null,
  watches: Watch[],
  setWatches: (w: Watch[]) => void,
  notify: (level: NotifLevel, title: string, body?: string, source?: string) => void,
  msg: { changed: (name: string, from: string, to: string) => string; failed: (name: string, m: string) => string; title: string },
) {
  const watchesRef = useRef(watches)
  watchesRef.current = watches
  const msgRef = useRef(msg)
  msgRef.current = msg

  useEffect(() => {
    if (!api) return
    let busy = false
    let stopped = false

    const runOne = async (w: Watch) => {
      const out = await checkWatch(api, w)
      if (stopped) return
      const list = watchesRef.current.map((x) => (x.id === w.id ? out.watch : x))
      setWatches(list)
      if (out.error) {
        notify('warn', msgRef.current.title, msgRef.current.failed(w.name, out.error), 'watcher')
      } else if (out.changed) {
        notify('info', msgRef.current.title, msgRef.current.changed(w.name, String(w.lastValue), String(out.watch.lastValue)), 'watcher')
      }
    }

    const tick = async () => {
      if (busy) return
      busy = true
      try {
        const now = Date.now()
        const due = watchesRef.current.filter(
          (w) => w.enabled && w.sql.trim() && (!w.lastRun || now - w.lastRun >= Math.max(15, w.intervalSec) * 1000),
        )
        for (const w of due) {
          if (stopped) break
          await runOne(w)
        }
      } finally { busy = false }
    }

    const first = window.setTimeout(() => { void tick() }, 2500)
    const id = window.setInterval(() => { void tick() }, 10_000)
    return () => { stopped = true; window.clearTimeout(first); window.clearInterval(id) }
  }, [api, setWatches, notify])
}
