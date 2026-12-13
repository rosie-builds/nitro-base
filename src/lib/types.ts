export type Lang = 'ar' | 'en'
export type SqlMode = 'auto' | 'rpc' | 'pgmeta'

export interface Project {
  id: string
  name: string
  url: string
  anonKey: string
  serviceKey: string
  pgMetaUrl?: string
  managementToken?: string
  sqlMode: SqlMode
  createdAt: number
}

export interface Column {
  name: string
  type: string
  format?: string
  nullable?: boolean
  isPk?: boolean
}

export interface TableInfo {
  name: string
  schema: string
  columns: Column[]
  pk?: string | null
  rowCount?: number | null
}

export interface Filter {
  column: string
  op: 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'like' | 'ilike' | 'is' | 'in'
  value: string
}

export type Row = Record<string, unknown>

export interface SqlResult {
  columns: string[]
  rows: unknown[][]
  objects: Row[]
  ms: number
  command?: string
  error?: string
}

export interface AuthUser {
  id: string
  email?: string | null
  phone?: string | null
  role?: string
  created_at?: string
  last_sign_in_at?: string | null
  email_confirmed_at?: string | null
  banned_until?: string | null
  raw: Row
}

export interface Bucket {
  id: string
  name: string
  public: boolean
  created_at?: string
  file_size_limit?: number | null
  raw: Row
}

export interface StorageObject {
  name: string
  id?: string | null
  updated_at?: string
  size?: number | null
  mimetype?: string | null
  isFolder?: boolean
}

export interface FunctionItem {
  name: string
  source: 'management' | 'manual' | 'rpc'
  verifyJwt?: boolean
  updated_at?: string
}

export type NotifLevel = 'ok' | 'info' | 'warn' | 'error'

export interface AppNotification {
  id: string
  ts: number
  level: NotifLevel
  title: string
  body?: string
  source: string
  read: boolean
}

export interface Watch {
  id: string
  name: string
  sql: string
  intervalSec: number
  enabled: boolean
  lastValue?: string | null
  lastRun?: number | null
  lastError?: string | null
}

export interface AiConfig {
  enabled: boolean
  baseUrl: string
  apiKey: string
  model: string
  temperature: number
}

export interface Settings {
  lang: Lang
  activeProjectId: string | null
  ai: AiConfig
  notifyDesktop: boolean
  pollSeconds: number
  pkOverrides: Record<string, string>
  manualFunctions: Record<string, string[]>
}

export const DEFAULT_SETTINGS: Settings = {
  lang: 'ar',
  activeProjectId: null,
  ai: { enabled: false, baseUrl: 'https://api.openai.com/v1', apiKey: '', model: 'gpt-4o-mini', temperature: 0.2 },
  notifyDesktop: true,
  pollSeconds: 45,
  pkOverrides: {},
  manualFunctions: {},
}
