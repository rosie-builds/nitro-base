// End-to-end click-through of Nitro Base against the local Supabase mock.
import puppeteer from 'puppeteer-core'
import fs from 'node:fs'

const BASE = process.env.BASE || 'http://127.0.0.1:4173'
const SHOTS = 'docs/screens'
const problems = []
const steps = []

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: 'new',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--force-device-scale-factor=1', '--lang=ar-EG'],
  defaultViewport: { width: 1440, height: 900 },
})
const page = await browser.newPage()
page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text().slice(0, 300)}`) })
page.on('pageerror', (e) => problems.push(`pageerror: ${String(e).slice(0, 300)}`))
page.on('requestfailed', (r) => {
  const u = r.url()
  if (u.startsWith(BASE) || u.includes('127.0.0.1:54321')) problems.push(`reqfail: ${u} ${r.failure()?.errorText}`)
})

const shot = async (name, full = false) => {
  await sleep(280)
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: full })
  steps.push(name)
}
const setVal = async (sel, val) => {
  await page.waitForSelector(sel, { timeout: 8000 })
  await page.$eval(sel, (el, v) => {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  }, val)
}
const click = async (sel) => {
  await page.waitForSelector(sel, { visible: true, timeout: 8000 })
  await page.click(sel)
}
const waitText = async (sel, text, timeout = 12000) => {
  await page.waitForFunction((s, t) => {
    const el = document.querySelector(s)
    return el && el.textContent && el.textContent.includes(t)
  }, { timeout }, sel, text)
}
const nav = async (id) => {
  await click(`[data-nav="${id}"]`)
  await sleep(600)
}

try {
  await page.goto(BASE, { waitUntil: 'networkidle2' })
  await page.waitForSelector('[data-testid="connect-url"]', { timeout: 15000 })

  // ---- connect ----
  await setVal('[data-testid="connect-name"]', 'سيرفر الشركة')
  await setVal('[data-testid="connect-url"]', 'http://127.0.0.1:54321')
  await setVal('[data-testid="connect-anon"]', 'anon-key-test')
  await setVal('[data-testid="connect-service"]', 'service-role-test')
  await shot('00-connect', true)
  await click('[data-testid="connect-test"]')
  await page.waitForSelector('.ok-box', { timeout: 12000 })
  await shot('01-connect-ok', true)
  await click('[data-testid="connect-go"]')
  await page.waitForSelector('[data-nav="overview"]', { timeout: 12000 })
  await sleep(2200)
  await shot('02-overview')

  // ---- tables ----
  await nav('tables')
  await click('[data-table="customers"]')
  await page.waitForSelector('.dtable tbody tr td .cell', { timeout: 10000 })
  await shot('03-tables')

  await page.click('.dtable tbody tr')
  await page.waitForSelector('[data-field="city"]', { timeout: 8000 })
  await shot('04-row-editor')
  await setVal('[data-field="city"]', 'الجيزة')
  await click('[data-testid="row-save"]')
  await page.waitForSelector('.toast', { timeout: 10000 })
  await sleep(900)
  await shot('05-row-saved')

  await click('[data-testid="new-row"]')
  await page.waitForSelector('[data-field="name"]', { timeout: 8000 })
  await setVal('[data-field="name"]', 'عميل جديد من التجربة')
  await setVal('[data-field="email"]', 'new.customer@example.com')
  await setVal('[data-field="city"]', 'أسوان')
  await shot('06-new-row')
  await click('[data-testid="row-save"]')
  await sleep(1200)
  await shot('07-after-insert')

  // ---- sql ----
  await nav('sql')
  await setVal('[data-testid="sql-input"]', 'select name, email, city, created_at\nfrom public.customers\norder by created_at desc\nlimit 10;')
  await click('[data-testid="sql-run"]')
  await page.waitForSelector('.dtable tbody tr td .cell', { timeout: 12000 })
  await shot('08-sql-results')

  await setVal('[data-testid="sql-input"]', 'select status, count(*)::int as total, sum(total)::numeric as revenue\nfrom public.orders\ngroup by status\norder by total desc;')
  await click('[data-testid="sql-run"]')
  await sleep(1200)
  await shot('09-sql-aggregate')

  // ---- ai ----
  await nav('ai')
  await setVal('[data-testid="ai-input"]', 'اعمل جدول للفواتير فيه عمود مبلغ وتاريخ وملاحظات')
  await click('[data-testid="ai-send"]')
  await page.waitForSelector('.sql-preview', { timeout: 15000 })
  await shot('10-ai-plan')
  await click('[data-testid="ai-run"]')
  await sleep(1800)
  await shot('11-ai-ran')

  // new table should now exist in the schema
  await nav('overview')
  await sleep(1500)
  await click('[data-nav="tables"]')
  await sleep(800)
  const hasInvoices = await page.$('[data-table="invoices"]')
  if (!hasInvoices) problems.push('AI-created table "invoices" is not in the table list')
  await shot('12-tables-after-ai')

  // ---- auth ----
  await nav('auth')
  await page.waitForSelector('.dtable tbody tr', { timeout: 10000 })
  await shot('13-auth')
  await click('[data-testid="auth-new"]')
  await setVal('[data-testid="auth-email"]', 'tester@nitrobase.dev')
  await shot('14-auth-new-user')
  await click('[data-testid="auth-create"]')
  await sleep(1500)
  await shot('15-auth-created')

  // ---- storage ----
  await nav('storage')
  await page.waitForSelector('.dtable', { timeout: 10000 })
  await shot('16-storage')
  fs.writeFileSync('/tmp/nitro-upload.txt', 'hello from nitro base upload test')
  const input = await page.$('[data-testid="st-file"]')
  await input.uploadFile('/tmp/nitro-upload.txt')
  await sleep(1800)
  await shot('17-storage-uploaded')

  // ---- functions ----
  await nav('functions')
  await sleep(600)
  await click('[data-testid="fn-add"]')
  await setVal('[data-testid="fn-name"]', 'hello')
  await click('[data-testid="fn-name-save"]')
  await sleep(800)
  await click('[data-fn="hello"]')
  await click('[data-testid="fn-invoke"]')
  await page.waitForSelector('.sql-preview', { timeout: 10000 })
  await shot('18-functions-invoke')

  // ---- watchers ----
  await nav('watchers')
  await click('[data-testid="wt-new"]')
  await setVal('[data-testid="wt-name"]', 'عدد العملاء')
  await click('[data-testid="wt-save"]')
  await sleep(700)
  await page.evaluate(() => {
    const row = document.querySelector('.list-row')
    const btn = [...row.querySelectorAll('button')].find((b) => b.textContent.includes('افحص'))
    btn?.click()
  })
  await sleep(1800)
  await shot('19-watchers')

  // ---- notifications ----
  await nav('notifications')
  await sleep(600)
  await shot('20-notifications')

  // ---- guide ----
  await nav('guide')
  await shot('21-guide')
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('.pill')].find((x) => x.textContent.includes('السيرفر'))
    b?.click()
  })
  await sleep(500)
  await shot('22-guide-server')

  // ---- settings + english ----
  await nav('settings')
  await shot('23-settings')
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('.pill')].find((x) => x.textContent === 'English')
    b?.click()
  })
  await sleep(900)
  await shot('24-settings-english')
  const dir = await page.evaluate(() => document.documentElement.dir)
  if (dir !== 'ltr') problems.push(`dir after switching to English is "${dir}"`)
  await nav('overview')
  await sleep(1600)
  await shot('25-overview-english')

  // ---- mobile / RTL check ----
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('.pill')].find((x) => x.textContent === 'عربي')
    b?.click()
  })
  await page.setViewport({ width: 430, height: 900, deviceScaleFactor: 2 })
  await sleep(900)
  await shot('26-mobile-ar')
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 })

  // ---- PWA checks ----
  const pwa = await page.evaluate(async () => {
    const m = await fetch('./manifest.webmanifest').then((r) => (r.ok ? r.json() : null)).catch(() => null)
    const regs = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistrations() : []
    return { manifestName: m?.name || null, icons: m?.icons?.length || 0, sw: regs.length }
  })
  if (!pwa.manifestName) problems.push('manifest.webmanifest did not load')
  if (!pwa.icons) problems.push('manifest has no icons')
  if (!pwa.sw) problems.push('service worker did not register')

  console.log(JSON.stringify({ steps, problems, pwa }, null, 2))
} catch (e) {
  problems.push(`FAILED: ${e.message}`)
  await page.screenshot({ path: `${SHOTS}/99-failure.png`, fullPage: true }).catch(() => {})
  console.log(JSON.stringify({ steps, problems }, null, 2))
  process.exitCode = 1
} finally {
  await browser.close()
}
if (problems.length) process.exitCode = 1
