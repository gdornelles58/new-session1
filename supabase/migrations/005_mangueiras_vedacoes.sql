-- =====================================================================
-- 005: Mangueiras e Gaxetas e raspadores (app 1.5.0)
--
-- Rode DEPOIS da 003. A 004 pode ou não ter sido aplicada: o que ela faz está repetido aqui.
-- Um arquivo só, uma transação só: ou entra tudo, ou nada muda. Pode rodar de novo.
-- Nenhuma linha é apagada nem reescrita. Os apps 1.3.0 e 1.4.0 continuam funcionando.
--
-- ATENÇÃO: não rode de novo o schema.sql, a 001 ou a 002 depois desta. Elas trazem de volta
-- regras antigas. Se isso acontecer, rode esta 005 outra vez logo em seguida.
--
-- O que muda:
--   * Cada item é conferido conforme a categoria, em um lugar só (gatilho pedidos_protege).
--     Vale para registrar_pedido, criar_pedido, editar_pedido e gravação direta na tabela.
--   * Um app antigo não consegue apagar a especificação de uma mangueira ou vedação, nem
--     regravar uma delas como terminal.
--   * editar_pedido_versao: avisa quando outro administrador mudou o pedido no meio da edição.
--   * Reenvio com a mesma chave devolve sempre o pedido já gravado, mesmo se a regra mudar.
--   * Conta suspensa ou bloqueada não lê nem grava pedidos.
--   * Remover um funcionário não deixa mais pedidos apontando para uma conta que não existe.
--   * resumo_compras separa peças de metros e não junta códigos de categorias diferentes.
--   * Estoque: vedações em peças; mangueira cortada em tabela própria, em milímetros inteiros.
-- =====================================================================
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

do $$ begin
  if to_regclass('public.recibos_pedido') is null or to_regclass('public.estoque') is null then
    raise exception 'Aplique antes a migração 003_operacao.sql';
  end if;
end $$;

-- ---------- 1. O que a 004 faz (sem efeito se ela já foi aplicada) ----------
grant delete on public.estoque to authenticated;
create index if not exists pedidos_abertos_idx on public.pedidos(criado_em desc) where etapa < 4;
create index if not exists pedidos_categoria_idx on public.pedidos(categoria, criado_em desc);

-- ---------- 2. Conferência dos itens (a mesma regra está em app-src/itens.js) ----------
-- Valor da medida já normalizada pelo app ("50.8", "2 1/2"). Nulo quando a escrita não vale.
create or replace function public.medida_valor(p text, un text) returns numeric
language plpgsql immutable set search_path = '' as $$
declare v numeric; f text[];
begin
  if p is null or length(p) > 20 then return null; end if;
  if (un = 'mm' and p ~ '^(0|[1-9][0-9]{0,3})(\.[0-9]{0,2}[1-9])?$')
     or (un = 'pol' and p ~ '^(0|[1-9][0-9]{0,3})(\.[0-9]{0,3}[1-9])?$') then
    v := p::numeric;
    return case when v > 0 then v end;
  end if;
  if un = 'pol' then
    f := regexp_match(p, '^(?:([1-9][0-9]{0,2}) )?([1-9][0-9]{0,2})/([1-9][0-9]{0,2})$');
    if f is not null and f[2]::int < f[3]::int then
      return coalesce(f[1], '0')::numeric + f[2]::numeric / f[3]::numeric;
    end if;
  end if;
  return null;
end $$;

-- Erro de um item de Mangueiras ou de Gaxetas e raspadores. Texto vazio quando está certo.
-- Campo ausente, nulo e vazio valem o mesmo.
create or replace function public.especificacao_erro(p_categoria text, p_item jsonb) returns text
language plpgsql immutable set search_path = '' as $$
declare
  e jsonb := p_item->'esp';
  campos jsonb; k text; maximo int; t text; un text; di numeric; de numeric;
  conferir boolean;
begin
  if jsonb_typeof(p_item->'qtd') is distinct from 'number' then return 'use uma quantidade inteira de 1 a 999999.'; end if;
  if jsonb_typeof(e) is distinct from 'object' then return 'falta a especificação.'; end if;
  campos := case p_categoria
    when 'mangueiras' then '{"ref":40,"familia":40,"bitola":20,"lado_a":60,"lado_b":60,"aplicacao":60,"duvida":120}'::jsonb
    else '{"perfil":40,"ref":40,"material":40,"aplicacao":60,"duvida":120}'::jsonb end;
  if e->'v' is distinct from '1'::jsonb
     or (e - array(select jsonb_object_keys(campos)) - case p_categoria
           when 'mangueiras' then array['v','forma','comp_mm','angulo','conferir']
           else array['v','tipo','medida','un','di','de','alt','alt2','conferir'] end) <> '{}'::jsonb then
    return 'especificação desconhecida. Atualize o aplicativo.';
  end if;
  for k, maximo in select c.key, c.value::int from jsonb_each_text(campos) c loop
    if jsonb_typeof(e->k) not in ('string','null') then return 'texto inválido em ' || k || '.'; end if;
    t := e->>k;
    if length(t) > maximo then return 'texto longo demais em ' || k || '.'; end if;
    -- controles, marcas invisíveis e inversão da direção de leitura
    if t ~ '[\u0001-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]' or t ~ '^ | $|  ' then
      return 'texto inválido em ' || k || '.';
    end if;
  end loop;
  if jsonb_typeof(e->'conferir') not in ('boolean','null') then return 'marque ou desmarque A conferir.'; end if;
  conferir := coalesce((e->>'conferir')::boolean, false);

  if p_categoria = 'mangueiras' then
    if e->>'forma' is null or e->>'forma' not in ('corte','montada') then return 'escolha metro cortado ou mangueira montada.'; end if;
    if jsonb_typeof(e->'comp_mm') is distinct from 'number' or e->>'comp_mm' !~ '^[1-9][0-9]{0,6}$' then return 'informe o comprimento.'; end if;
    if coalesce(e->>'ref','') = '' and coalesce(e->>'familia','') = '' and not (conferir and coalesce(e->>'duvida','') <> '') then
      return 'informe a referência ou a família da mangueira, ou marque A conferir e escreva a dúvida.';
    end if;
    if jsonb_typeof(e->'angulo') <> 'null' and (e->>'forma' <> 'montada' or jsonb_typeof(e->'angulo') <> 'number'
        or e->>'angulo' !~ '^(0|[1-9][0-9]?|[12][0-9][0-9]|3[0-5][0-9])$') then
      return 'use um ângulo inteiro de 0 a 359, só em mangueira montada.';
    end if;
    if not conferir and coalesce(e->>'bitola','') = '' then return 'informe a bitola ou marque A conferir.'; end if;
    if e->>'forma' = 'montada' and not conferir and (coalesce(e->>'lado_a','') = '' or coalesce(e->>'lado_b','') = '') then
      return 'informe os terminais dos lados A e B ou marque A conferir.';
    end if;
    return '';
  end if;

  if e->>'tipo' is null or e->>'tipo' not in ('gaxeta','raspador') then return 'escolha gaxeta ou raspador.'; end if;
  un := e->>'un';
  if un is null or un not in ('mm','pol') then return 'escolha a unidade das medidas.'; end if;
  if e->>'medida' is null or e->>'medida' not in ('peca','alojamento') then return 'diga se mediu a peça ou o alojamento.'; end if;
  foreach k in array array['di','de','alt','alt2'] loop
    if coalesce(e->>k,'') <> '' and (jsonb_typeof(e->k) <> 'string' or public.medida_valor(e->>k, un) is null) then return 'confira as medidas.'; end if;
  end loop;
  di := public.medida_valor(e->>'di', un);
  de := public.medida_valor(e->>'de', un);
  if coalesce(e->>'ref','') = '' and coalesce(e->>'perfil','') = '' and di is null and de is null
     and not (conferir and coalesce(e->>'duvida','') <> '') then
    return 'informe a referência, o perfil ou as medidas, ou marque A conferir e escreva a dúvida.';
  end if;
  if di >= de then return 'o diâmetro interno precisa ser menor que o externo.'; end if;
  if not conferir and coalesce(e->>'ref','') = ''
     and (coalesce(e->>'perfil','') = '' or di is null or de is null or coalesce(e->>'alt','') = '') then
    return 'complete perfil e medidas, informe a referência ou marque A conferir.';
  end if;
  return '';
end $$;

-- Erro de uma lista de itens em uma categoria. Texto vazio quando está certa.
-- Terminais e engates seguem a regra de sempre (itens_validos), com limite de tamanho por item.
create or replace function public.itens_erro(p_categoria text, p_itens jsonb) returns text
language plpgsql immutable set search_path = '' as $$
declare i jsonb; n int := 0; erro text;
begin
  if p_categoria is null or p_categoria not in ('terminais','engates','mangueiras','vedacoes') then
    return 'Categoria desconhecida. Atualize o aplicativo.';
  end if;
  if not public.itens_validos(p_itens) then return 'Confira os itens: código, quantidade ou descrição fora do limite.'; end if;
  for i in select * from jsonb_array_elements(p_itens) loop
    n := n + 1;
    if length(i::text) > 4000 then return 'Item ' || n || ': texto longo demais.'; end if;
    if jsonb_typeof(i->'desc') in ('object','array') or jsonb_typeof(i->'nosso') in ('object','array')
       or jsonb_typeof(i->'ref') in ('object','array') or jsonb_typeof(i->'cod') in ('object','array') then
      return 'Item ' || n || ': descrição inválida.';
    end if;
    if p_categoria in ('mangueiras','vedacoes') then
      erro := public.especificacao_erro(p_categoria, i);
      if erro <> '' then return 'Item ' || n || ': ' || erro; end if;
    -- "Repetir" em app antigo manda mangueira ou vedação como terminal. O código delas termina em " ~xxxx".
    elsif jsonb_typeof(i->'esp') <> 'null' or i->>'forn' ~ ' ~[0-9a-z]{4}$' then
      return 'Item ' || n || ' é de Mangueiras ou de Gaxetas e raspadores. Atualize o aplicativo para repetir este pedido.';
    end if;
  end loop;
  return '';
end $$;

-- ---------- 3. Quem pode pedir: conta bloqueada perde o acesso na hora ----------
create or replace function public.pode_pedir() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.mfa_ok()
    and not exists (select 1 from auth.users u where u.id = auth.uid() and u.banned_until > now())
    and (exists (select 1 from public.admins where user_id = auth.uid())
      or exists (select 1 from public.perfis where id = auth.uid() and tipo = 'pessoa' and ativo))
$$;

-- ---------- 4. Gatilho: o único ponto por onde todo pedido passa ----------
create or replace function public.pedidos_protege() returns trigger
language plpgsql security definer set search_path = '' as $$
declare erro text; cat text := new.categoria;
begin
  if tg_op = 'INSERT' then
    if new.user_id is not null and new.user_id is distinct from auth.uid() then
      raise exception 'Pedido só pode ser criado em seu próprio nome';
    end if;
    new.user_id := auth.uid();
    new.autor_nome := coalesce((select nome from public.perfis where id = auth.uid()), 'Desconhecido');
    new.criado_em := now();
    new.editado_em := null; new.editado_por := null;
    new.obs := left(new.obs, 500);
    new.empresa_id := (select v.empresa_id from public.vinculos v
                       where v.user_id = auth.uid() and v.status = 'aprovado' and v.empresa_id = new.empresa_id);
  else
    -- Conta removida: a chave estrangeira limpa o dono do pedido. Antes o gatilho desfazia isso
    -- e o pedido ficava apontando para uma conta que não existe.
    if new.user_id is null and old.user_id is not null
       and not exists (select 1 from auth.users u where u.id = old.user_id) then
      old.user_id := null; -- só o dono muda; o resto da linha fica como estava
      return old;
    end if;
    new.id := old.id; new.user_id := old.user_id; new.autor_nome := old.autor_nome;
    new.criado_em := old.criado_em; new.empresa_id := old.empresa_id;
    new.editado_em := now();
    new.editado_por := (select nome from public.perfis where id = auth.uid());
    new.obs := left(new.obs, 500);
    -- Só mudar a etapa ou a observação não reabre a conferência dos itens de um pedido antigo.
    if new.itens is not distinct from old.itens and new.categoria is not distinct from old.categoria then
      return new;
    end if;
    -- App antigo devolve os itens sem a especificação: recusa e nada muda.
    if old.categoria in ('mangueiras','vedacoes') and jsonb_typeof(new.itens) = 'array' and exists (
      select 1 from jsonb_array_elements(new.itens) i where jsonb_typeof(i->'esp') is distinct from 'object') then
      raise exception 'Este pedido tem medidas que esta versão do aplicativo não edita. Nada foi alterado. Atualize o aplicativo e tente de novo.'
        using errcode = '22023';
    end if;
    -- Pedido antigo com categoria fora da lista continua editável pela regra de terminais.
    if new.categoria is not distinct from old.categoria and new.categoria not in ('terminais','engates','mangueiras','vedacoes') then
      cat := 'terminais';
    end if;
  end if;
  erro := public.itens_erro(cat, new.itens);
  if erro <> '' then raise exception '%', erro using errcode = '22023'; end if;
  return new;
end $$;

-- ---------- 5. Regras de acesso da tabela pedidos ----------
-- Funcionário liberado: só os próprios. Administrador: todos. Suspenso ou bloqueado: nada.
drop policy if exists pedidos_ler_proprios_ou_admin on public.pedidos;
create policy pedidos_ler_proprios_ou_admin on public.pedidos for select to authenticated
  using ((select public.sou_admin()) or (user_id = (select auth.uid()) and (select public.pode_pedir())));

drop policy if exists pedidos_criar_proprio on public.pedidos;
create policy pedidos_criar_proprio on public.pedidos for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.pode_pedir()) and public.itens_erro(categoria, itens) = '');

-- Os itens são conferidos no gatilho, só quando mudam.
drop policy if exists pedidos_editar_admin on public.pedidos;
create policy pedidos_editar_admin on public.pedidos for update to authenticated
  using ((select public.sou_admin())) with check ((select public.sou_admin()));

drop policy if exists pedidos_excluir_admin on public.pedidos;
create policy pedidos_excluir_admin on public.pedidos for delete to authenticated
  using ((select public.sou_admin()));

-- ---------- 6. Funções que os apps chamam ----------
-- 42501 = conta sem acesso (pode ser liberada depois). 22023 = itens recusados (precisa corrigir).
create or replace function public.registrar_pedido(p_usuario uuid, p_chave uuid, p_categoria text, p_itens jsonb, p_obs text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare pid uuid; resultado jsonb;
begin
  if auth.uid() is null or auth.uid() is distinct from p_usuario or not public.pode_pedir() then
    raise exception 'Conta não liberada' using errcode = '42501';
  end if;
  if p_chave is null then raise exception 'Envio sem identificação' using errcode = '22023'; end if;
  -- Quem espera por outra gravação da mesma chave recebe o pedido que ela gravou.
  insert into public.recibos_pedido values (p_usuario, p_chave, gen_random_uuid())
    on conflict do nothing returning pedido into pid;
  if found then
    insert into public.pedidos(id, user_id, autor_nome, categoria, itens, obs)
      values (pid, p_usuario, '', p_categoria, p_itens, p_obs);
  else
    select pedido into pid from public.recibos_pedido where usuario = p_usuario and chave = p_chave;
  end if;
  select to_jsonb(p) into resultado from public.pedidos p where id = pid and user_id = p_usuario;
  return coalesce(resultado, jsonb_build_object('excluido', true, 'id', pid));
end $$;

create or replace function public.criar_pedido(p_itens jsonb, p_obs text, p_categoria text default 'terminais')
returns uuid language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
  if not public.mfa_ok() then raise exception 'Confirme a verificação em duas etapas' using errcode = '42501'; end if;
  if not public.pode_pedir() then raise exception 'Sua conta ainda não foi liberada pelo administrador' using errcode = '42501'; end if;
  insert into public.pedidos(empresa_id, user_id, autor_nome, categoria, itens, obs)
    values ((select empresa_id from public.vinculos where user_id = auth.uid() and status = 'aprovado'),
            auth.uid(), '', coalesce(p_categoria, 'terminais'), p_itens, p_obs)
    returning id into pid;
  return pid;
end $$;

-- Usada pelos apps 1.3.0 e 1.4.0: mesma assinatura e mesmo resultado de sempre.
create or replace function public.editar_pedido(p_id uuid, p_itens jsonb, p_obs text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.sou_admin() then raise exception 'Só o administrador pode editar pedidos' using errcode = '42501'; end if;
  update public.pedidos set itens = p_itens, obs = p_obs where id = p_id;
  if not found then raise exception 'Pedido não encontrado' using errcode = 'P0002'; end if;
end $$;

-- Usada a partir da 1.5.0. p_visto é o editado_em que estava na tela ao abrir a edição
-- (nulo ou criado_em, se o pedido nunca tinha sido alterado). Nome próprio, e não um parâmetro
-- opcional em editar_pedido, para a API nunca ficar em dúvida com a chamada dos apps antigos.
-- Devolve {situacao: salvo | conflito | excluido, pedido}. Em conflito nada é gravado.
create or replace function public.editar_pedido_versao(p_id uuid, p_itens jsonb, p_obs text, p_visto timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare atual public.pedidos;
begin
  if not public.sou_admin() then raise exception 'Só o administrador pode editar pedidos' using errcode = '42501'; end if;
  select * into atual from public.pedidos where id = p_id for update;
  if not found then return jsonb_build_object('situacao', 'excluido'); end if;
  if coalesce(atual.editado_em, atual.criado_em) is distinct from coalesce(p_visto, atual.criado_em) then
    -- Repetição de uma edição que já entrou (a resposta se perdeu): está salva.
    return jsonb_build_object('situacao',
      case when atual.itens = p_itens and coalesce(atual.obs, '') = coalesce(left(p_obs, 500), '') then 'salvo' else 'conflito' end,
      'pedido', to_jsonb(atual));
  end if;
  update public.pedidos set itens = p_itens, obs = p_obs where id = p_id returning * into atual;
  return jsonb_build_object('situacao', 'salvo', 'pedido', to_jsonb(atual));
end $$;

-- ---------- 7. Resumo de compras ----------
-- Chaves antigas (hoje, pendentes, pecas, produtos, meses, pessoas) com o mesmo formato, sempre em peças.
-- Mangueira cortada não entra em "pecas": sai em cortes e em milímetros inteiros (mm).
create or replace function public.resumo_compras() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  desde date := (date_trunc('month', now() at time zone 'America/Sao_Paulo') - interval '5 months')::date;
  resultado jsonb;
begin
  if not public.sou_admin() then raise exception 'Acesso negado' using errcode = '42501'; end if;
  with recentes as (
    select id, autor_nome, user_id, categoria, itens, (criado_em at time zone 'America/Sao_Paulo')::date dia
    from public.pedidos where criado_em >= (desde::timestamp at time zone 'America/Sao_Paulo')
  ), linhas as (
    select r.id, r.dia, r.categoria cat, i->>'forn' codigo, (i->>'qtd')::bigint qtd, i->'esp' esp,
           r.categoria = 'mangueiras' and coalesce(i->'esp'->>'forma' = 'corte', false) corte
    from recentes r cross join lateral jsonb_array_elements(r.itens) i
  ), mes as (
    select * from linhas where dia >= hoje - 29
  )
  select jsonb_build_object(
    'hoje', (select count(*) from recentes where dia = hoje),
    'pendentes', (select count(*) from public.pedidos where etapa < 4),
    'pecas', (select coalesce(sum(qtd), 0) from mes where not corte),
    'produtos', (select jsonb_agg(t) from (
        select codigo as nome, sum(qtd) as valor, cat as categoria from mes where not corte
        group by cat, codigo order by 2 desc, 1 limit 5) t),
    'meses', (select jsonb_agg(t) from (
        select to_char(dia, 'YYYY-MM') as nome, coalesce(sum(qtd) filter (where not corte), 0) as valor,
               coalesce(sum(qtd * (esp->>'comp_mm')::bigint) filter (where corte), 0) as mm
        from linhas group by 1 order by 1) t),
    'pessoas', (select jsonb_agg(t) from (
        select max(autor_nome) as nome, count(*) as valor from recentes where dia >= hoje - 29
        group by user_id order by 2 desc limit 10) t),
    'cortes', (select coalesce(sum(qtd), 0) from mes where corte),
    'mm', (select coalesce(sum(qtd * (esp->>'comp_mm')::bigint), 0) from mes where corte),
    'mangueiras', (select jsonb_agg(t) from (
        select concat_ws(' ', nullif(upper(esp->>'familia'), ''), nullif(upper(esp->>'bitola'), ''), 'ref. ' || nullif(upper(esp->>'ref'), '')) as nome,
               sum(qtd) as cortes, sum(qtd * (esp->>'comp_mm')::bigint) as mm
        from mes where corte group by 1 order by 3 desc, 1 limit 5) t),
    'categorias', (select jsonb_agg(t) from (
        select cat as categoria, count(distinct id) as pedidos, coalesce(sum(qtd) filter (where not corte), 0) as pecas,
               coalesce(sum(qtd) filter (where corte), 0) as cortes,
               coalesce(sum(qtd * (esp->>'comp_mm')::bigint) filter (where corte), 0) as mm
        from mes group by cat order by 2 desc, 1) t),
    'a_conferir', (select count(*) from public.pedidos p cross join lateral jsonb_array_elements(p.itens) i
        where p.etapa < 4 and p.itens @> '[{"esp":{"conferir":true}}]' and i->'esp'->'conferir' = 'true'::jsonb)
  ) into resultado;
  return resultado;
end $$;

-- ---------- 8. Estoque ----------
-- Vedação é contada em peças, como terminais e engates: fica na mesma tabela e o app antigo mostra certo ("un.").
alter table public.estoque drop constraint if exists estoque_categoria_check;
alter table public.estoque add constraint estoque_categoria_check check (categoria in ('terminais','engates','vedacoes'));

-- Mangueira é medida em metros. Fica em tabela própria porque os apps 1.3.0 e 1.4.0 mostram tudo de
-- "estoque" como "un.": 20 m viraria "repor 20000 un." no texto enviado ao fornecedor.
-- Milímetro inteiro: sem arredondamento, mesma unidade do comprimento dos pedidos.
create table if not exists public.estoque_mangueiras(
  codigo text primary key check (length(trim(codigo)) between 1 and 40),
  fornecedor text not null check (length(trim(fornecedor)) between 1 and 100),
  saldo_mm bigint not null check (saldo_mm between 0 and 999999999999),
  minimo_mm bigint not null check (minimo_mm between 0 and 999999999999)
);
comment on table public.estoque_mangueiras is 'Saldo de mangueira cortada, em milímetros inteiros. Só o administrador.';
alter table public.estoque_mangueiras enable row level security;
drop policy if exists estoque_mangueiras_admin on public.estoque_mangueiras;
create policy estoque_mangueiras_admin on public.estoque_mangueiras for all to authenticated
  using ((select public.sou_admin())) with check ((select public.sou_admin()));

-- ---------- 9. Permissões ----------
revoke all on public.estoque_mangueiras from public, anon, authenticated;
grant select, insert, update, delete on public.estoque_mangueiras to authenticated;
revoke all on public.pedidos, public.estoque, public.historico_pedido, public.recibos_pedido from public, anon;
revoke truncate, references, trigger on public.pedidos, public.estoque, public.historico_pedido from authenticated;

revoke execute on function
  public.medida_valor(text, text), public.especificacao_erro(text, jsonb),
  public.itens_erro(text, jsonb), public.itens_validos(jsonb), public.pode_pedir(), public.sou_admin(),
  public.registrar_pedido(uuid, uuid, text, jsonb, text), public.criar_pedido(jsonb, text, text),
  public.editar_pedido(uuid, jsonb, text), public.editar_pedido_versao(uuid, jsonb, text, timestamptz),
  public.excluir_pedido(uuid), public.resumo_compras(), public.pedidos_protege(), public.auditar_pedido()
  from public, anon;
revoke execute on function public.pedidos_protege(), public.auditar_pedido() from authenticated;
-- As de conferência não leem tabela nenhuma; a regra de INSERT precisa delas no papel de quem grava.
grant execute on function
  public.medida_valor(text, text), public.especificacao_erro(text, jsonb),
  public.itens_erro(text, jsonb), public.itens_validos(jsonb), public.pode_pedir(), public.sou_admin(),
  public.registrar_pedido(uuid, uuid, text, jsonb, text), public.criar_pedido(jsonb, text, text),
  public.editar_pedido(uuid, jsonb, text), public.editar_pedido_versao(uuid, jsonb, text, timestamptz),
  public.excluir_pedido(uuid), public.resumo_compras()
  to authenticated;
commit;

-- A API do Supabase passa a enxergar a função e a tabela novas.
notify pgrst, 'reload schema';
