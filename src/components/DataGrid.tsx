import React from 'react'
import { formatCell } from '../lib/api'

/** Compact, sortable stamp: 2026-12-13 13:02 (locale text stays in the tooltip). */
function fmtStamp(v: string): string {
  const d = new Date(v)
  if (isNaN(d.getTime())) return v
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

export interface GridCol { key: string; label: string; kind?: 'text' | 'num' | 'date'; width?: number }

export function DataGrid({ cols, rows, onRowClick, selectedKey, empty }: {
  cols: GridCol[]
  rows: Record<string, unknown>[]
  onRowClick?: (row: Record<string, unknown>, i: number) => void
  selectedKey?: string | null
  empty?: React.ReactNode
}) {
  return (
    <div className="dtable-wrap">
      <table className="dtable">
        <thead>
          <tr>
            {cols.map((c) => (
              <th key={c.key} style={c.width ? { width: c.width } : undefined}>
                <span className="th-in" style={c.kind === 'num' ? { justifyContent: 'flex-end' } : undefined}>{c.label}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const key = String(r.__key ?? i)
            return (
              <tr key={key} className={selectedKey === key ? 'sel' : ''} onClick={() => onRowClick?.(r, i)} style={onRowClick ? { cursor: 'pointer' } : undefined}>
                {cols.map((c) => {
                  const raw = r[c.key]
                  const { text, kind } = c.kind === 'date' && typeof raw === 'string' && raw
                    ? { text: fmtStamp(raw), kind: 'text' as const }
                    : formatCell(raw)
                  return (
                    <td key={c.key} className={kind === 'num' ? 'num' : undefined}>
                      <span className={`cell ${kind}`} title={text} dir={c.kind === 'date' ? 'auto' : undefined}>{text}</span>
                    </td>
                  )
                })}
              </tr>
            )
          })}
          {!rows.length && (
            <tr><td colSpan={Math.max(1, cols.length)}>{empty}</td></tr>
          )}
        </tbody>
      </table>
    </div>
  )
}
