-- Perfil TI e permissões por função (dezembro de 2026)
-- Cole tudo no Supabase: SQL Editor > New query > Run. Pode rodar mais de uma vez.
--
-- TI ........... controla o sistema: armazenamento, pacotes .zip, ver como outra pessoa. Pode tudo.
-- Coordenação .. vê todos os materiais, gerencia a equipe e é a única (com a TI) que envia para a gráfica.
-- Planejador ... sobe planejamentos e pede atividades; revisa e aprova.
-- Professor .... vê os materiais das suas turmas e só as próprias tarefas.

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
