import type {
  AuthUser, Bucket, Column, Filter, FunctionItem, Project, Row, SqlMode, SqlResult, StorageObject, TableInfo,
} from './types'

export class ApiError extends Error {
  status: number
  code?: string
  details?: string
  hint?: string
  constructor(message: string, status = 0, code?: string, details?: string, hint?: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
    this.hint = hint
  }
}

const trim = (s: string) => (s || '').trim().replace(/\/+$/, '')
const enc = encodeURIComponent

function joinErr(json: unknown): { message: string; code?: string; details?: string; hint?: string } {
  const j = (json || {}) as Record<string, unknown>
  const message =
    (j.message as string) || (j.msg as string) || (j.error_description as string) ||
    (typeof j.error === 'string' ? (j.error as string) : (j.error as Record<string, string>)?.message) ||
    ''
  return {
    message: message || '',
    code: (j.code as string) || undefined,
    details: (j.details as string) || (j.error as string) || undefined,
    hint: (j.hint as string) || undefined,
  }
}

/** Split SQL into top-level statements (respects quotes, dollar quotes and comments). */
export function splitStatements(sql: string): string[] {
  const out: string[] = []
  let cur = ''
  let i = 0
  let inS = false, inD = false, inLine = false, inBlock = false
  while (i < sql.length) {
    const c = sql[i]
    const n = sql[i + 1]
    if (inLine) { cur += c; if (c === '\n') inLine = false; i++; continue }
    if (inBlock) { cur += c; if (c === '*' && n === '/') { cur += n; i += 2; inBlock = false; continue } i++; continue }
    if (!inS && !inD && c === '-' && n === '-') { cur += c + n; i += 2; inLine = true; continue }
    if (!inS && !inD && c === '/' && n === '*') { cur += c + n; i += 2; inBlock = true; continue }
    if (!inD && c === "'" && sql[i - 1] !== '\\') { inS = !inS; cur += c; i++; continue }
    if (!inS && c === '"') { inD = !inD; cur += c; i++; continue }
    if (!inS && !inD && c === ';') { if (cur.trim()) out.push(cur.trim()); cur = ''; i++; continue }
    cur += c; i++
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}

export function isWriteSql(sql: string): boolean {
  const s = sql.trim().replace(/^(--[^\n]*\n|\s)+/g, '').toLowerCase()
  return /^(insert|update|delete|drop|truncate|alter|create|grant|revoke|comment|vacuum|reindex)\b/.test(s)
}

function columnsFromObjects(rows: Row[]): string[] {
  const seen: string[] = []
  const set = new Set<string>()
  for (const r of rows.slice(0, 50)) {
    for (const k of Object.keys(r)) if (!set.has(k)) { set.add(k); seen.push(k) }
  }
  return seen
}

export class SupabaseApi {
  project: Project
  private schemaCache: { tables: TableInfo[]; rpcs: string[]; at: number } | null = null
  private sqlModeResolved: SqlMode | null = null

  constructor(project: Project) {
    this.project = project
  }

  get base() { return trim(this.project.url) }
  get hasService() { return !!this.project.serviceKey }
  get key() { return this.project.serviceKey || this.project.anonKey }

  private headers(extra: Record<string, string> = {}, role: 'user' | 'service' = 'service'): Record<string, string> {
    const k = role === 'service' ? (this.project.serviceKey || this.project.anonKey) : this.project.anonKey
    return { apikey: k, Authorization: `Bearer ${k}`, ...extra }
  }

  private async raw(path: string, init: RequestInit & { role?: 'user' | 'service' } = {}): Promise<Response> {
    const { role = 'service', ...rest } = init
    const res = await fetch(`${this.base}${path}`, {
      ...rest,
      headers: { ...this.headers({}, role), ...(rest.headers as Record<string, string> || {}) },
    })
    return res
  }

  private async json<T = unknown>(path: string, init: RequestInit & { role?: 'user' | 'service' } = {}): Promise<T> {
    let res: Response
    try {
      res = await this.raw(path, init)
    } catch (e) {
      throw new ApiError(`Network error reaching ${this.base}: ${(e as Error).message}`, 0)
    }
    const text = await res.text()
    let body: unknown = null
    if (text) { try { body = JSON.parse(text) } catch { body = text } }
    if (!res.ok) {
      const info = joinErr(body)
      const fallback = typeof body === 'string' ? body.slice(0, 400) : `HTTP ${res.status}`
      throw new ApiError(info.message || fallback, res.status, info.code, info.details, info.hint)
    }
    return body as T
  }

  // ---------------- schema ----------------
  async openapi(force = false): Promise<{ tables: TableInfo[]; rpcs: string[] }> {
    if (!force && this.schemaCache && Date.now() - this.schemaCache.at < 60_000) {
      return { tables: this.schemaCache.tables, rpcs: this.schemaCache.rpcs }
    }
    const res = await this.raw('/rest/v1/', { headers: { Accept: 'application/openapi+json' } })
    const text = await res.text()
    let spec: any = null
    try { spec = JSON.parse(text) } catch { throw new ApiError('Could not parse the API schema from the server (is this a Supabase / PostgREST URL?)', res.status) }
    if (!res.ok) throw new ApiError(joinErr(spec).message || `HTTP ${res.status}`, res.status)
    const defs = spec.definitions || spec.components?.schemas || {}
    const tables: TableInfo[] = []
    for (const [key, val] of Object.entries<any>(defs)) {
      const parts = key.split('.')
      const schema = parts.length > 1 ? parts[0] : 'public'
      const name = parts.length > 1 ? parts.slice(1).join('.') : key
      const props = (val?.properties || {}) as Record<string, any>
      const required: string[] = val?.required || []
      const columns: Column[] = Object.entries(props).map(([cname, p]) => ({
        name: cname,
        type: p?.type || 'string',
        format: p?.format,
        nullable: !required.includes(cname),
      }))
      if (!columns.length) continue
      tables.push({ name, schema, columns, pk: guessPk(name, columns) })
    }
    tables.sort((a, b) => (a.schema === b.schema ? a.name.localeCompare(b.name) : a.schema.localeCompare(b.schema)))
    const paths = spec.paths || {}
    const rpcs = Object.keys(paths).filter((p) => p.startsWith('/rpc/')).map((p) => p.replace('/rpc/', '')).sort()
    this.schemaCache = { tables, rpcs, at: Date.now() }
    return { tables, rpcs }
  }

  async tables(force = false): Promise<TableInfo[]> {
    const { tables } = await this.openapi(force)
    return tables
  }

  async table(name: string, schema = 'public'): Promise<TableInfo | undefined> {
    const { tables } = await this.openapi()
    return tables.find((t) => t.name === name && t.schema === schema)
  }

  async rowCount(table: string, schema = 'public'): Promise<number | null> {
    const headers: Record<string, string> = { Prefer: 'count=exact', Range: '0-0' }
    if (schema !== 'public') headers['Accept-Profile'] = schema
    const res = await this.raw(`/rest/v1/${enc(table)}?select=*`, { headers })
    const cr = res.headers.get('content-range') || ''
    const total = cr.split('/')[1]
    if (total && total !== '*') return Number(total)
    return null
  }

  async ping(): Promise<number> {
    const t0 = performance.now()
    await this.json('/rest/v1/', { headers: { Accept: 'application/openapi+json' } })
    return Math.round(performance.now() - t0)
  }

  // ---------------- rows ----------------
  private filterQuery(filters: Filter[]): string {
    return filters
      .filter((f) => f.column && (f.op === 'is' ? true : f.value !== ''))
      .map((f) => {
        if (f.op === 'in') return `${enc(f.column)}=in.(${f.value.split(',').map((v) => `"${v.trim()}"`).join(',')})`
        if (f.op === 'is') return `${enc(f.column)}=is.${f.value || 'null'}`
        return `${enc(f.column)}=${f.op}.${enc(f.value)}`
      })
      .join('&')
  }

  async select(table: string, opts: {
    schema?: string; columns?: string; filters?: Filter[]; order?: { column: string; dir: 'asc' | 'desc' } | null;
    limit?: number; offset?: number; withCount?: boolean
  } = {}): Promise<{ rows: Row[]; total: number | null }> {
    const { schema = 'public', columns = '*', filters = [], order = null, limit = 50, offset = 0, withCount = true } = opts
    const params: string[] = [`select=${enc(columns)}`]
    const fq = this.filterQuery(filters)
    if (fq) params.push(fq)
    if (order?.column) params.push(`order=${enc(order.column)}.${order.dir}`)
    params.push(`limit=${limit}`, `offset=${offset}`)
    const headers: Record<string, string> = {}
    if (withCount) headers.Prefer = 'count=exact'
    if (schema !== 'public') { headers['Accept-Profile'] = schema }
    const res = await this.raw(`/rest/v1/${enc(table)}?${params.join('&')}`, { headers })
    const text = await res.text()
    let body: any = null
    try { body = text ? JSON.parse(text) : [] } catch { body = text }
    if (!res.ok) {
      const info = joinErr(body)
      throw new ApiError(info.message || `HTTP ${res.status}`, res.status, info.code, info.details, info.hint)
    }
    const cr = res.headers.get('content-range') || ''
    const totalRaw = cr.split('/')[1]
    return { rows: Array.isArray(body) ? body : [], total: totalRaw && totalRaw !== '*' ? Number(totalRaw) : null }
  }

  async insert(table: string, rows: Row | Row[], schema = 'public'): Promise<Row[]> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', Prefer: 'return=representation' }
    if (schema !== 'public') headers['Content-Profile'] = schema
    const body = await this.json<Row[]>(`/rest/v1/${enc(table)}`, { method: 'POST', headers, body: JSON.stringify(Array.isArray(rows) ? rows : [rows]) })
    return Array.isArray(body) ? body : []
  }

  async update(table: string, filters: Filter[], patch: Row, schema = 'public'): Promise<Row[]> {
    const q = this.filterQuery(filters)
    if (!q) throw new ApiError('Refusing to update without a filter (would touch every row).', 0)
    const headers: Record<string, string> = { 'Content-Type': 'application/json', Prefer: 'return=representation' }
    if (schema !== 'public') headers['Content-Profile'] = schema
    const body = await this.json<Row[]>(`/rest/v1/${enc(table)}?${q}`, { method: 'PATCH', headers, body: JSON.stringify(patch) })
    return Array.isArray(body) ? body : []
  }

  async remove(table: string, filters: Filter[], schema = 'public'): Promise<void> {
    const q = this.filterQuery(filters)
    if (!q) throw new ApiError('Refusing to delete without a filter (would delete every row).', 0)
    const headers: Record<string, string> = { Prefer: 'return=minimal' }
    if (schema !== 'public') headers['Content-Profile'] = schema
    await this.json(`/rest/v1/${enc(table)}?${q}`, { method: 'DELETE', headers })
  }

  // ---------------- sql ----------------
  async sqlMode(): Promise<SqlMode> {
    if (this.project.sqlMode !== 'auto') return this.project.sqlMode
    if (this.sqlModeResolved) return this.sqlModeResolved
    try {
      await this.json('/rest/v1/rpc/exec_sql', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: 'select 1 as ok' }),
      })
      this.sqlModeResolved = 'rpc'
      return 'rpc'
    } catch { /* try pg-meta next */ }
    const pg = trim(this.project.pgMetaUrl || `${this.base}/pg`)
    try {
      const res = await fetch(`${pg}/query`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(this.project.serviceKey ? { apikey: this.project.serviceKey, Authorization: `Bearer ${this.project.serviceKey}` } : {}) },
        body: JSON.stringify({ query: 'select 1 as ok' }),
      })
      if (res.ok) { this.sqlModeResolved = 'pgmeta'; return 'pgmeta' }
    } catch { /* nothing */ }
    throw new ApiError(
      'SQL execution is not set up on this project yet. Install the exec_sql helper (see Guide → SQL setup) or point the console at your pg-meta URL in Settings.',
      0,
    )
  }

  async runSql(query: string, mode?: SqlMode): Promise<SqlResult> {
    const t0 = performance.now()
    const isDdl = splitStatements(query).some((s) => /^\s*(create|alter|drop|comment\s+on|grant|revoke)\b/i.test(s))
    const useMode = mode || await this.sqlMode()
    if (useMode === 'pgmeta') {
      const pg = trim(this.project.pgMetaUrl || `${this.base}/pg`)
      const res = await fetch(`${pg}/query`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(this.project.serviceKey ? { apikey: this.project.serviceKey, Authorization: `Bearer ${this.project.serviceKey}` } : {}),
        },
        body: JSON.stringify({ query }),
      })
      const text = await res.text()
      let body: any = null
      try { body = text ? JSON.parse(text) : null } catch { body = text }
      if (!res.ok) throw new ApiError(joinErr(body).message || `HTTP ${res.status}`, res.status)
      const first = Array.isArray(body) ? body[body.length - 1] : body
      const objs: Row[] = Array.isArray(first?.rows) ? first.rows : Array.isArray(body) && !first?.rows ? body : []
      if (isDdl) this.schemaCache = null
      const cols: string[] = Array.isArray(first?.fields) ? first.fields.map((f: any) => f.name || f.column_name) : columnsFromObjects(objs)
      return { columns: cols, rows: objs.map((o) => cols.map((c) => o[c])), objects: objs, ms: Math.round(performance.now() - t0), command: first?.command }
    }
    // rpc mode: exec_sql(query text) returns json
    const statements = splitStatements(query)
    if (!statements.length) return { columns: [], rows: [], objects: [], ms: 0 }
    let objs: Row[] = []
    let command: string | undefined
    for (const stmt of statements) {
      const body = await this.json<any>('/rest/v1/rpc/exec_sql', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: stmt }),
      })
      if (Array.isArray(body)) objs = body as Row[]
      else if (body && Array.isArray(body.rows)) { objs = body.rows as Row[]; command = body.command }
      else if (body && typeof body === 'object') objs = [body as Row]
      else objs = []
    }
    if (isDdl) this.schemaCache = null
    const cols = columnsFromObjects(objs)
    return { columns: cols, rows: objs.map((o) => cols.map((c) => o[c])), objects: objs, ms: Math.round(performance.now() - t0), command }
  }

  // ---------------- auth ----------------
  async authUsers(page = 1, perPage = 50): Promise<AuthUser[]> {
    const body = await this.json<any>(`/auth/v1/admin/users?page=${page}&per_page=${perPage}`)
    const list = Array.isArray(body) ? body : body?.users || []
    return list.map((u: any) => ({
      id: u.id, email: u.email, phone: u.phone, role: u.role, created_at: u.created_at,
      last_sign_in_at: u.last_sign_in_at, email_confirmed_at: u.email_confirmed_at,
      banned_until: u.banned_until, raw: u,
    }))
  }

  async createUser(input: { email: string; password?: string; email_confirm?: boolean; phone?: string }): Promise<AuthUser> {
    const body = await this.json<any>('/auth/v1/admin/users', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
    })
    return { id: body.id, email: body.email, phone: body.phone, role: body.role, created_at: body.created_at, raw: body }
  }

  async updateUser(id: string, patch: Row): Promise<void> {
    await this.json(`/auth/v1/admin/users/${enc(id)}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch),
    })
  }

  async deleteUser(id: string): Promise<void> {
    await this.json(`/auth/v1/admin/users/${enc(id)}`, { method: 'DELETE' })
  }

  // ---------------- storage ----------------
  async buckets(): Promise<Bucket[]> {
    const body = await this.json<any>('/storage/v1/bucket')
    return (Array.isArray(body) ? body : []).map((b: any) => ({ id: b.id || b.name, name: b.name, public: !!b.public, created_at: b.created_at, file_size_limit: b.file_size_limit, raw: b }))
  }

  async createBucket(name: string, isPublic: boolean): Promise<void> {
    await this.json('/storage/v1/bucket', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, id: name, public: isPublic }),
    })
  }

  async deleteBucket(name: string): Promise<void> {
    await this.json(`/storage/v1/bucket/${enc(name)}`, { method: 'DELETE' })
  }

  async listObjects(bucket: string, prefix = ''): Promise<StorageObject[]> {
    const body = await this.json<any>(`/storage/v1/object/list/${enc(bucket)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefix, limit: 200, offset: 0, sortBy: { column: 'name', order: 'asc' } }),
    })
    return (Array.isArray(body) ? body : []).map((o: any) => ({
      name: o.name, id: o.id, updated_at: o.updated_at,
      size: o.metadata?.size ?? null, mimetype: o.metadata?.mimetype ?? null,
      isFolder: !o.id && !o.metadata,
    }))
  }

  async upload(bucket: string, path: string, file: File | Blob): Promise<void> {
    const res = await this.raw(`/storage/v1/object/${enc(bucket)}/${path.split('/').map(enc).join('/')}`, {
      method: 'POST',
      headers: { 'x-upsert': 'true', 'Content-Type': (file as File).type || 'application/octet-stream', 'cache-control': '3600' },
      body: file,
    })
    if (!res.ok) {
      const t = await res.text()
      let b: unknown = t; try { b = JSON.parse(t) } catch { /* text */ }
      throw new ApiError(joinErr(b).message || `Upload failed (${res.status})`, res.status)
    }
  }

  async removeObjects(bucket: string, paths: string[]): Promise<void> {
    await this.json(`/storage/v1/object/${enc(bucket)}`, {
      method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: paths }),
    })
  }

  async signedUrl(bucket: string, path: string, expires = 3600): Promise<string> {
    const body = await this.json<any>(`/storage/v1/object/sign/${enc(bucket)}/${path.split('/').map(enc).join('/')}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: expires }),
    })
    const rel = body.signedURL || body.signedUrl || ''
    return rel.startsWith('http') ? rel : `${this.base}/storage/v1${rel}`
  }

  publicUrl(bucket: string, path: string): string {
    return `${this.base}/storage/v1/object/public/${enc(bucket)}/${path.split('/').map(enc).join('/')}`
  }

  // ---------------- functions ----------------
  projectRef(): string {
    try {
      const host = new URL(this.base).hostname
      return host.endsWith('.supabase.co') ? host.split('.')[0] : host.split('.')[0]
    } catch { return '' }
  }

  async managementFunctions(): Promise<FunctionItem[]> {
    if (!this.project.managementToken) return []
    const ref = this.projectRef()
    const res = await fetch(`https://api.supabase.com/v1/projects/${enc(ref)}/functions`, {
      headers: { Authorization: `Bearer ${this.project.managementToken}` },
    })
    const text = await res.text()
    let body: any = null
    try { body = text ? JSON.parse(text) : null } catch { body = text }
    if (!res.ok) throw new ApiError(joinErr(body).message || `Management API ${res.status}`, res.status)
    return (Array.isArray(body) ? body : []).map((f: any) => ({ name: f.slug || f.name, source: 'management' as const, verifyJwt: f.verify_jwt, updated_at: f.updated_at }))
  }

  async invokeFunction(name: string, payload: unknown): Promise<{ status: number; ms: number; body: unknown }> {
    const t0 = performance.now()
    const res = await fetch(`${this.base}/functions/v1/${enc(name)}`, {
      method: 'POST',
      headers: { ...this.headers({ 'Content-Type': 'application/json' }) },
      body: typeof payload === 'string' ? payload : JSON.stringify(payload ?? {}),
    })
    const text = await res.text()
    let body: unknown = text
    try { body = text ? JSON.parse(text) : null } catch { /* keep text */ }
    return { status: res.status, ms: Math.round(performance.now() - t0), body }
  }
}

export function guessPk(table: string, columns: Column[]): string | null {
  const names = columns.map((c) => c.name)
  if (names.includes('id')) return 'id'
  const singular = table.replace(/ies$/, 'y').replace(/s$/, '')
  for (const cand of [`${table}_id`, `${singular}_id`, 'uuid', 'key', 'pk']) {
    if (names.includes(cand)) return cand
  }
  const uuidCol = columns.find((c) => c.format === 'uuid')
  return uuidCol ? uuidCol.name : null
}

export function formatCell(v: unknown): { text: string; kind: 'null' | 'json' | 'num' | 'text' } {
  if (v === null || v === undefined) return { text: 'null', kind: 'null' }
  if (typeof v === 'number') return { text: String(v), kind: 'num' }
  if (typeof v === 'boolean') return { text: String(v), kind: 'num' }
  if (typeof v === 'object') return { text: JSON.stringify(v), kind: 'json' }
  return { text: String(v), kind: 'text' }
}

export function toCsv(columns: string[], rows: unknown[][]): string {
  const esc = (v: unknown) => {
    if (v === null || v === undefined) return ''
    const s = typeof v === 'object' ? JSON.stringify(v) : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [columns.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n')
}

export function downloadText(filename: string, text: string, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob([text], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}
