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
