import React, { useState } from 'react'
import { useApp } from '../lib/store'
import { HELPER_SQL } from '../lib/sqlHelper'
import { CopyBtn, Icon } from '../components/ui'

interface Block { h?: string; p?: string; code?: string; list?: string[] }

export function Guide() {
  const { t, lang, project } = useApp()
  const ar = lang === 'ar'
  const [tab, setTab] = useState<'start' | 'server' | 'sql' | 'pwa' | 'keys'>('start')

  const content: Record<string, { title: string; blocks: Block[] }> = {
    start: {
      title: t('gd.tab.start'),
      blocks: ar ? [
        { h: '١. اوصل المشروع', p: 'من شاشة الإعدادات ضيف رابط المشروع (https://xxxx.supabase.co) والمفتاح العام. لو عايز تشوف المستخدمين وتعدّل الصفوف، ضيف كمان مفتاح service_role. المفاتيح بتتخزن على جهازك بس.' },
        { h: '٢. الشاشات', list: ['نظرة عامة: كل الجداول وأعداد الصفوف وحالة الاتصال.', 'الجداول: تصفح وفلتر وعدّل وضيف صفوف، وتصدير CSV.', 'محرر SQL: أي استعلام على قاعدة البيانات، مع سجل واستعلامات محفوظة.', 'المستخدمين: قائمة الحسابات، إنشاء، حظر، حذف.', 'الملفات: الباكيتات، رفع وتنزيل ولينك مؤقت.', 'الدوال: Edge Functions ودوال RPC.', 'المساعد الذكي: تكتب طلبك بالكلام فيطلع SQL قبل التنفيذ.', 'المراقبة: استعلام بيتكرر وبيعملك إشعار لما النتيجة تتغير.'] },
        { h: '٣. أول حاجة تعملها', p: 'شغّل سطر إعداد الـSQL (تاب "إعداد SQL") عشان محرر SQL يشتغل. لو نزّلت السيرفر بالسكريبت اللي معانا، ده متعمل أوتوماتيك.' },
      ] : [
        { h: '1. Connect your project', p: 'In Settings add your project URL (https://xxxx.supabase.co) and the anon key. Add the service_role key too if you want user management and row editing. Keys are stored on this device only.' },
        { h: '2. The screens', list: ['Overview: every table, row counts and connection health.', 'Tables: browse, filter, edit and insert rows, export CSV.', 'SQL editor: any query, with history and saved queries.', 'Auth users: list, create, ban, delete accounts.', 'Storage: buckets, upload, download, signed links.', 'Functions: Edge Functions and RPC functions.', 'AI assistant: describe it in words, get SQL before anything runs.', 'Watchers: a repeating query that notifies you when the result changes.'] },
        { h: '3. Do this first', p: 'Run the SQL setup (the "SQL setup" tab) so the SQL editor works. The install script does it for you on a self-hosted server.' },
      ],
    },
    server: {
      title: t('gd.tab.server'),
      blocks: ar ? [
        { h: 'محتوى الحزمة', p: 'مجلد supabase-selfhost فيه: docker-compose.yml كامل لـSupabase self-hosted، ملف .env بمفاتيح مولّدة، سكريبت install.sh بينصّب على VPS نظيف، وسكريبت generate-keys.sh.' },
        { h: 'خطوات التنصيب', code: '# على السيرفر (Ubuntu 22.04/24.04)\nsudo apt update && sudo apt install -y docker.io docker-compose-plugin git\nsudo bash supabase-selfhost/install.sh' },
        { h: 'إيه اللي السكريبت بيعمله', list: ['بيتأكد من Docker ويفتح البورتات.', 'بيولّد JWT secret ومفاتيح anon و service_role.', 'بيشغّل كل حاويات Supabase (db, auth, rest, storage, realtime, functions, studio, kong).', 'بيشغّل سطر exec_sql اللي محرر SQL محتاجه.', 'بيطبع رابط الـAPI والمفاتيح في الآخر.'] },
        { h: 'بعد التنصيب', p: 'افتح البرنامج، حط رابط السيرفر (http://IP:8000 أو https://api.دومينك) ومفتاح service_role اللي طبعه السكريبت. للدومين وHTTPS استخدم Caddy أو Nginx، والمثال موجود في README.' },
        { h: 'مهم', p: 'شغّل السيرفر بـ 2 جيجا رام على الأقل، و 4 جيجا مريحة. البورت 8000 للـAPI و 8001 لـStudio. غيّر أي باسورد افتراضي قبل ما تفتح السيرفر للإنترنت.' },
      ] : [
        { h: 'What is in the kit', p: 'The supabase-selfhost folder has a full docker-compose.yml for self-hosted Supabase, an .env with generated keys, install.sh for a clean VPS, and generate-keys.sh.' },
        { h: 'Install steps', code: '# on the server (Ubuntu 22.04/24.04)\nsudo apt update && sudo apt install -y docker.io docker-compose-plugin git\nsudo bash supabase-selfhost/install.sh' },
        { h: 'What the script does', list: ['Checks Docker and opens the ports.', 'Generates the JWT secret plus anon and service_role keys.', 'Starts every Supabase container (db, auth, rest, storage, realtime, functions, studio, kong).', 'Installs the exec_sql function the SQL editor needs.', 'Prints the API URL and keys at the end.'] },
        { h: 'After install', p: 'Open the app, enter the server URL (http://IP:8000 or https://api.yourdomain) and the service_role key the script printed. For a domain and HTTPS use Caddy or Nginx; the example is in the README.' },
        { h: 'Notes', p: 'Run it on at least 2 GB RAM, 4 GB is comfortable. Port 8000 is the API and 8001 is Studio. Change every default password before exposing it to the internet.' },
      ],
    },
    sql: {
      title: t('gd.tab.sql'),
      blocks: ar ? [
        { h: 'ليه محتاج إعداد', p: 'PostgREST (اللي بيشغّل REST API في Supabase) مش بينفّذ SQL حر. الكونسول بينفّذه عن طريق دالة صغيرة اسمها exec_sql بتاخد نص وترجّع JSON. الدالة بتتثبت مرة واحدة.' },
        { h: 'طريقة ١: الدالة (الأنضف)', p: 'انسخ الـSQL ده وشغّله في SQL Editor بتاع Supabase، أو خلي install.sh يعمله لك.', code: HELPER_SQL },
        { h: 'طريقة ٢: pg-meta', p: 'في التنصيب الذاتي فيه خدمة pg-meta بتقبل POST على /pg/query. حط رابطها في الإعدادات (مثلاً https://api.دومينك/pg) والكونسول هيستخدمها بدل الدالة. الطريقة دي مش متاحة على Supabase Cloud.' },
        { h: 'الأمان', p: 'الدالة متاحة لـ service_role بس (الـ revoke/grant في آخر السكريبت). يعني مفتاح الخدمة بقى بيعمل كل حاجة — خليه على جهازك ومتشاركهوش.' },
      ] : [
        { h: 'Why a setup step', p: 'PostgREST, the REST API layer of Supabase, does not run free-form SQL. The console runs it through a small function called exec_sql that takes text and returns JSON. It is installed once.' },
        { h: 'Option 1: the function (cleanest)', p: 'Copy this SQL and run it in the Supabase SQL editor, or let install.sh do it.', code: HELPER_SQL },
        { h: 'Option 2: pg-meta', p: 'A self-hosted stack also exposes pg-meta, which accepts POST /pg/query. Put its URL in Settings (e.g. https://api.yourdomain/pg) and the console uses that instead. Not available on Supabase Cloud.' },
        { h: 'Security', p: 'The function is granted to service_role only (the revoke/grant at the end). That means the service key can do anything — keep it on your own machine.' },
      ],
    },
    pwa: {
      title: t('gd.tab.pwa'),
      blocks: ar ? [
        { h: 'نسخة الويب (PWA)', p: 'شغّل npm run build وبعدها انشر مجلد dist على أي هوست ثابت (Vercel، Netlify، أو حتى nginx عندك). أول ما تفتحه من Chrome أو Edge هتلاقي زرار "تثبيت" في شريط العنوان، وبعدها بيفتح في نافذة لوحده زي أي برنامج.' },
        { h: 'نسخة الديسكتوب (Electron)', p: 'نفس الكود بالظبط. من غير ما تلمس أي حاجة في الكود:', code: 'npm install\nnpm run electron:start   # يشغل النسخة الديسكتوب\nnpm run dist:win         # يبني مثبّت ويندوز في مجلد release' },
        { h: 'التطوير', code: 'npm install\nnpm run dev              # http://127.0.0.1:5173\nnpm run build            # نسخة الإنتاج في dist/' },
        { h: 'الإشعارات', p: 'في الويب لازم تسمح بالإشعارات أول مرة. في الديسكتوب بتشتغل من غير إذن. المراقبة والاتصال بيشتغلوا والبرنامج مفتوح.' },
      ] : [
        { h: 'Web build (PWA)', p: 'Run npm run build, then publish the dist folder to any static host (Vercel, Netlify, or your own nginx). Opening it in Chrome or Edge shows an Install button in the address bar, and it then runs in its own window like a desktop app.' },
        { h: 'Desktop build (Electron)', p: 'Exactly the same code. No code changes:', code: 'npm install\nnpm run electron:start   # run the desktop app\nnpm run dist:win         # build a Windows installer into release/' },
        { h: 'Development', code: 'npm install\nnpm run dev              # http://127.0.0.1:5173\nnpm run build            # production build in dist/' },
        { h: 'Notifications', p: 'On the web, allow notifications once. On desktop they work without a prompt. Watchers and the connection check run while the app is open.' },
      ],
    },
    keys: {
      title: t('gd.tab.keys'),
      blocks: ar ? [
        { h: 'المفتاح العام (anon)', p: 'موجود في Supabase → Project Settings → API → anon public. بيحترم قواعد RLS، يعني بيشوف اللي مسموح بيه بس.' },
        { h: 'مفتاح الخدمة (service_role)', p: 'في نفس الشاشة. بيتخطى RLS بالكامل. الكونسول محتاجه عشان يشوف المستخدمين ويعدّل الصفوف ويشغّل SQL. متحطوش في أي كود بيوصل للمستخدمين، وخليه في البرنامج على جهازك بس.' },
        { h: 'Management token', p: 'اختياري. من supabase.com/dashboard/account/tokens. بيفتح قائمة Edge Functions أوتوماتيك على Supabase Cloud. مش محتاجينه في التنصيب الذاتي.' },
        { h: 'التخزين', p: 'كل المفاتيح بتتخزن في التخزين المحلي للبرنامج (localStorage) على جهازك. مفيش أي سيرفر وسيط، والبرنامج بيتكلم مع مشروعك مباشرة.' },
      ] : [
        { h: 'Anon key', p: 'Supabase → Project Settings → API → anon public. It respects RLS, so it only sees what policies allow.' },
        { h: 'Service role key', p: 'Same screen. It bypasses RLS completely. The console needs it to list users, write rows and run SQL. Never ship it in code that reaches end users; keep it in this app on your own machine.' },
        { h: 'Management token', p: 'Optional. From supabase.com/dashboard/account/tokens. It enables automatic Edge Function listing on Supabase Cloud. Not needed for self-hosted.' },
        { h: 'Storage', p: 'All keys are kept in the app’s local storage on your device. There is no middle server; the app talks straight to your project.' },
      ],
    },
  }

  const active = content[tab]

  return (
    <div className="content" style={{ maxWidth: 980 }}>
      <div className="pill-tabs mb-3" style={{ width: 'fit-content' }}>
        {(['start', 'server', 'sql', 'pwa', 'keys'] as const).map((k) => (
          <button key={k} className={`pill ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>{t(`gd.tab.${k}`)}</button>
        ))}
      </div>

      <div className="card">
        <div className="card-head">
          <div className="card-title flex1">{active.title}</div>
          {project && <span className="badge mono">{project.url}</span>}
        </div>
        {active.blocks.map((b, i) => (
          <div key={i} className="mb-3">
            {b.h && <div className="row" style={{ gap: 6, marginBottom: 4 }}><Icon name="chevron" size={12} /><span className="strong">{b.h}</span></div>}
            {b.p && <div className="small" style={{ lineHeight: 1.75, color: 'var(--txt-2)' }}>{b.p}</div>}
            {b.list && (
              <ul className="small" style={{ margin: '6px 0', paddingInlineStart: 20, color: 'var(--txt-2)', lineHeight: 1.8 }}>
                {b.list.map((x, j) => <li key={j}>{x}</li>)}
              </ul>
            )}
            {b.code && (
              <div className="mt-1" style={{ position: 'relative' }}>
                <pre className="sql-preview" dir="ltr" style={{ maxHeight: 320, overflow: 'auto' }}>{b.code}</pre>
                <div style={{ position: 'absolute', top: 4, insetInlineEnd: 4 }}><CopyBtn text={b.code} small /></div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
