import type { AiConfig, Lang, TableInfo } from './types'

export interface SqlPlan {
  sql: string
  explanation: string
  source: 'model' | 'local'
  destructive: boolean
  warnings: string[]
}

const AR_TABLES: Record<string, string> = {
  عملاء: 'customers', عميل: 'customers', 'العملاء': 'customers',
  موظفين: 'employees', موظف: 'employees', 'الموظفين': 'employees',
  منتجات: 'products', منتج: 'products', 'المنتجات': 'products',
  طلبات: 'orders', طلب: 'orders', 'الطلبات': 'orders',
  فواتير: 'invoices', فاتورة: 'invoices', 'الفواتير': 'invoices',
  مرضى: 'patients', مريض: 'patients', 'المرضى': 'patients',
  طلاب: 'students', طالب: 'students', 'الطلاب': 'students',
  مستخدمين: 'users', مستخدم: 'users', 'المستخدمين': 'users',
  مهام: 'tasks', مهمة: 'tasks', 'المهام': 'tasks',
  أقسام: 'departments', قسم: 'departments',
  موردين: 'suppliers', مورد: 'suppliers',
  حجوزات: 'bookings', حجز: 'bookings',
  اشتراكات: 'subscriptions', اشتراك: 'subscriptions',
  تعليقات: 'comments', تعليق: 'comments',
  مقالات: 'posts', مقال: 'posts',
  أطباء: 'doctors', طبيب: 'doctors',
  سيارات: 'vehicles', سيارة: 'vehicles',
  مصاريف: 'expenses', مصروف: 'expenses',
  رواتب: 'salaries', راتب: 'salaries',
  أوردرات: 'orders', أوردر: 'orders', اوردرات: 'orders',
  رسائل: 'messages', رسالة: 'messages',
  إشعارات: 'notifications', اشعارات: 'notifications',
  ملفات: 'files', ملف: 'files',
}

const COLUMN_HINTS: { re: RegExp; name: string; type: string }[] = [
  { re: /(ايميل|إيميل|بريد|email)/i, name: 'email', type: 'text' },
  { re: /(رقم\s*الموبايل|تليفون|هاتف|موبايل|جوال|phone|mobile)/i, name: 'phone', type: 'text' },
  { re: /(اسم|الاسم|name)/i, name: 'name', type: 'text' },
  { re: /(سعر|price)/i, name: 'price', type: 'numeric(12,2)' },
  { re: /(مبلغ|amount|قيمة)/i, name: 'amount', type: 'numeric(12,2)' },
  { re: /(تاريخ|date)/i, name: 'created_at', type: 'timestamptz default now()' },
  { re: /(ملاحظ|notes?|comment)/i, name: 'notes', type: 'text' },
  { re: /(عمر|سن|age)/i, name: 'age', type: 'int' },
  { re: /(حالة|status)/i, name: 'status', type: 'text' },
  { re: /(عنوان|address)/i, name: 'address', type: 'text' },
  { re: /(صورة|image|photo)/i, name: 'image_url', type: 'text' },
  { re: /(كمية|quantity|qty)/i, name: 'quantity', type: 'int' },
  { re: /(مدينة|city)/i, name: 'city', type: 'text' },
  { re: /(وصف|description)/i, name: 'description', type: 'text' },
  { re: /(كود|code)/i, name: 'code', type: 'text' },
]

function normTable(word: string): string | null {
  const w = word.replace(/[^\u0621-\u064Aa-zA-Z0-9_]/g, '')
  if (!w) return null
  if (/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(w)) return w.toLowerCase()
  if (AR_TABLES[w]) return AR_TABLES[w]
  const stripped = w.replace(/^ال/, '')
  if (AR_TABLES[stripped]) return AR_TABLES[stripped]
  for (const k of Object.keys(AR_TABLES)) {
    if (k.replace(/^ال/, '') === stripped.replace(/ة$/, 'ه')) return AR_TABLES[k]
  }
  return null
}

function pickTable(prompt: string, tables: TableInfo[]): { table?: string; schema?: string } {
  const lower = prompt.toLowerCase()
  for (const t of tables) {
    if (new RegExp(`(^|[^a-z0-9_])${t.name.toLowerCase()}([^a-z0-9_]|$)`).test(lower)) return { table: t.name, schema: t.schema }
  }
  const words = prompt.split(/[\s،,.:;()"'\-]+/)
  for (const w of words) {
    const mapped = normTable(w)
    if (mapped && tables.some((t) => t.name === mapped)) return { table: mapped, schema: 'public' }
  }
  return {}
}

export function schemaSummary(tables: TableInfo[], max = 40): string {
  return tables.slice(0, max).map((t) => `${t.schema}.${t.name}(${t.columns.map((c) => c.name).join(', ')})`).join('\n')
}

export async function aiComplete(cfg: AiConfig, messages: { role: string; content: string }[], maxTokens = 900): Promise<string> {
  const base = cfg.baseUrl.trim().replace(/\/+$/, '')
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}) },
    body: JSON.stringify({ model: cfg.model, messages, temperature: cfg.temperature ?? 0.2, max_tokens: maxTokens }),
  })
  const text = await res.text()
  let body: any = null
  try { body = text ? JSON.parse(text) : null } catch { body = text }
  if (!res.ok) {
    const msg = body?.error?.message || (typeof body === 'string' ? body.slice(0, 300) : `HTTP ${res.status}`)
    throw new Error(`AI provider error: ${msg}`)
  }
  const content = body?.choices?.[0]?.message?.content
  if (!content) throw new Error('AI provider returned an empty answer')
  return String(content)
}

function extractJson(text: string): any | null {
  const cleaned = text.replace(/```json/gi, '```').replace(/```/g, '')
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) return null
  try { return JSON.parse(cleaned.slice(start, end + 1)) } catch { return null }
}

/** Ask the model for one SQL statement + explanation. Never executes anything. */
export async function planSqlWithModel(prompt: string, tables: TableInfo[], cfg: AiConfig, lang: Lang): Promise<SqlPlan> {
  const sys = `You are the SQL assistant inside "Nitro Base", a console for a Supabase (PostgreSQL) project.
You translate a request into ONE runnable PostgreSQL statement (or a short transaction of statements) for this schema.
Rules:
- Use only tables/columns that exist, unless the user explicitly asks to create something new.
- Prefer explicit column lists over SELECT * when the user names columns.
- Always add LIMIT 200 to plain SELECTs on existing tables unless the user asks for aggregates.
- Quote identifiers only when needed. Never use destructive statements unless the user clearly asked for them.
- Answer with STRICT JSON: {"sql": "...", "explanation": "<one or two sentences in ${lang === 'ar' ? 'Egyptian Arabic' : 'English'}>", "warnings": ["..."]}
- "warnings" lists risks (destructive statement, missing WHERE, big scan). Empty array when none.
Schema (schema.table(columns)):
${schemaSummary(tables) || '(schema not loaded)'}`
  const out = await aiComplete(cfg, [
    { role: 'system', content: sys },
    { role: 'user', content: prompt },
  ])
  const parsed = extractJson(out)
  const sql = (parsed?.sql || '').toString().trim()
  if (!sql) throw new Error('The model did not return SQL. Try rephrasing.')
  const warnings: string[] = Array.isArray(parsed?.warnings) ? parsed.warnings.map(String) : []
  const destructive = /^\s*(delete|drop|truncate|alter|update)\b/i.test(sql) || /\bdrop\s+table\b/i.test(sql)
  return {
    sql: sql.replace(/;\s*$/, ''),
    explanation: (parsed?.explanation || '').toString().trim(),
    source: 'model',
    destructive,
    warnings,
  }
}

/** Offline planner: pattern based, no network. Good enough for the common asks. */
export function planSqlLocally(prompt: string, tables: TableInfo[], lang: Lang): SqlPlan {
  const ar = lang === 'ar'
  const p = prompt.trim()
  const warnings: string[] = []
  const known = pickTable(p, tables)

  const wantsCreate = /(اعمل|أنشئ|انشئ|سوي|سوّي|ضيف|create|make|add)\s*(جدول|table)/i.test(p) || /^create\s+table/i.test(p)
  if (wantsCreate) {
    const words = p.split(/[\s،,.:;()"'\-]+/)
    let name = ''
    for (let i = 0; i < words.length; i++) {
      if (/^(جدول|table)$/i.test(words[i])) {
        const cand = words[i + 1] || ''
        const mapped = normTable(cand.replace(/^(لل|ل)/, ''))
        if (mapped) { name = mapped; break }
      }
    }
    if (!name) {
      for (const w of words) {
        const mapped = normTable(w.replace(/^(لل|ل)/, ''))
        if (mapped && !COLUMN_HINTS.some((h) => h.re.test(w))) { name = mapped; break }
      }
    }
    if (!name) name = 'new_table'
    const cols: { name: string; type: string }[] = []
    for (const h of COLUMN_HINTS) {
      if (h.name === 'created_at') continue // added automatically below
      if (h.re.test(p) && !cols.some((c) => c.name === h.name)) cols.push({ name: h.name, type: h.type })
    }
    const lines = ['  id uuid primary key default gen_random_uuid()', ...cols.map((c) => `  ${c.name} ${c.type}`), '  created_at timestamptz not null default now()']
    const sql = `create table if not exists public.${name} (\n${lines.join(',\n')}\n);`
    return {
      sql,
      explanation: ar
        ? `هعمل جدول ${name} بالأعمدة اللي طلبتها، ومعاه id و created_at تلقائي.`
        : `Creates table ${name} with the columns you asked for, plus an id and created_at.`,
      source: 'local', destructive: false, warnings,
    }
  }

  const wantsCount = /(كام|كم|عدد|count|how many)/i.test(p)
  const wantsDelete = /(امسح|احذف|delete|remove|drop)/i.test(p)
  const wantsAlter = /(زود|ضيف|add)\s*(عمود|column)/i.test(p)

  if (wantsAlter && known.table) {
    const h = COLUMN_HINTS.find((x) => x.re.test(p))
    const col = h?.name || 'new_column'
    const type = h?.type || 'text'
    return {
      sql: `alter table public.${known.table} add column if not exists ${col} ${type};`,
      explanation: ar ? `هزود عمود ${col} على جدول ${known.table}.` : `Adds column ${col} to ${known.table}.`,
      source: 'local', destructive: false, warnings,
    }
  }

  if (known.table) {
    if (wantsDelete) {
      warnings.push(ar ? 'ده هيمسح صفوف فعلاً. راجعه قبل التشغيل.' : 'This deletes rows. Review before running.')
      return {
        sql: `delete from public.${known.table} where id = 'PUT-ID-HERE';`,
        explanation: ar ? `هحذف من ${known.table} بالشرط اللي تحدده. غيّر الشرط قبل التشغيل.` : `Deletes from ${known.table} by the condition you set. Replace the placeholder first.`,
        source: 'local', destructive: true, warnings,
      }
    }
    if (wantsCount) {
      return {
        sql: `select count(*)::int as total from public.${known.table};`,
        explanation: ar ? `بعد صفوف جدول ${known.table}.` : `Counts the rows in ${known.table}.`,
        source: 'local', destructive: false, warnings,
      }
    }
    const t = tables.find((x) => x.name === known.table)
    const cols = (t?.columns || []).filter((c) => !['password', 'encrypted_password'].includes(c.name)).slice(0, 8).map((c) => c.name)
    const select = cols.length ? cols.join(', ') : '*'
    return {
      sql: `select ${select}\nfrom public.${known.table}\norder by 1 desc\nlimit 100;`,
      explanation: ar ? `هجيب أول ١٠٠ صف من ${known.table}.` : `Reads the first 100 rows of ${known.table}.`,
      source: 'local', destructive: false, warnings,
    }
  }

  if (!tables.length) {
    throw new Error(ar ? 'لسه مفيش جداول مقروءة. اوصل بالمشروع الأول أو حدّث الـschema.' : 'No tables loaded yet. Connect a project or refresh the schema.')
  }

  return {
    sql: `select table_name, column_name, data_type\nfrom information_schema.columns\nwhere table_schema = 'public'\norder by table_name, ordinal_position\nlimit 200;`,
    explanation: ar
      ? 'الترجمة الأوفلاين مش عارفة تحدد الجدول. دي استعلام بيوريك كل الأعمدة، أو فعّل موديل AI من الإعدادات.'
      : 'The offline planner could not pick a table. This query lists every column instead. Or enable an AI model in Settings.',
    source: 'local', destructive: false,
    warnings: [ar ? 'دي نتيجة احتياطية مش SQL لطلبك.' : 'This is a fallback query, not your request.'],
  }
}

export async function planSql(prompt: string, tables: TableInfo[], cfg: AiConfig, lang: Lang): Promise<SqlPlan> {
  if (cfg.enabled && cfg.apiKey && cfg.model) {
    try {
      return await planSqlWithModel(prompt, tables, cfg, lang)
    } catch (e) {
      const local = planSqlLocally(prompt, tables, lang)
      local.warnings = [`${(e as Error).message}`, ...local.warnings]
      return local
    }
  }
  return planSqlLocally(prompt, tables, lang)
}

export function schemaText(tables: TableInfo[]): string {
  return schemaSummary(tables, 200)
}
