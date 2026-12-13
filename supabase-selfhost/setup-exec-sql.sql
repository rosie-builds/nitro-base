-- Nitro Base · SQL bridge
-- Installs the exec_sql(query text) function the Nitro Base SQL editor uses.
-- It is granted to service_role only. Run once per database:
--   docker compose exec -T db psql -U postgres -d postgres -f /docker-entrypoint-initdb.d/nitro-exec-sql.sql
-- or from the Supabase SQL editor.

create or replace function public.exec_sql(query text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  result json;
begin
  if query is null or length(btrim(query)) = 0 then
    return '[]'::json;
  end if;
  begin
    execute 'select coalesce(json_agg(t), ''[]''::json) from (' || query || ') t' into result;
  exception when others then
    execute query;
    return json_build_object('command', 'ok');
  end;
  return coalesce(result, '[]'::json);
end;
$$;

revoke all on function public.exec_sql(text) from public, anon, authenticated;
grant execute on function public.exec_sql(text) to service_role;
