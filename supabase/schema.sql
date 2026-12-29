-- Planejamento Coram Deo: banco no Supabase
-- Cole tudo no SQL Editor do Supabase e clique em "Run". Pode rodar de novo sem problema.

create extension if not exists pgcrypto with schema extensions;

-- Todos os registros do portal ficam numa tabela de documentos (members, plans, tasks, entries, settings, shops, marks)
create table if not exists public.docs (
  coll text not null,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (coll, id)
);
create index if not exists docs_member_auth on public.docs ((data->>'authId')) where coll = 'members';
create index if not exists docs_task_assignee on public.docs ((data->>'assigneeId')) where coll = 'tasks';
create index if not exists docs_task_ref on public.docs ((data->>'taskId')) where coll in ('entries','marks');

-- Códigos de acesso (guardados só embaralhados; ninguém lê esta tabela pelo site)
create table if not exists public.member_codes (
  member_id text primary key,
  email text not null,
  code_hash text not null,
  fails int not null default 0,
  created_at timestamptz not null default now()
);

alter table public.docs enable row level security;
alter table public.member_codes enable row level security;

-- ---------- quem sou eu ----------
create or replace function public.my_member() returns jsonb
language sql stable security definer set search_path = public as $$
  select d.data || jsonb_build_object('id', d.id) from public.docs d
  where d.coll = 'members' and d.data->>'authId' = auth.uid()::text
    and coalesce((d.data->>'active')::boolean, true)
    and not coalesce((d.data->>'deleted')::boolean, false)
  order by (d.data->>'role' = 'admin') desc limit 1
$$;
create or replace function public.my_mid() returns text language sql stable as $$ select public.my_member()->>'id' $$;
create or replace function public.my_role() returns text language sql stable as $$ select public.my_member()->>'role' $$;
create or replace function public.is_planner() returns boolean language sql stable as $$ select coalesce(public.my_role() in ('planejador','admin'), false) $$;
create or replace function public.is_coord() returns boolean language sql stable as $$ select coalesce(public.my_role() = 'admin', false) $$;
create or replace function public.task_owner(p_task text) returns text
language sql stable security definer set search_path = public as $$
  select data->>'assigneeId' from public.docs where coll = 'tasks' and id = p_task
$$;

-- ---------- regras de acesso ----------
drop policy if exists docs_read on public.docs;
create policy docs_read on public.docs for select to authenticated using (
  public.is_planner()
  or (public.my_mid() is not null and (
        coll in ('members','plans','settings')
     or (coll = 'tasks' and data->>'assigneeId' = public.my_mid())
     or (coll in ('entries','marks') and public.task_owner(data->>'taskId') = public.my_mid())
  ))
);

drop policy if exists docs_insert on public.docs;
create policy docs_insert on public.docs for insert to authenticated with check (
     (coll = 'members' and public.is_coord())
  or (coll in ('plans','tasks','settings','shops','marks') and public.is_planner())
  or (coll = 'entries' and (public.is_planner() or public.task_owner(data->>'taskId') = public.my_mid()))
);

drop policy if exists docs_update on public.docs;
create policy docs_update on public.docs for update to authenticated
using (
     (coll = 'members' and public.is_coord())
  or (coll <> 'members' and public.is_planner())
  or (coll = 'tasks' and data->>'assigneeId' = public.my_mid())
)
with check (
     (coll = 'members' and public.is_coord())
  or (coll <> 'members' and public.is_planner())
  or (coll = 'tasks' and data->>'assigneeId' = public.my_mid())
);

drop policy if exists docs_delete on public.docs;
create policy docs_delete on public.docs for delete to authenticated using (
     (coll = 'members' and public.is_coord())
  or (coll <> 'members' and public.is_planner())
);

-- Atualiza só os campos enviados (como o portal já fazia)
create or replace function public.doc_merge(p_coll text, p_id text, p_patch jsonb) returns void
language plpgsql security invoker set search_path = public as $$
begin
  update public.docs set data = data || p_patch, updated_at = now() where coll = p_coll and id = p_id;
  if not found then raise exception 'Sem permissão para alterar este registro.' using errcode = '42501'; end if;
end $$;

-- Um professor só pode mexer no status/arquivo da própria tarefa, nunca passar a tarefa para outra pessoa
create or replace function public.guard_task_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.coll = 'tasks' and not public.is_planner() then
    if (new.data->>'assigneeId') is distinct from (old.data->>'assigneeId')
       or (new.data->>'title') is distinct from (old.data->>'title')
       or (new.data->>'print') is distinct from (old.data->>'print')
       or (new.data->>'status') not in ('em_analise') and (new.data->>'status') is distinct from (old.data->>'status') then
      raise exception 'Professores só podem enviar a própria atividade.' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_task_update on public.docs;
create trigger guard_task_update before update on public.docs for each row execute function public.guard_task_update();

-- ---------- primeiro acesso da coordenação ----------
create or replace function public.bootstrap_admin(p_name text) returns text
language plpgsql security definer set search_path = public as $$
declare v_id text;
begin
  if auth.uid() is null then raise exception 'Entre primeiro.'; end if;
  if exists (select 1 from public.docs where coll = 'members' and data->>'role' = 'admin' and data->>'authId' is not null) then
    raise exception 'A coordenação já foi configurada. Peça um código de acesso a ela.';
  end if;
  v_id := 'm' || substr(md5(random()::text), 1, 12);
  insert into public.docs (coll, id, data) values ('members', v_id, jsonb_build_object(
    'name', coalesce(nullif(trim(p_name), ''), 'Coordenação'), 'email', lower(auth.email()), 'role', 'admin',
    'segments', jsonb_build_array('infantil','fund1'), 'units', jsonb_build_array('icarai','sf'), 'grades', '[]'::jsonb,
    'authId', auth.uid()::text, 'active', true, 'createdAt', (extract(epoch from now()) * 1000)::bigint));
  return v_id;
end $$;

-- ---------- códigos de acesso ----------
create or replace function public.norm_code(p text) returns text language sql immutable as $$
  select upper(regexp_replace(coalesce(p, ''), '[^A-Za-z0-9]', '', 'g'))
$$;

create or replace function public.set_member_code(p_member text, p_code text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_email text;
begin
  if not public.is_coord() then raise exception 'Só a coordenação gera códigos.' using errcode = '42501'; end if;
  select lower(data->>'email') into v_email from public.docs where coll = 'members' and id = p_member;
  if v_email is null or v_email = '' then raise exception 'Cadastre o e-mail da pessoa antes.'; end if;
  if length(public.norm_code(p_code)) < 8 then raise exception 'Código curto demais.'; end if;
  insert into public.member_codes (member_id, email, code_hash, fails, created_at)
  values (p_member, v_email, crypt(public.norm_code(p_code), gen_salt('bf', 8)), 0, now())
  on conflict (member_id) do update set email = excluded.email, code_hash = excluded.code_hash, fails = 0, created_at = now();
  update public.docs set data = data || jsonb_build_object('codeAt', (extract(epoch from now()) * 1000)::bigint), updated_at = now()
  where coll = 'members' and id = p_member;
end $$;

-- Valida e-mail + código e define a senha. Devolve 'reset' (senha trocada) ou 'new' (ainda precisa criar a conta).
create or replace function public.redeem_code(p_email text, p_code text, p_password text) returns text
language plpgsql security definer set search_path = public, extensions, auth as $$
declare r public.member_codes; v_uid uuid;
begin
  if length(coalesce(p_password, '')) < 8 then raise exception 'A senha precisa ter pelo menos 8 caracteres.'; end if;
  select * into r from public.member_codes where email = lower(trim(p_email)) order by created_at desc limit 1;
  if r.member_id is null then raise exception 'E-mail ou código incorretos.'; end if;
  if r.fails >= 10 then raise exception 'Muitas tentativas. Peça um código novo à coordenação.'; end if;
  if r.code_hash <> crypt(public.norm_code(p_code), r.code_hash) then
    update public.member_codes set fails = fails + 1 where member_id = r.member_id;
    raise exception 'E-mail ou código incorretos.';
  end if;
  select id into v_uid from auth.users where lower(email) = r.email limit 1;
  if v_uid is null then return 'new'; end if;
  begin
    update auth.users set encrypted_password = crypt(p_password, gen_salt('bf')), email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now() where id = v_uid;
  exception when insufficient_privilege then
    return 'email';  -- o Supabase não deixou trocar a senha por aqui: o site manda o link de nova senha por e-mail
  end;
  return 'reset';
end $$;

-- Liga a conta que acabou de entrar ao cadastro da equipe e apaga o código usado
create or replace function public.claim_member(p_code text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare r public.member_codes;
begin
  if auth.uid() is null then raise exception 'Entre primeiro.'; end if;
  select * into r from public.member_codes where email = lower(auth.email()) order by created_at desc limit 1;
  if r.member_id is null or r.code_hash <> crypt(public.norm_code(p_code), r.code_hash) then raise exception 'Código inválido.'; end if;
  update public.docs set data = data || jsonb_build_object('authId', auth.uid()::text, 'lastLogin', (extract(epoch from now()) * 1000)::bigint), updated_at = now()
  where coll = 'members' and id = r.member_id;
  delete from public.member_codes where member_id = r.member_id;
  return r.member_id;
end $$;

-- Desliga a conta de um cadastro (ao desativar alguém)
create or replace function public.unlink_member(p_member text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_coord() then raise exception 'Só a coordenação.' using errcode = '42501'; end if;
  update public.docs set data = (data - 'authId'), updated_at = now() where coll = 'members' and id = p_member;
  delete from public.member_codes where member_id = p_member;
end $$;

revoke all on function public.redeem_code(text, text, text) from public;
grant execute on function public.redeem_code(text, text, text) to anon, authenticated;
grant execute on function public.claim_member(text), public.bootstrap_admin(text), public.set_member_code(text, text),
  public.unlink_member(text), public.doc_merge(text, text, jsonb) to authenticated;
grant select, insert, update, delete on public.docs to authenticated;
revoke all on public.member_codes from anon, authenticated;

-- ---------- arquivos (PDFs, imagens) ----------
insert into storage.buckets (id, name, public, file_size_limit)
values ('arquivos', 'arquivos', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;

drop policy if exists arquivos_read on storage.objects;
create policy arquivos_read on storage.objects for select to authenticated
  using (bucket_id = 'arquivos' and public.my_mid() is not null);
drop policy if exists arquivos_insert on storage.objects;
create policy arquivos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'arquivos' and public.my_mid() is not null);
drop policy if exists arquivos_update on storage.objects;
create policy arquivos_update on storage.objects for update to authenticated
  using (bucket_id = 'arquivos' and public.is_planner());
drop policy if exists arquivos_delete on storage.objects;
create policy arquivos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'arquivos' and public.is_planner());

-- ---------- atualização ao vivo ----------
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; when undefined_object then null; end $$;

-- ===== Perfil TI e permissões por função (dez/2026) =====
-- quem sou eu: se a pessoa tiver mais de um cadastro, vale o de maior nível
create or replace function public.my_member() returns jsonb
language sql stable security definer set search_path = public as $$
  select d.data || jsonb_build_object('id', d.id) from public.docs d
  where d.coll = 'members' and d.data->>'authId' = auth.uid()::text
    and coalesce((d.data->>'active')::boolean, true)
    and not coalesce((d.data->>'deleted')::boolean, false)
  order by case d.data->>'role' when 'ti' then 0 when 'admin' then 1 when 'planejador' then 2 else 3 end limit 1
$$;
create or replace function public.is_ti() returns boolean language sql stable as $$ select coalesce(public.my_role() = 'ti', false) $$;
create or replace function public.is_planner() returns boolean language sql stable as $$ select coalesce(public.my_role() in ('planejador','admin','ti'), false) $$;
create or replace function public.is_coord() returns boolean language sql stable as $$ select coalesce(public.my_role() in ('admin','ti'), false) $$;

-- gráficas: só coordenação e TI cadastram
drop policy if exists docs_insert on public.docs;
create policy docs_insert on public.docs for insert to authenticated with check (
     (coll = 'members' and public.is_coord())
  or (coll = 'shops' and public.is_coord())
  or (coll in ('plans','tasks','settings','marks') and public.is_planner())
  or (coll = 'entries' and (public.is_planner() or public.task_owner(data->>'taskId') = public.my_mid()))
);
drop policy if exists docs_update on public.docs;
create policy docs_update on public.docs for update to authenticated
using (
     (coll in ('members','shops') and public.is_coord())
  or (coll not in ('members','shops') and public.is_planner())
  or (coll = 'tasks' and data->>'assigneeId' = public.my_mid())
)
with check (
     (coll in ('members','shops') and public.is_coord())
  or (coll not in ('members','shops') and public.is_planner())
  or (coll = 'tasks' and data->>'assigneeId' = public.my_mid())
);
drop policy if exists docs_delete on public.docs;
create policy docs_delete on public.docs for delete to authenticated using (
     (coll in ('members','shops') and public.is_coord())
  or (coll not in ('members','shops') and public.is_planner())
);

-- tarefas: professor só envia a própria atividade; só coordenação/TI mexem na gráfica
create or replace function public.guard_task_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_print text[] := array['enviado','impresso','entregue'];
begin
  if new.coll <> 'tasks' or auth.uid() is null then return new; end if;
  if not public.is_planner() then
    if (new.data->>'assigneeId') is distinct from (old.data->>'assigneeId')
       or (new.data->>'title') is distinct from (old.data->>'title')
       or (new.data->>'print') is distinct from (old.data->>'print')
       or (new.data->>'status') not in ('em_analise') and (new.data->>'status') is distinct from (old.data->>'status') then
      raise exception 'Professores só podem enviar a própria atividade.' using errcode = '42501';
    end if;
  elsif not public.is_coord() then
    if (new.data->'print') is distinct from (old.data->'print')
       or ((new.data->>'status') is distinct from (old.data->>'status')
           and ((new.data->>'status') = any(v_print) or (old.data->>'status') = any(v_print))) then
      raise exception 'Só a coordenação envia para a gráfica.' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_task_update on public.docs;
create trigger guard_task_update before update on public.docs for each row execute function public.guard_task_update();

-- equipe: só a TI cria ou altera um acesso de TI
-- (enquanto não existir nenhuma conta TI em uso, a coordenação pode passar alguém para TI)
create or replace function public.guard_member_role() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_has_ti boolean;
begin
  if new.coll <> 'members' or auth.uid() is null or public.is_ti() then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  select exists (select 1 from public.docs where coll = 'members' and data->>'role' = 'ti' and data->>'authId' is not null
                 and coalesce((data->>'active')::boolean, true) and not coalesce((data->>'deleted')::boolean, false)) into v_has_ti;
  -- a própria pessoa ligando a conta ao cadastro no primeiro acesso (claim_member)
  if tg_op = 'UPDATE' and old.data->>'authId' is null and new.data->>'authId' = auth.uid()::text
     and (new.data - 'authId' - 'lastLogin') = (old.data - 'authId' - 'lastLogin') then
    return new;
  end if;
  if tg_op in ('UPDATE','DELETE') and old.data->>'role' = 'ti' then
    raise exception 'Só a TI altera um acesso de TI.' using errcode = '42501';
  end if;
  if tg_op in ('INSERT','UPDATE') and new.data->>'role' = 'ti' and v_has_ti then
    raise exception 'Só a TI cria um acesso de TI.' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists guard_member_role on public.docs;
create trigger guard_member_role before insert or update or delete on public.docs for each row execute function public.guard_member_role();

-- códigos de acesso: a coordenação não gera código para uma conta TI
create or replace function public.set_member_code(p_member text, p_code text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare v_email text; v_role text;
begin
  if not public.is_coord() then raise exception 'Só a coordenação gera códigos.' using errcode = '42501'; end if;
  select lower(data->>'email'), data->>'role' into v_email, v_role from public.docs where coll = 'members' and id = p_member;
  if v_role = 'ti' and not public.is_ti() then raise exception 'Só a TI gera código para a TI.' using errcode = '42501'; end if;
  if v_email is null or v_email = '' then raise exception 'Cadastre o e-mail da pessoa antes.'; end if;
  if length(public.norm_code(p_code)) < 8 then raise exception 'Código curto demais.'; end if;
  insert into public.member_codes (member_id, email, code_hash, fails, created_at)
  values (p_member, v_email, crypt(public.norm_code(p_code), gen_salt('bf', 8)), 0, now())
  on conflict (member_id) do update set email = excluded.email, code_hash = excluded.code_hash, fails = 0, created_at = now();
  update public.docs set data = data || jsonb_build_object('codeAt', (extract(epoch from now()) * 1000)::bigint), updated_at = now()
  where coll = 'members' and id = p_member;
end $$;

-- desligar a conta de alguém: a coordenação não desliga a TI
create or replace function public.unlink_member(p_member text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_coord() then raise exception 'Só a coordenação.' using errcode = '42501'; end if;
  if not public.is_ti() and exists (select 1 from public.docs where coll = 'members' and id = p_member and data->>'role' = 'ti') then
    raise exception 'Só a TI altera um acesso de TI.' using errcode = '42501';
  end if;
  update public.docs set data = (data - 'authId'), updated_at = now() where coll = 'members' and id = p_member;
  delete from public.member_codes where member_id = p_member;
end $$;

grant execute on function public.is_ti() to authenticated;

-- Módulo de Artes: plano de aulas (coll 'artes') só para consulta e observações (coll 'obs').
-- Só acrescenta regras; nenhuma regra ou dado que já existe muda para as outras áreas. Pode rodar de novo sem problema.

-- ler: qualquer pessoa da equipe
drop policy if exists docs_artes_read on public.docs;
create policy docs_artes_read on public.docs for select to authenticated
  using (coll in ('artes','obs') and public.my_mid() is not null);

-- carregar o plano: só TI. Escrever observação: qualquer pessoa da equipe, sempre no próprio nome
drop policy if exists docs_artes_insert on public.docs;
create policy docs_artes_insert on public.docs for insert to authenticated with check (
     (coll = 'artes' and public.is_ti())
  or (coll = 'obs' and public.my_mid() is not null and (data->>'by' = public.my_mid() or public.is_ti()))
);

-- mudar ou apagar uma observação: só quem escreveu
drop policy if exists docs_artes_update on public.docs;
create policy docs_artes_update on public.docs for update to authenticated
  using (coll = 'obs' and data->>'by' = public.my_mid())
  with check (coll = 'obs' and data->>'by' = public.my_mid());
drop policy if exists docs_artes_delete on public.docs;
create policy docs_artes_delete on public.docs for delete to authenticated
  using (coll = 'obs' and data->>'by' = public.my_mid());

-- As regras gerais deixam planejamento e coordenação mexer em tudo o que não é equipe nem gráfica.
-- Estas travas (restrictive) valem por cima delas: o plano de Artes fica só para consulta e a observação é de quem escreveu.
drop policy if exists docs_artes_lock_update on public.docs;
create policy docs_artes_lock_update on public.docs as restrictive for update to authenticated
  using (coll not in ('artes','obs') or public.is_ti() or (coll = 'obs' and data->>'by' = public.my_mid()))
  with check (coll not in ('artes','obs') or public.is_ti() or (coll = 'obs' and data->>'by' = public.my_mid()));
drop policy if exists docs_artes_lock_delete on public.docs;
create policy docs_artes_lock_delete on public.docs as restrictive for delete to authenticated
  using (coll not in ('artes','obs') or public.is_ti() or (coll = 'obs' and data->>'by' = public.my_mid()));
