<div dir="rtl">

# Nitro Base

كونسول احترافي لـ **Supabase** بتاعك: تطبيق ويندوز (Electron) ونسخة ويب **PWA** من نفس الكود، عربي وإنجليزي و RTL.

بتدخل برابط المشروع والمفتاح، وتدير قاعدة البيانات والمستخدمين والملفات والدوال من مكان واحد — بدل ما تفتح موقع Supabase.

</div>

## What it does

| Screen | What you get |
| --- | --- |
| **Overview** | Table list with row counts, users, buckets, functions, API latency and live connection health. |
| **Tables** | Browse any table with pagination, filters, column search, column picker, row editor (form or raw JSON), insert, delete, CSV export. |
| **SQL editor** | Full editor with line numbers, ⌘/Ctrl+Enter to run, result grid, history, saved queries, CSV export. |
| **Auth users** | List accounts, create users (with auto-confirm), ban/unban, delete, search. |
| **Storage** | Buckets, object browser, upload, signed/public links, delete, create bucket. |
| **Functions** | Edge Functions (Management API or manual registry) with an invoke console, plus database RPC functions. |
| **AI assistant** | Describe the change in Arabic or English, get the SQL as a preview, then run it, edit it, or open it in the editor. Nothing runs on its own. |
| **Watchers** | Repeating queries that notify you when the result changes. |
| **Notifications** | In-app centre + desktop notifications for connection loss, SQL errors, function failures, watcher changes. |
| **Guide** | Setup steps, SQL bridge, server install, keys explained, in both languages. |

Everything works the same in Arabic (RTL) and English (LTR); switch from the top bar at any time.

## Run it

```bash
npm install

npm run dev            # web dev server on http://127.0.0.1:5173
npm run build          # production build into dist/
npm run preview        # serve the production build on http://127.0.0.1:4173

npm run electron:start # the desktop app (uses dist/, so build first)
npm run dist:win       # Windows installer (NSIS) into release/
npm run dist:linux     # Linux AppImage into release/
```

**Install as an app (PWA):** open the built site in Chrome or Edge and use *Install app* in the address bar. It then opens in its own window, offline shell included.

## Connect a project

1. Supabase → **Project Settings → API**.
2. Copy the **Project URL** and the **anon** key.
3. Add the **service_role** key too if you want user management, row editing and SQL. It is stored in local storage on your machine only — there is no middle server, the app talks straight to your project.

**SQL editor needs a one-time bridge.** PostgREST cannot run free-form SQL, so the console calls a small function:

```sql
create or replace function public.exec_sql(query text)
returns json language plpgsql security definer set search_path = public as $$
declare result json;
begin
  if query is null or length(btrim(query)) = 0 then return '[]'::json; end if;
  begin
    execute 'select coalesce(json_agg(t), ''[]''::json) from (' || query || ') t' into result;
  exception when others then
    execute query; return json_build_object('command', 'ok');
  end;
  return coalesce(result, '[]'::json);
end; $$;

revoke all on function public.exec_sql(text) from public, anon, authenticated;
grant execute on function public.exec_sql(text) to service_role;
```

The SQL editor shows this same snippet with a copy button the first time it needs it. On a self-hosted server the install script applies it for you. The alternative is pointing Settings → SQL at your `pg-meta` URL (`https://your-host/pg`).

## AI assistant

Settings → AI model: any OpenAI-compatible endpoint works (OpenAI, OpenRouter, Groq, Ollama, LM Studio). Paste the base URL, key and model name.

Without a model the assistant still works through a local planner that handles the common asks (create a table with columns, read a table, count rows, add a column) — no key, no network.

## Self-host Supabase

`supabase-selfhost/` holds the complete server kit: the official Supabase docker stack, `install.sh` for a clean VPS, `setup-exec-sql.sql`, `backup.sh` and a step-by-step guide. See `supabase-selfhost/README.md`.

## Layout

```
electron/            Electron shell (main + preload)
public/              manifest, service worker, icons
src/lib/             API client (REST/Auth/Storage/Functions/SQL), store, i18n, AI planner, watchers
src/components/      layout, data grid, UI primitives
src/screens/         overview, tables, sql, auth, storage, functions, ai, watchers, notifications, settings, guide
supabase-selfhost/   server install kit
scripts/             mock Supabase server + end-to-end click test
docs/screens/        screenshots from the click test
```

## How it was tested

- `scripts/e2e.mjs` drives the real UI in Chrome with Puppeteer: connect, browse a table, edit a row, insert a row, run SQL, generate SQL from Arabic text and run it, create a user, upload a file, invoke a function, add a watcher, switch to English, check the mobile layout, and verify the PWA manifest and service worker.
- It runs against `scripts/mock-supabase.mjs`, a local server that implements the same PostgREST / GoTrue admin / Storage / Functions endpoints and headers the real stack uses, so the client code paths are the real ones.
- The Electron shell was launched headless and screenshotted (`docs/screens/27-electron-desktop.png`).

```bash
node scripts/mock-supabase.mjs &      # http://127.0.0.1:54321
npm run build && npm run preview &    # http://127.0.0.1:4173
node scripts/e2e.mjs
```

## Honest limits

- **Not yet run against a live Supabase instance** (no account or Docker in the build environment). The endpoints, headers and error shapes match the documented APIs, and the mock mirrors them — but the first connect to your own project is the real test. If something 404s, the error message is shown verbatim so it is easy to trace.
- **Edge Function listing** on Supabase Cloud needs a Management token (Settings → Management token). A self-hosted stack has no listing endpoint, so functions are added by name and invoked from the console.
- **Realtime subscriptions**, database backups from inside the app, and migration diffs are not in this version.
- The AI layer writes SQL only. It never runs anything without you pressing Run.

## لقطات مختارة | Screenshots

الصور مأخوذة من بيئة اختبار محلية وبيانات تجريبية.

![نظرة عامة](screenshots/02-overview.png)
*نظرة عامة على حالة المشروع والجداول.*

![استدعاء الدالة](screenshots/03-tables.png)
*استدعاء دالة ضمن سير العمل.*

![نتائج SQL](screenshots/08-sql-results.png)
*تشغيل الاستعلامات وعرض النتائج.*

![مساعد SQL الذكي](screenshots/10-ai-plan.png)
*اقتراح SQL قبل تشغيله.*

![تنفيذ SQL](screenshots/11-ai-ran.png)
*تنفيذ SQL بعد المراجعة.*

![الإشعارات](screenshots/12-tables-after-ai.png)
*صفحة الإشعارات في حالتها الفارغة.*

![المراقبة](screenshots/19-watchers.png)
*استعلامات المراقبة المتكررة.*

![واجهة الهاتف](screenshots/26-mobile-ar.png)
*عرض الواجهة على الهاتف.*
