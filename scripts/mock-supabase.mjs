// Minimal Supabase-compatible mock server for local testing of Nitro Base.
// Implements the REST (PostgREST subset), Auth admin, Storage and Functions endpoints
// the console talks to, plus a tiny SQL engine for exec_sql.
import http from 'node:http'
import { randomUUID } from 'node:crypto'

const PORT = Number(process.env.PORT || 54321)
const ANON = 'anon-key-test'
const SERVICE = 'service-role-test'

const db = {
  customers: {
    columns: [
      { name: 'id', type: 'string', format: 'uuid' },
      { name: 'name', type: 'string' },
      { name: 'email', type: 'string' },
      { name: 'phone', type: 'string' },
      { name: 'city', type: 'string' },
      { name: 'created_at', type: 'string', format: 'date-time' },
    ],
    rows: [],
  },
  orders: {
    columns: [
      { name: 'id', type: 'string', format: 'uuid' },
      { name: 'customer_id', type: 'string', format: 'uuid' },
      { name: 'total', type: 'number' },
      { name: 'status', type: 'string' },
      { name: 'created_at', type: 'string', format: 'date-time' },
    ],
    rows: [],
  },
  products: {
    columns: [
      { name: 'id', type: 'string', format: 'uuid' },
      { name: 'title', type: 'string' },
      { name: 'price', type: 'number' },
      { name: 'active', type: 'boolean' },
    ],
    rows: [],
  },
}

const seed = () => {
  const cities = ['القاهرة', 'الإسكندرية', 'المنصورة', 'طنطا', 'أسيوط']
  const names = ['أحمد سيد', 'منى إبراهيم', 'محمد جابر', 'سارة عادل', 'خالد فتحي', 'نور حسن', 'يوسف رمضان', 'هبة سمير']
  db.customers.rows = names.map((n, i) => ({
    id: randomUUID(),
    name: n,
    email: `user${i + 1}@example.com`,
    phone: `+2010${1000000 + i * 7919}`,
    city: cities[i % cities.length],
    created_at: new Date(Date.now() - i * 86400000 * 3).toISOString(),
  }))
  db.orders.rows = Array.from({ length: 14 }, (_, i) => ({
    id: randomUUID(),
    customer_id: db.customers.rows[i % db.customers.rows.length].id,
    total: Math.round((250 + i * 137.5) * 100) / 100,
    status: ['paid', 'pending', 'shipped', 'cancelled'][i % 4],
    created_at: new Date(Date.now() - i * 86400000).toISOString(),
  }))
  db.products.rows = ['لوحة مفاتيح ميكانيكية', 'ماوس لاسلكي', 'شاشة 27 بوصة', 'كرسي مكتب', 'سماعة'].map((t, i) => ({
    id: randomUUID(), title: t, price: 350 + i * 420, active: i % 3 !== 2,
  }))
}
seed()

const users = [
  { id: randomUUID(), email: 'owner@nitrobase.dev', created_at: new Date(Date.now() - 86400000 * 20).toISOString(), last_sign_in_at: new Date().toISOString(), email_confirmed_at: new Date().toISOString(), role: 'authenticated', aud: 'authenticated' },
  { id: randomUUID(), email: 'sara@example.com', created_at: new Date(Date.now() - 86400000 * 6).toISOString(), last_sign_in_at: new Date(Date.now() - 3600000).toISOString(), email_confirmed_at: new Date().toISOString(), role: 'authenticated', aud: 'authenticated' },
  { id: randomUUID(), email: 'omar@example.com', created_at: new Date(Date.now() - 86400000 * 2).toISOString(), last_sign_in_at: null, email_confirmed_at: null, role: 'authenticated', aud: 'authenticated' },
]

const buckets = [
  { id: 'avatars', name: 'avatars', public: true, created_at: new Date().toISOString(), file_size_limit: null },
  { id: 'documents', name: 'documents', public: false, created_at: new Date().toISOString(), file_size_limit: null },
]
const objects = new Map() // `${bucket}/${name}` -> {data: Buffer, type, updated_at}
objects.set('documents/report-q4.pdf', { data: Buffer.from('%PDF-1.4 mock'), type: 'application/pdf', updated_at: new Date().toISOString() })
objects.set('avatars/logo.png', { data: Buffer.from('89504e470d0a1a0a', 'hex'), type: 'image/png', updated_at: new Date().toISOString() })

// ---------------- tiny SQL ----------------
function splitSql(sql) {
  const out = []; let cur = ''; let inS = false
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i]
    if (c === "'" ) { inS = !inS; cur += c; continue }
    if (c === ';' && !inS) { if (cur.trim()) out.push(cur.trim()); cur = ''; continue }
    cur += c
  }
  if (cur.trim()) out.push(cur.trim())
  return out
}
const lit = (v) => {
  const s = v.trim()
  if (/^null$/i.test(s)) return null
  if (/^true$/i.test(s)) return true
  if (/^false$/i.test(s)) return false
  if (/^'.*'$/.test(s)) return s.slice(1, -1).replace(/''/g, "'")
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s)
  return s
}
function whereFilter(row, where) {
  if (!where) return true
  return where.split(/\s+and\s+/i).every((cond) => {
    const m = cond.trim().match(/^([\w.]+)\s*(=|!=|<>|>=|<=|>|<|ilike|like|is)\s*(.+)$/i)
    if (!m) return true
    const [, col, op, raw] = m
    const val = row[col]
    const target = lit(raw)
    switch (op.toLowerCase()) {
      case '=': return String(val) === String(target)
      case '!=': case '<>': return String(val) !== String(target)
      case '>': return Number(val) > Number(target)
      case '<': return Number(val) < Number(target)
      case '>=': return Number(val) >= Number(target)
      case '<=': return Number(val) <= Number(target)
      case 'is': return /null/i.test(raw) ? val === null || val === undefined : true
      case 'ilike': case 'like': return String(val ?? '').toLowerCase().includes(String(target).replace(/%/g, '').toLowerCase())
      default: return true
    }
  })
}
function runStatement(sql) {
  const s = sql.trim().replace(/--[^\n]*/g, ' ').trim()
  let m
  if ((m = s.match(/^create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?(\w+)\s*\(([\s\S]+)\)$/i))) {
    const name = m[1]
    if (!db[name]) {
      const cols = m[2].split(/,(?![^()]*\))/).map((def) => {
        const t = def.trim()
        const cname = t.split(/\s+/)[0]
        const type = /uuid/i.test(t) ? 'string' : /(int|numeric|decimal|real|double|serial)/i.test(t) ? 'number' : /bool/i.test(t) ? 'boolean' : /timestamp|date/i.test(t) ? 'string' : 'string'
        const format = /uuid/i.test(t) ? 'uuid' : /timestamp|date/i.test(t) ? 'date-time' : undefined
        return { name: cname, type, ...(format ? { format } : {}) }
      })
      db[name] = { columns: cols, rows: [] }
    }
    return [{ command: 'CREATE TABLE' }]
  }
  if ((m = s.match(/^alter\s+table\s+(?:public\.)?(\w+)\s+add\s+column\s+(?:if\s+not\s+exists\s+)?(\w+)\s+([\w()]+)/i))) {
    const [, table, col, type] = m
    if (db[table] && !db[table].columns.some((c) => c.name === col)) {
      db[table].columns.push({ name: col, type: /int|numeric|decimal/i.test(type) ? 'number' : /bool/i.test(type) ? 'boolean' : 'string' })
    }
    return [{ command: 'ALTER TABLE' }]
  }
  if ((m = s.match(/^insert\s+into\s+(?:public\.)?(\w+)\s*\(([^)]+)\)\s*values\s*\(([^)]+)\)/i))) {
    const [, table, colsRaw, valsRaw] = m
    const cols = colsRaw.split(',').map((c) => c.trim())
    const vals = valsRaw.split(',').map(lit)
    if (!db[table]) throw new Error(`relation "${table}" does not exist`)
    const row = {}
    for (const c of db[table].columns) row[c.name] = null
    cols.forEach((c, i) => { row[c] = vals[i] })
    if (!row.id) row.id = randomUUID()
    db[table].rows.push(row)
    return [{ command: 'INSERT 0 1' }]
  }
  if ((m = s.match(/^select\s+([\s\S]+?)\s+from\s+(?:public\.)?(\w+)([\s\S]*)$/i))) {
    const [, exprRaw, table, rest] = m
    if (!db[table]) throw new Error(`relation "${table}" does not exist`)
    const wm = rest.match(/where\s+([\s\S]+?)(?:\s+order\s+by|\s+limit|$)/i)
    const om = rest.match(/order\s+by\s+([\w.]+)(\s+desc|\s+asc)?/i)
    const lm = rest.match(/limit\s+(\d+)/i)
    let rows = db[table].rows.filter((r) => whereFilter(r, wm ? wm[1] : null))
    if (om) {
      const col = om[1]
      const dir = /desc/i.test(om[2] || '') ? -1 : 1
      rows = [...rows].sort((a, b) => (a[col] > b[col] ? dir : a[col] < b[col] ? -dir : 0))
    }
    if (lm) rows = rows.slice(0, Number(lm[1]))
    const exprs = exprRaw.split(',').map((e) => e.trim())
    if (exprs.length === 1 && exprs[0] === '*') return rows
    return rows.map((r) => {
      const out = {}
      for (const e of exprs) {
        const am = e.match(/^([\s\S]+?)\s+as\s+(\w+)$/i)
        const expr = am ? am[1].trim() : e
        const alias = am ? am[2] : expr.replace(/[^\w]/g, '')
        if (/^count\(\*\)/i.test(expr)) out[alias] = rows.length
        else out[alias] = r[expr.replace(/::.*$/, '').trim()]
      }
      return out
    })
  }
  if ((m = s.match(/^select\s+([\s\S]+)$/i)) && !/from/i.test(s)) {
    const exprs = m[1].split(',').map((e) => e.trim())
    const out = {}
    for (const e of exprs) {
      const am = e.match(/^([\s\S]+?)\s+as\s+(\w+)$/i)
      const expr = am ? am[1].trim() : e
      out[am ? am[2] : expr] = /^\d+$/.test(expr) ? Number(expr) : lit(expr)
    }
    return [out]
  }
  if ((m = s.match(/^delete\s+from\s+(?:public\.)?(\w+)([\s\S]*)$/i))) {
    const [, table, rest] = m
    if (!db[table]) throw new Error(`relation "${table}" does not exist`)
    const wm = rest.match(/where\s+([\s\S]+)$/i)
    const before = db[table].rows.length
    db[table].rows = db[table].rows.filter((r) => !whereFilter(r, wm ? wm[1] : null))
    return [{ command: `DELETE ${before - db[table].rows.length}` }]
  }
  if ((m = s.match(/^update\s+(?:public\.)?(\w+)\s+set\s+([\s\S]+)$/i))) {
    const [, table, rest] = m
    if (!db[table]) throw new Error(`relation "${table}" does not exist`)
    const wm = rest.match(/where\s+([\s\S]+)$/i)
    const setPart = rest.replace(/where[\s\S]*$/i, '')
    const pairs = setPart.split(',').map((p) => p.split('=').map((x) => x.trim()))
    let n = 0
    for (const r of db[table].rows) {
      if (whereFilter(r, wm ? wm[1] : null)) { for (const [k, v] of pairs) r[k] = lit(v); n++ }
    }
    return [{ command: `UPDATE ${n}` }]
  }
  throw new Error(`mock SQL engine does not understand: ${s.slice(0, 80)}`)
}
function execSql(query) {
  const stmts = splitSql(query)
  let out = []
  for (const st of stmts) out = runStatement(st)
  return out
}

// ---------------- helpers ----------------
const json = (res, code, body, headers = {}) => {
  const payload = JSON.stringify(body)
  res.writeHead(code, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS',
    'Access-Control-Expose-Headers': 'content-range',
    ...headers,
  })
  res.end(payload)
}
const err = (res, code, message, extra = {}) => json(res, code, { message, code: extra.code || 'MOCK', details: extra.details || null, hint: extra.hint || null }, extra.headers)
const readBody = (req) => new Promise((resolve) => {
  const chunks = []
  req.on('data', (c) => chunks.push(c))
  req.on('end', () => resolve(Buffer.concat(chunks)))
})
const cmp = (v, op, target) => {
  const s = String(v ?? ''), t = String(target)
  switch (op) {
    case 'eq': return s === t
    case 'neq': return s !== t
    case 'gt': return Number(v) > Number(target)
    case 'lt': return Number(v) < Number(target)
    case 'gte': return Number(v) >= Number(target)
    case 'lte': return Number(v) <= Number(target)
    case 'like': return s.includes(t.replace(/%/g, ''))
    case 'ilike': return s.toLowerCase().includes(t.replace(/%/g, '').toLowerCase())
    case 'is': return /null/i.test(t) ? v === null || v === undefined : s === t
    case 'in': return t.replace(/[()"]/g, '').split(',').map((x) => x.trim()).includes(s)
    default: return true
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`)
  const p = url.pathname
  if (req.method === 'OPTIONS') return json(res, 204, {})

  const apikey = req.headers.apikey || (req.headers.authorization || '').replace('Bearer ', '')
  if (apikey !== ANON && apikey !== SERVICE) return err(res, 401, 'Invalid API key', { code: 'invalid_api_key' })

  // ---- REST ----
  if (p === '/rest/v1/' || p === '/rest/v1') {
    const definitions = {}
    for (const [name, t] of Object.entries(db)) {
      definitions[`public.${name}`] = {
        type: 'object',
        required: ['id'],
        properties: Object.fromEntries(t.columns.map((c) => [c.name, { type: c.type, ...(c.format ? { format: c.format } : {}) }])),
      }
    }
    const paths = {}
    for (const name of Object.keys(db)) paths[`/${name}`] = { get: {}, post: {} }
    paths['/rpc/exec_sql'] = { post: {} }
    paths['/rpc/get_user_stats'] = { post: {} }
    return json(res, 200, { swagger: '2.0', info: { title: 'mock' }, definitions, paths })
  }

  if (p === '/rest/v1/rpc/exec_sql' && req.method === 'POST') {
    const body = JSON.parse((await readBody(req)).toString() || '{}')
    try { return json(res, 200, execSql(body.query || '')) } catch (e) { return err(res, 400, e.message, { code: 'P0001' }) }
  }
  if (p === '/rest/v1/rpc/get_user_stats' && req.method === 'POST') {
    return json(res, 200, [{ total: db.customers.rows.length, orders: db.orders.rows.length }])
  }

  let m
  if ((m = p.match(/^\/rest\/v1\/(\w+)$/))) {
    const table = m[1]
    const t = db[table]
    if (!t) return err(res, 404, `relation "public.${table}" does not exist`, { code: '42P01' })
    const select = url.searchParams.get('select') || '*'
    const order = url.searchParams.get('order')
    const limit = url.searchParams.get('limit')
    const offset = url.searchParams.get('offset')
    const filters = []
    for (const [k, v] of url.searchParams.entries()) {
      if (['select', 'order', 'limit', 'offset'].includes(k)) continue
      const dot = v.indexOf('.')
      filters.push({ col: k, op: v.slice(0, dot), val: v.slice(dot + 1) })
    }
    if (req.method === 'GET') {
      let rows = t.rows.filter((r) => filters.every((f) => cmp(r[f.col], f.op, f.val)))
      if (order) {
        const [col, dir] = order.split('.')
        rows = [...rows].sort((a, b) => ((a[col] > b[col] ? 1 : a[col] < b[col] ? -1 : 0) * (dir === 'desc' ? -1 : 1)))
      }
      const total = rows.length
      const off = Number(offset || 0), lim = limit ? Number(limit) : total
      rows = rows.slice(off, off + lim)
      const cols = select === '*' ? null : select.split(',').map((c) => c.trim())
      const body = cols ? rows.map((r) => Object.fromEntries(cols.filter((c) => c in r).map((c) => [c, r[c]]))) : rows
      const rangeEnd = rows.length ? off + rows.length - 1 : 0
      return json(res, 200, body, { 'Content-Range': `${off}-${rangeEnd}/${total}` })
    }
    if (req.method === 'POST') {
      const body = JSON.parse((await readBody(req)).toString() || '[]')
      const list = Array.isArray(body) ? body : [body]
      const added = list.map((r) => {
        const row = {}
        for (const c of t.columns) row[c.name] = r[c.name] !== undefined ? r[c.name] : null
        if (!row.id) row.id = randomUUID()
        if (!row.created_at && t.columns.some((c) => c.name === 'created_at')) row.created_at = new Date().toISOString()
        t.rows.push(row)
        return row
      })
      return json(res, 201, added)
    }
    if (req.method === 'PATCH') {
      const patch = JSON.parse((await readBody(req)).toString() || '{}')
      const touched = []
      for (const r of t.rows) {
        if (filters.every((f) => cmp(r[f.col], f.op, f.val))) { Object.assign(r, patch); touched.push(r) }
      }
      return json(res, 200, touched)
    }
    if (req.method === 'DELETE') {
      const before = t.rows.length
      t.rows = t.rows.filter((r) => !filters.every((f) => cmp(r[f.col], f.op, f.val)))
      return json(res, 204, {}, { 'Content-Range': `*/${before - t.rows.length}` })
    }
  }

  // ---- Auth admin ----
  if (p === '/auth/v1/admin/users' && req.method === 'GET') {
    return json(res, 200, { users, aud: 'authenticated' })
  }
  if (p === '/auth/v1/admin/users' && req.method === 'POST') {
    const body = JSON.parse((await readBody(req)).toString() || '{}')
    const u = { id: randomUUID(), email: body.email, phone: body.phone || null, created_at: new Date().toISOString(), last_sign_in_at: null, email_confirmed_at: body.email_confirm ? new Date().toISOString() : null, role: 'authenticated', aud: 'authenticated' }
    users.unshift(u)
    return json(res, 200, u)
  }
  if ((m = p.match(/^\/auth\/v1\/admin\/users\/([\w-]+)$/))) {
    const id = m[1]
    const i = users.findIndex((u) => u.id === id)
    if (i === -1) return err(res, 404, 'User not found', { code: 'user_not_found' })
    if (req.method === 'PUT') {
      const patch = JSON.parse((await readBody(req)).toString() || '{}')
      if (patch.ban_duration) {
        users[i].banned_until = patch.ban_duration === 'none' ? null : new Date(Date.now() + 3600000).toISOString()
      }
      return json(res, 200, users[i])
    }
    if (req.method === 'DELETE') { users.splice(i, 1); return json(res, 200, {}) }
  }

  // ---- Storage ----
  if (p === '/storage/v1/bucket' && req.method === 'GET') return json(res, 200, buckets)
  if (p === '/storage/v1/bucket' && req.method === 'POST') {
    const body = JSON.parse((await readBody(req)).toString() || '{}')
    const b = { id: body.id || body.name, name: body.name, public: !!body.public, created_at: new Date().toISOString(), file_size_limit: null }
    buckets.push(b)
    return json(res, 200, b)
  }
  if ((m = p.match(/^\/storage\/v1\/bucket\/([\w-]+)$/)) && req.method === 'DELETE') {
    const i = buckets.findIndex((b) => b.name === m[1])
    if (i >= 0) buckets.splice(i, 1)
    return json(res, 200, {})
  }
  if ((m = p.match(/^\/storage\/v1\/object\/list\/([\w-]+)$/)) && req.method === 'POST') {
    const bucket = m[1]
    const prefix = (JSON.parse((await readBody(req)).toString() || '{}').prefix) || ''
    const out = [...objects.entries()]
      .filter(([k]) => k.startsWith(`${bucket}/`) && k.slice(bucket.length + 1).startsWith(prefix))
      .map(([k, v]) => ({ name: k.slice(bucket.length + 1), id: randomUUID(), updated_at: v.updated_at, metadata: { size: v.data.length, mimetype: v.type } }))
    return json(res, 200, out)
  }
  if ((m = p.match(/^\/storage\/v1\/object\/sign\/([\w-]+)\/(.+)$/)) && req.method === 'POST') {
    return json(res, 200, { signedURL: `/object/sign/${m[1]}/${m[2]}?token=mocktoken` })
  }
  if ((m = p.match(/^\/storage\/v1\/object\/([\w-]+)\/(.+)$/))) {
    const key = `${m[1]}/${decodeURIComponent(m[2])}`
    if (req.method === 'POST' || req.method === 'PUT') {
      const buf = await readBody(req)
      objects.set(key, { data: buf, type: req.headers['content-type'] || 'application/octet-stream', updated_at: new Date().toISOString() })
      return json(res, 200, { Key: key })
    }
    if (req.method === 'GET') {
      const o = objects.get(key)
      if (!o) return err(res, 404, 'Object not found', { code: 'not_found' })
      res.writeHead(200, { 'Content-Type': o.type, 'Access-Control-Allow-Origin': '*' })
      return res.end(o.data)
    }
    if (req.method === 'DELETE') {
      const body = JSON.parse((await readBody(req)).toString() || '{}')
      for (const prefix of body.prefixes || []) objects.delete(`${m[1]}/${prefix}`)
      return json(res, 200, [])
    }
  }

  // ---- Functions ----
  if ((m = p.match(/^\/functions\/v1\/([\w-]+)$/)) && req.method === 'POST') {
    const name = m[1]
    const body = (await readBody(req)).toString()
    if (name === 'boom') return json(res, 500, { error: 'function crashed' })
    return json(res, 200, { ok: true, function: name, received: body ? JSON.parse(body) : null, at: new Date().toISOString(), runtime: 'mock-edge' })
  }

  // ---- pg-meta ----
  if ((p === '/pg/query' || p === '/pg/') && req.method === 'POST') {
    const body = JSON.parse((await readBody(req)).toString() || '{}')
    try {
      const rows = execSql(body.query || '')
      return json(res, 200, [{ command: 'SELECT', rows, fields: rows[0] ? Object.keys(rows[0]).map((n) => ({ name: n })) : [] }])
    } catch (e) { return err(res, 400, e.message) }
  }

  return err(res, 404, `No route for ${req.method} ${p}`, { code: 'not_found' })
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`mock supabase on http://127.0.0.1:${PORT}  anon=${ANON} service=${SERVICE}`)
})
