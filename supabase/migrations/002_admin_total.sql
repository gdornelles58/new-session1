-- =====================================================================
-- 002: administrador com controle total, sem contas de empresa
--  - Só faz pedido quem o administrador liberou (ou o próprio administrador).
--    O vínculo antigo com empresa não libera mais ninguém.
--  - O painel mostra também contas antigas de empresa, para o administrador remover.
--  - Ação "negar": recusa um cadastro que ainda aguarda liberação (apaga a conta).
--  - Ação "cadastrou": usada pela função admin-contas quando o administrador
--    cria a conta de um funcionário (a conta já nasce liberada).
--  - meu_estado devolve ao administrador quantos cadastros aguardam liberação
--    (nunca liberados; conta suspensa não entra na conta).
-- =====================================================================

create or replace function public.pode_pedir() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.mfa_ok() and (
    exists (select 1 from public.admins where user_id = auth.uid())
    or exists (select 1 from public.perfis where id = auth.uid() and tipo = 'pessoa' and ativo))
$$;

create or replace function public.meu_estado() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p public.perfis; adm boolean;
begin
  if auth.uid() is null then raise exception 'Não autenticado'; end if;
  if not public.mfa_ok() then return jsonb_build_object('mfa', true); end if;
  select * into p from public.perfis where id = auth.uid();
  adm := exists (select 1 from public.admins where user_id = auth.uid());
  return jsonb_build_object('tipo', p.tipo, 'nome', p.nome,
    'admin', adm,
    'ativo', adm or (coalesce(p.ativo, false) and p.tipo = 'pessoa'),
    'aguardando', case when adm then (select count(*) from public.perfis where tipo = 'pessoa' and not ativo and liberado_em is null) else 0 end,
    -- compatibilidade com o site antigo
    'vinculo', case when coalesce(p.ativo, false) then 'aprovado' else 'nenhum' end,
    'empresa', 'Dorneles Mango Hidráulica');
end $$;

create or replace function public.admin_painel() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.sou_admin() then raise exception 'Acesso negado'; end if;
  return jsonb_build_object(
    'empresas', '[]'::jsonb,
    'pessoas', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'nome', p.nome, 'email', u.email, 'tipo', p.tipo,
        'ativo', p.ativo, 'liberado_em', p.liberado_em,
        'pedidos', (select count(*) from public.pedidos x where x.user_id = p.id),
        'criado_em', p.criado_em,
        'online', coalesce(p.ultimo_acesso > now() - interval '3 minutes', false),
        'confirmado', u.email_confirmed_at is not null,
        'ultimo_login', u.last_sign_in_at,
        'duas_etapas', exists (select 1 from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified'),
        'bloqueado', coalesce(u.banned_until > now(), false),
        'admin', exists (select 1 from public.admins a where a.user_id = p.id),
        'voce', p.id = auth.uid())
        order by (p.tipo = 'pessoa' and not p.ativo and p.liberado_em is null) desc, p.tipo <> 'pessoa', p.nome)
      from public.perfis p join auth.users u on u.id = p.id), '[]'),
    'aguardando', (select count(*) from public.perfis where tipo = 'pessoa' and not ativo and liberado_em is null),
    'total_pedidos', (select count(*) from public.pedidos),
    'historico', coalesce((select jsonb_agg(jsonb_build_object('alvo', l.alvo_nome, 'acao', l.acao, 'quando', l.quando) order by l.quando desc)
      from (select * from public.admin_log order by quando desc limit 30) l), '[]')
  );
end $$;

-- Ações do administrador: liberar, negar, suspender, bloquear, desbloquear, encerrar_sessoes, remover, cadastrou
create or replace function public.admin_acao(alvo uuid, acao text) returns void
language plpgsql security definer set search_path = '' as $$
declare nm text; atv boolean;
begin
  if not public.sou_admin() then raise exception 'Acesso negado'; end if;
  if acao not in ('liberar','negar','suspender','remover','bloquear','desbloquear','encerrar_sessoes','cadastrou') then raise exception 'Ação inválida'; end if;
  if alvo = auth.uid() then raise exception 'Você não pode fazer isso na sua própria conta'; end if;
  if exists (select 1 from public.admins where user_id = alvo) then raise exception 'Não é possível agir sobre outro administrador'; end if;
  select p.nome, p.ativo into nm, atv from public.perfis p where p.id = alvo;
  if nm is null then raise exception 'Conta não encontrada'; end if;
  if acao = 'negar' and atv then raise exception 'Esta conta já foi liberada. Use Suspender ou Remover.'; end if;
  if acao = 'cadastrou' and exists (select 1 from public.pedidos where user_id = alvo) then raise exception 'Ação inválida'; end if;

  if acao in ('liberar','cadastrou') then update public.perfis set ativo = true, liberado_em = now() where id = alvo; end if;
  if acao = 'suspender' then update public.perfis set ativo = false where id = alvo; end if;
  if acao in ('bloquear','encerrar_sessoes','remover','negar') then delete from auth.sessions where user_id = alvo; end if;
  if acao = 'bloquear' then update auth.users set banned_until = 'infinity' where id = alvo; end if;
  if acao = 'desbloquear' then update auth.users set banned_until = null where id = alvo; end if;
  if acao in ('remover','negar') then delete from auth.users where id = alvo; end if;

  insert into public.admin_log(admin_id, alvo_nome, acao) values (auth.uid(), nm, acao);
end $$;

revoke execute on function public.pode_pedir(), public.meu_estado(), public.admin_painel(), public.admin_acao(uuid, text) from anon, public;
grant execute on function public.pode_pedir(), public.meu_estado(), public.admin_painel(), public.admin_acao(uuid, text) to authenticated;
