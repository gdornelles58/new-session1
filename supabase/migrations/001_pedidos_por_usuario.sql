-- =====================================================================
-- 001: pedidos por usuário (apps internos Windows / Android)
--
-- Rode DEPOIS de servidor/supabase/schema.sql, no Supabase > SQL Editor.
-- Pode rodar de novo sem problema.
--
-- Regras novas:
--   * 1 administrador (tabela public.admins) vê, edita e exclui TODOS os pedidos
--     e libera/suspende funcionários.
--   * Cada funcionário vê e cria APENAS os próprios pedidos (user_id = auth.uid()).
--   * Não existe mais empresa/CNPJ nem código de vínculo no fluxo principal:
--     quem se cadastra fica "aguardando liberação" até o administrador liberar.
--     (Sem isso, qualquer pessoa na internet poderia criar conta, fazer pedidos
--      e gastar a leitura de fotos.)
--   * Nada é apagado: tabelas antigas (empresas, vinculos...) continuam lá.
-- =====================================================================

-- ---------- 1. Situação de cada funcionário ----------
alter table public.perfis add column if not exists ativo boolean not null default false;
alter table public.perfis add column if not exists liberado_em timestamptz;

-- Quem já trabalhava (vínculo aprovado) e os administradores já entram liberados
update public.perfis p set ativo = true, liberado_em = coalesce(p.liberado_em, now())
 where not p.ativo and (
   exists (select 1 from public.vinculos v where v.user_id = p.id and v.status = 'aprovado')
   or exists (select 1 from public.admins a where a.user_id = p.id));

-- Pedido sem empresa passa a ser permitido (pedidos novos não têm empresa)
alter table public.pedidos alter column empresa_id drop not null;
create index if not exists pedidos_user_id_idx on public.pedidos(user_id);
create index if not exists pedidos_criado_em_idx on public.pedidos(criado_em desc);

-- ---------- 2. Funções de apoio ----------
create or replace function public.sou_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid()) and public.mfa_ok()
$$;

-- Pode fazer pedidos: administrador, funcionário liberado, ou (compatibilidade) vínculo aprovado
create or replace function public.pode_pedir() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.mfa_ok() and (
    exists (select 1 from public.admins where user_id = auth.uid())
    or exists (select 1 from public.perfis where id = auth.uid() and ativo)
    or exists (select 1 from public.vinculos where user_id = auth.uid() and status = 'aprovado'))
$$;

-- ---------- 3. Cadastro: só conta pessoal (empresa/CNPJ desativado) ----------
create or replace function public.novo_usuario() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}');
  n text := trim(m->>'nome');
begin
  if coalesce(m->>'tipo', 'pessoa') <> 'pessoa' then
    raise exception 'Cadastro de empresa desativado';
  end if;
  if coalesce((m->>'lgpd')::boolean, false) is not true then
    raise exception 'É preciso aceitar a política de privacidade';
  end if;
  insert into public.perfis(id, tipo, nome, ativo) values (new.id, 'pessoa', n, false);
  insert into public.dados_pessoais(user_id, dados) values (new.id, coalesce(m->'dados', '{}'));
  update auth.users set raw_user_meta_data = jsonb_build_object('tipo', 'pessoa', 'nome', n) where id = new.id;
  return new;
end $$;

-- ---------- 4. RLS da tabela pedidos ----------
alter table public.pedidos enable row level security;
drop policy if exists pedidos_ler on public.pedidos;
drop policy if exists pedidos_ler_proprios_ou_admin on public.pedidos;
drop policy if exists pedidos_criar_proprio on public.pedidos;
drop policy if exists pedidos_editar_admin on public.pedidos;
drop policy if exists pedidos_excluir_admin on public.pedidos;

-- Ler: o próprio funcionário (só os dele) ou o administrador (todos)
create policy pedidos_ler_proprios_ou_admin on public.pedidos for select to authenticated
  using (public.mfa_ok() and (user_id = (select auth.uid()) or public.sou_admin()));

-- Criar: só em nome de si mesmo, liberado, com itens válidos
create policy pedidos_criar_proprio on public.pedidos for insert to authenticated
  with check (user_id = (select auth.uid()) and public.pode_pedir() and public.itens_validos(itens));

-- Editar e excluir: só o administrador
create policy pedidos_editar_admin on public.pedidos for update to authenticated
  using (public.sou_admin()) with check (public.sou_admin() and public.itens_validos(itens));
create policy pedidos_excluir_admin on public.pedidos for delete to authenticated
  using (public.sou_admin());

-- Ninguém falsifica autor, data ou dono pelo acesso direto à tabela
create or replace function public.pedidos_protege() returns trigger
language plpgsql security definer set search_path = '' as $$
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
  else
    new.id := old.id; new.user_id := old.user_id; new.autor_nome := old.autor_nome;
    new.criado_em := old.criado_em; new.empresa_id := old.empresa_id;
    new.editado_em := now();
    new.editado_por := (select nome from public.perfis where id = auth.uid());
    new.obs := left(new.obs, 500);
  end if;
  return new;
end $$;
drop trigger if exists pedidos_protege on public.pedidos;
create trigger pedidos_protege before insert or update on public.pedidos
  for each row execute function public.pedidos_protege();

grant select, insert, update, delete on public.pedidos to authenticated;

-- ---------- 5. Funções que o app chama (mesmos nomes de antes) ----------
create or replace function public.meu_estado() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p public.perfis;
begin
  if auth.uid() is null then raise exception 'Não autenticado'; end if;
  if not public.mfa_ok() then return jsonb_build_object('mfa', true); end if;
  select * into p from public.perfis where id = auth.uid();
  return jsonb_build_object('tipo', p.tipo, 'nome', p.nome,
    'admin', exists (select 1 from public.admins where user_id = auth.uid()),
    'ativo', coalesce(p.ativo, false) or exists (select 1 from public.admins where user_id = auth.uid()),
    -- compatibilidade com o site antigo
    'vinculo', case when coalesce(p.ativo, false) then 'aprovado' else 'nenhum' end,
    'empresa', 'Dorneles Mango Hidráulica');
end $$;

create or replace function public.criar_pedido(p_itens jsonb, p_obs text, p_categoria text default 'terminais')
returns uuid language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
  if not public.mfa_ok() then raise exception 'Confirme a verificação em duas etapas'; end if;
  if not public.pode_pedir() then raise exception 'Sua conta ainda não foi liberada pelo administrador'; end if;
  if not public.itens_validos(p_itens) then raise exception 'Itens inválidos'; end if;
  insert into public.pedidos(empresa_id, user_id, autor_nome, categoria, itens, obs)
    values ((select empresa_id from public.vinculos where user_id = auth.uid() and status = 'aprovado'),
            auth.uid(), (select nome from public.perfis where id = auth.uid()),
            coalesce(p_categoria, 'terminais'), p_itens, left(p_obs, 500))
    returning id into pid;
  return pid;
end $$;

-- Só o ADMINISTRADOR edita
create or replace function public.editar_pedido(p_id uuid, p_itens jsonb, p_obs text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.sou_admin() then raise exception 'Só o administrador pode editar pedidos'; end if;
  if not exists (select 1 from public.pedidos where id = p_id) then raise exception 'Pedido não encontrado'; end if;
  if not public.itens_validos(p_itens) then raise exception 'Itens inválidos: confira os códigos e as quantidades'; end if;
  update public.pedidos set itens = p_itens, obs = left(p_obs, 500) where id = p_id;
end $$;

-- Só o ADMINISTRADOR exclui
create or replace function public.excluir_pedido(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.sou_admin() then raise exception 'Só o administrador pode excluir pedidos'; end if;
  delete from public.pedidos where id = p_id;
end $$;

-- Leitura de foto: precisa estar liberado; limite de 60 por hora
create or replace function public.registrar_leitura() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.pode_pedir() then raise exception 'Sem permissão para pedidos'; end if;
  if (select count(*) from public.leituras_foto
      where user_id = auth.uid() and criado_em > now() - interval '1 hour') >= 60 then
    raise exception 'Limite de leituras por hora atingido';
  end if;
  insert into public.leituras_foto(user_id) values (auth.uid());
  delete from public.leituras_foto where criado_em < now() - interval '2 days';
end $$;

-- Painel do administrador: funcionários (com situação de acesso) e totais
create or replace function public.admin_painel() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.sou_admin() then raise exception 'Acesso negado'; end if;
  return jsonb_build_object(
    'empresas', '[]'::jsonb,
    'pessoas', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'nome', p.nome, 'email', u.email,
        'ativo', p.ativo, 'liberado_em', p.liberado_em,
        'pedidos', (select count(*) from public.pedidos x where x.user_id = p.id),
        'criado_em', p.criado_em,
        'online', coalesce(p.ultimo_acesso > now() - interval '3 minutes', false),
        'confirmado', u.email_confirmed_at is not null,
        'ultimo_login', u.last_sign_in_at,
        'duas_etapas', exists (select 1 from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified'),
        'bloqueado', coalesce(u.banned_until > now(), false),
        'admin', exists (select 1 from public.admins a where a.user_id = p.id),
        'voce', p.id = auth.uid()) order by p.ativo, p.nome)
      from public.perfis p join auth.users u on u.id = p.id
      where p.tipo = 'pessoa'), '[]'),
    'aguardando', (select count(*) from public.perfis where tipo = 'pessoa' and not ativo),
    'total_pedidos', (select count(*) from public.pedidos),
    'historico', coalesce((select jsonb_agg(jsonb_build_object('alvo', l.alvo_nome, 'acao', l.acao, 'quando', l.quando) order by l.quando desc)
      from (select * from public.admin_log order by quando desc limit 30) l), '[]')
  );
end $$;

-- Ações do administrador: liberar, suspender, bloquear, desbloquear, encerrar_sessoes, remover
create or replace function public.admin_acao(alvo uuid, acao text) returns void
language plpgsql security definer set search_path = '' as $$
declare nm text;
begin
  if not public.sou_admin() then raise exception 'Acesso negado'; end if;
  if acao not in ('liberar','suspender','remover','bloquear','desbloquear','encerrar_sessoes') then raise exception 'Ação inválida'; end if;
  if alvo = auth.uid() then raise exception 'Você não pode fazer isso na sua própria conta'; end if;
  if exists (select 1 from public.admins where user_id = alvo) then raise exception 'Não é possível agir sobre outro administrador'; end if;
  select p.nome into nm from public.perfis p where p.id = alvo;
  if nm is null then raise exception 'Conta não encontrada'; end if;

  if acao = 'liberar' then update public.perfis set ativo = true, liberado_em = now() where id = alvo; end if;
  if acao = 'suspender' then update public.perfis set ativo = false where id = alvo; end if;
  if acao in ('bloquear','encerrar_sessoes','remover') then delete from auth.sessions where user_id = alvo; end if;
  if acao = 'bloquear' then update auth.users set banned_until = 'infinity' where id = alvo; end if;
  if acao = 'desbloquear' then update auth.users set banned_until = null where id = alvo; end if;
  if acao = 'remover' then delete from auth.users where id = alvo; end if;

  insert into public.admin_log(admin_id, alvo_nome, acao) values (auth.uid(), nm, acao);
end $$;

-- ---------- 6. Permissões ----------
revoke execute on function public.pode_pedir(), public.pedidos_protege() from anon, public;
grant execute on function public.pode_pedir() to authenticated;
grant execute on function public.meu_estado(), public.criar_pedido(jsonb, text, text), public.editar_pedido(uuid, jsonb, text),
  public.excluir_pedido(uuid), public.registrar_leitura(), public.admin_painel(), public.admin_acao(uuid, text),
  public.sou_admin(), public.itens_validos(jsonb) to authenticated;

-- =====================================================================
-- Administrador: se ainda não tiver, rode (troque pelo seu e-mail):
-- insert into public.admins(user_id) select id from auth.users where email = 'seu-email@exemplo.com';
-- =====================================================================
