-- =====================================================================
-- Pedidos de terminais: banco de dados (Supabase / PostgreSQL)
-- Cole este arquivo inteiro em Supabase > SQL Editor > New query > Run.
-- Só para banco novo. Depois dele rode as migrações de supabase/migrations, em ordem.
-- Se a migração 005 já está no banco, este arquivo para sem mudar nada: ele traria de volta regras antigas.
-- =====================================================================
do $$ begin
  if to_regprocedure('public.itens_erro(text,jsonb)') is not null then
    raise exception 'Este banco já tem a migração 005. Não rode schema.sql de novo: ele traz de volta regras antigas.';
  end if;
end $$;

-- ---------- TABELAS ----------
create table if not exists public.perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  tipo text not null check (tipo in ('pessoa','empresa')),
  nome text not null check (length(nome) between 2 and 120),
  ultimo_acesso timestamptz,
  consentimento_lgpd timestamptz not null default now(),
  criado_em timestamptz not null default now()
);

-- Dados pessoais: só a própria pessoa lê (nem o administrador do app)
create table if not exists public.dados_pessoais (
  user_id uuid primary key references auth.users(id) on delete cascade,
  dados jsonb not null default '{}'
);

create table if not exists public.empresas (
  id uuid primary key default gen_random_uuid(),
  dono_id uuid not null unique references auth.users(id) on delete cascade,
  nome text not null,
  codigo text not null unique,
  criado_em timestamptz not null default now()
);

-- Dados cadastrais da empresa: só a conta da empresa lê
create table if not exists public.empresa_dados (
  empresa_id uuid primary key references public.empresas(id) on delete cascade,
  cnpj text not null unique,
  dados jsonb not null default '{}'
);

create table if not exists public.vinculos (
  user_id uuid primary key references auth.users(id) on delete cascade,
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  status text not null default 'pendente' check (status in ('pendente','aprovado','recusado')),
  criado_em timestamptz not null default now()
);

create table if not exists public.pedidos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  autor_nome text not null,
  categoria text not null default 'terminais',
  itens jsonb not null,
  obs text,
  criado_em timestamptz not null default now()
);

alter table public.pedidos add column if not exists editado_em timestamptz;
alter table public.pedidos add column if not exists editado_por text;

create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table if not exists public.leituras_foto (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  criado_em timestamptz not null default now()
);

alter table public.perfis enable row level security;
alter table public.dados_pessoais enable row level security;
alter table public.empresas enable row level security;
alter table public.empresa_dados enable row level security;
alter table public.vinculos enable row level security;
alter table public.pedidos enable row level security;
alter table public.admins enable row level security;
alter table public.leituras_foto enable row level security;

-- ---------- FUNÇÕES DE APOIO ----------
-- Verificação em duas etapas: quem ativou precisa ter confirmado o código nesta sessão
create or replace function public.mfa_ok() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((auth.jwt()->>'aal') = 'aal2', false)
      or not exists (select 1 from auth.mfa_factors f
                     where f.user_id = auth.uid() and f.status = 'verified');
$$;

create or replace function public.dono_da_empresa(eid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.empresas e where e.id = eid and e.dono_id = auth.uid());
$$;

create or replace function public.membro_aprovado(eid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.vinculos v
                 where v.empresa_id = eid and v.user_id = auth.uid() and v.status = 'aprovado');
$$;

-- ---------- CADASTRO AUTOMÁTICO ----------
-- Quando alguém se cadastra, os dados vão para as tabelas protegidas
-- e são apagados dos "metadados" da conta.
create or replace function public.novo_usuario() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}');
  t text := m->>'tipo';
  n text := trim(m->>'nome');
  eid uuid;
  c text;
begin
  if t is null or t not in ('pessoa','empresa') then
    raise exception 'Tipo de cadastro inválido';
  end if;
  if coalesce((m->>'lgpd')::boolean, false) is not true then
    raise exception 'É preciso aceitar a política de privacidade';
  end if;
  insert into public.perfis(id, tipo, nome) values (new.id, t, n);
  if t = 'pessoa' then
    insert into public.dados_pessoais(user_id, dados) values (new.id, coalesce(m->'dados', '{}'));
  else
    loop
      c := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
      exit when not exists (select 1 from public.empresas where codigo = c);
    end loop;
    insert into public.empresas(dono_id, nome, codigo) values (new.id, n, c) returning id into eid;
    insert into public.empresa_dados(empresa_id, cnpj, dados)
      values (eid, regexp_replace(coalesce(m->'dados'->>'cnpj', ''), '\D', '', 'g'), coalesce(m->'dados', '{}'));
  end if;
  update auth.users set raw_user_meta_data = jsonb_build_object('tipo', t, 'nome', n) where id = new.id;
  return new;
end $$;

drop trigger if exists ao_criar_usuario on auth.users;
create trigger ao_criar_usuario after insert on auth.users
  for each row execute function public.novo_usuario();

-- ---------- REGRAS DE ACESSO (RLS) ----------
drop policy if exists perfis_ler on public.perfis;
create policy perfis_ler on public.perfis for select to authenticated using (
  public.mfa_ok() and (
    id = auth.uid()
    or exists (select 1 from public.vinculos v join public.empresas e on e.id = v.empresa_id
               where v.user_id = perfis.id and e.dono_id = auth.uid())
  ));

drop policy if exists dados_ler on public.dados_pessoais;
create policy dados_ler on public.dados_pessoais for select to authenticated
  using (user_id = auth.uid() and public.mfa_ok());
drop policy if exists dados_editar on public.dados_pessoais;
create policy dados_editar on public.dados_pessoais for update to authenticated
  using (user_id = auth.uid() and public.mfa_ok()) with check (user_id = auth.uid());

drop policy if exists empresas_ler on public.empresas;
create policy empresas_ler on public.empresas for select to authenticated using (
  public.mfa_ok() and (
    dono_id = auth.uid()
    or exists (select 1 from public.vinculos v where v.empresa_id = empresas.id and v.user_id = auth.uid())
  ));

drop policy if exists empdados_ler on public.empresa_dados;
create policy empdados_ler on public.empresa_dados for select to authenticated
  using (public.dono_da_empresa(empresa_id) and public.mfa_ok());

drop policy if exists vinculos_ler on public.vinculos;
create policy vinculos_ler on public.vinculos for select to authenticated using (
  public.mfa_ok() and (user_id = auth.uid() or public.dono_da_empresa(empresa_id)));
drop policy if exists vinculos_decidir on public.vinculos;
create policy vinculos_decidir on public.vinculos for update to authenticated
  using (public.dono_da_empresa(empresa_id) and public.mfa_ok())
  with check (public.dono_da_empresa(empresa_id) and status in ('aprovado','recusado'));
drop policy if exists vinculos_remover on public.vinculos;
create policy vinculos_remover on public.vinculos for delete to authenticated using (
  public.mfa_ok() and (user_id = auth.uid() or public.dono_da_empresa(empresa_id)));

drop policy if exists pedidos_ler on public.pedidos;
create policy pedidos_ler on public.pedidos for select to authenticated using (
  public.mfa_ok() and (public.dono_da_empresa(empresa_id) or public.membro_aprovado(empresa_id)));
-- Pedidos só entram pela função criar_pedido (sem regra de insert direto).
-- admins e leituras_foto: sem regras = ninguém acessa pela API.

-- Impede que a empresa mude a empresa de um vínculo
create or replace function public.trava_vinculo() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.user_id <> old.user_id or new.empresa_id <> old.empresa_id then
    raise exception 'Alteração não permitida';
  end if;
  return new;
end $$;
drop trigger if exists trava_vinculo on public.vinculos;
create trigger trava_vinculo before update on public.vinculos
  for each row execute function public.trava_vinculo();

-- ---------- FUNÇÕES QUE O APP CHAMA ----------
create or replace function public.meu_estado() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p public.perfis; r jsonb;
begin
  if auth.uid() is null then raise exception 'Não autenticado'; end if;
  if not public.mfa_ok() then return jsonb_build_object('mfa', true); end if;
  select * into p from public.perfis where id = auth.uid();
  r := jsonb_build_object('tipo', p.tipo, 'nome', p.nome,
         'admin', exists (select 1 from public.admins where user_id = auth.uid()));
  if p.tipo = 'empresa' then
    r := r || (select jsonb_build_object('empresa_id', e.id, 'empresa', e.nome, 'codigo', e.codigo)
               from public.empresas e where e.dono_id = auth.uid());
  else
    r := r || coalesce((select jsonb_build_object('empresa_id', e.id, 'empresa', e.nome, 'vinculo', v.status)
               from public.vinculos v join public.empresas e on e.id = v.empresa_id
               where v.user_id = auth.uid()), jsonb_build_object('vinculo', 'nenhum'));
  end if;
  return r;
end $$;

create or replace function public.heartbeat() returns void
language sql security definer set search_path = '' as $$
  update public.perfis set ultimo_acesso = now() where id = auth.uid();
$$;

create or replace function public.solicitar_vinculo(p_codigo text) returns text
language plpgsql security definer set search_path = '' as $$
declare eid uuid; enome text;
begin
  if not public.mfa_ok() then raise exception 'Confirme a verificação em duas etapas'; end if;
  if (select tipo from public.perfis where id = auth.uid()) <> 'pessoa' then
    raise exception 'Somente cadastro pessoal pode pedir vínculo';
  end if;
  select id, nome into eid, enome from public.empresas where codigo = upper(trim(p_codigo));
  if eid is null then raise exception 'Código de empresa não encontrado'; end if;
  insert into public.vinculos(user_id, empresa_id, status) values (auth.uid(), eid, 'pendente')
    on conflict (user_id) do update set empresa_id = excluded.empresa_id, status = 'pendente', criado_em = now();
  return enome;
end $$;

create or replace function public.criar_pedido(p_itens jsonb, p_obs text, p_categoria text default 'terminais')
returns uuid language plpgsql security definer set search_path = '' as $$
declare eid uuid; pid uuid; it jsonb;
begin
  if not public.mfa_ok() then raise exception 'Confirme a verificação em duas etapas'; end if;
  select empresa_id into eid from public.vinculos where user_id = auth.uid() and status = 'aprovado';
  if eid is null then raise exception 'Você ainda não foi aprovado por uma empresa'; end if;
  if not public.itens_validos(p_itens) then raise exception 'Itens inválidos'; end if;
  insert into public.pedidos(empresa_id, user_id, autor_nome, categoria, itens, obs)
    values (eid, auth.uid(), (select nome from public.perfis where id = auth.uid()),
            coalesce(p_categoria, 'terminais'), p_itens, left(p_obs, 500))
    returning id into pid;
  return pid;
end $$;

-- Confere a lista de itens de um pedido (usada ao criar e ao editar)
create or replace function public.itens_validos(p_itens jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare it jsonb;
begin
  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) not between 1 and 300 then return false; end if;
  for it in select * from jsonb_array_elements(p_itens) loop
    if jsonb_typeof(it) <> 'object' or (it->>'forn') is null or length(it->>'forn') not between 1 and 40
       or (it->>'qtd') !~ '^\d{1,6}$' or (it->>'qtd')::int < 1
       or length(coalesce(it->>'nosso','')) > 60 or length(coalesce(it->>'desc','')) > 200 then
      return false;
    end if;
  end loop;
  return true;
end $$;

-- A conta da EMPRESA edita um pedido dela (itens e observação). Fica registrado quem e quando.
create or replace function public.editar_pedido(p_id uuid, p_itens jsonb, p_obs text) returns void
language plpgsql security definer set search_path = '' as $$
declare eid uuid;
begin
  if not public.mfa_ok() then raise exception 'Confirme a verificação em duas etapas'; end if;
  select empresa_id into eid from public.pedidos where id = p_id;
  if eid is null or not public.dono_da_empresa(eid) then raise exception 'Só a conta da empresa pode editar este pedido'; end if;
  if not public.itens_validos(p_itens) then raise exception 'Itens inválidos: confira os códigos e as quantidades'; end if;
  update public.pedidos set itens = p_itens, obs = left(p_obs, 500), editado_em = now(),
         editado_por = (select nome from public.perfis where id = auth.uid())
   where id = p_id;
end $$;

-- A conta da EMPRESA apaga um pedido dela.
create or replace function public.excluir_pedido(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare eid uuid;
begin
  if not public.mfa_ok() then raise exception 'Confirme a verificação em duas etapas'; end if;
  select empresa_id into eid from public.pedidos where id = p_id;
  if eid is null or not public.dono_da_empresa(eid) then raise exception 'Só a conta da empresa pode excluir este pedido'; end if;
  delete from public.pedidos where id = p_id;
end $$;

-- Usada pela função de leitura de foto: confere permissão e limita 60 leituras por hora
create or replace function public.registrar_leitura() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.mfa_ok() then raise exception 'Confirme a verificação em duas etapas'; end if;
  if not exists (select 1 from public.vinculos where user_id = auth.uid() and status = 'aprovado') then
    raise exception 'Sem permissão para pedidos';
  end if;
  if (select count(*) from public.leituras_foto
      where user_id = auth.uid() and criado_em > now() - interval '1 hour') >= 60 then
    raise exception 'Limite de leituras por hora atingido';
  end if;
  insert into public.leituras_foto(user_id) values (auth.uid());
  delete from public.leituras_foto where criado_em < now() - interval '2 days';
end $$;

-- Registro de tudo que o administrador faz (quem, o quê, em quem, quando)
create table if not exists public.admin_log (
  id bigint generated always as identity primary key,
  admin_id uuid references auth.users(id) on delete set null,
  alvo_nome text not null,
  acao text not null,
  quando timestamptz not null default now()
);
alter table public.admin_log enable row level security;

create or replace function public.sou_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid()) and public.mfa_ok()
$$;

-- Painel do administrador geral: nomes, empresas, quem está online e a situação de cada conta.
-- O e-mail de login aparece (decisão do dono do app). CPF, CNPJ, telefone, endereço e senha NÃO saem daqui. Senha ninguém consegue ver:
-- o Supabase guarda só um "resumo" (hash bcrypt) que não pode ser desfeito.
create or replace function public.admin_painel() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.sou_admin() then raise exception 'Acesso negado'; end if;
  return jsonb_build_object(
    'empresas', coalesce((select jsonb_agg(jsonb_build_object(
        'id', e.dono_id, 'nome', e.nome, 'email', u.email, 'criado_em', e.criado_em,
        'funcionarios', (select count(*) from public.vinculos v where v.empresa_id = e.id and v.status = 'aprovado'),
        'pedidos', (select count(*) from public.pedidos x where x.empresa_id = e.id),
        'online', coalesce(p.ultimo_acesso > now() - interval '3 minutes', false),
        'confirmado', u.email_confirmed_at is not null,
        'ultimo_login', u.last_sign_in_at,
        'duas_etapas', exists (select 1 from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified'),
        'bloqueado', coalesce(u.banned_until > now(), false)) order by e.nome)
      from public.empresas e join public.perfis p on p.id = e.dono_id join auth.users u on u.id = e.dono_id), '[]'),
    'pessoas', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'nome', p.nome, 'email', u.email, 'empresa', e.nome, 'vinculo', coalesce(v.status, 'nenhum'),
        'criado_em', p.criado_em,
        'online', coalesce(p.ultimo_acesso > now() - interval '3 minutes', false),
        'confirmado', u.email_confirmed_at is not null,
        'ultimo_login', u.last_sign_in_at,
        'duas_etapas', exists (select 1 from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified'),
        'bloqueado', coalesce(u.banned_until > now(), false),
        'admin', exists (select 1 from public.admins a where a.user_id = p.id),
        'voce', p.id = auth.uid()) order by p.nome)
      from public.perfis p
      join auth.users u on u.id = p.id
      left join public.vinculos v on v.user_id = p.id
      left join public.empresas e on e.id = v.empresa_id
      where p.tipo = 'pessoa'), '[]'),
    'total_pedidos', (select count(*) from public.pedidos),
    'historico', coalesce((select jsonb_agg(jsonb_build_object('alvo', l.alvo_nome, 'acao', l.acao, 'quando', l.quando) order by l.quando desc)
      from (select * from public.admin_log order by quando desc limit 30) l), '[]')
  );
end $$;

-- Ações do administrador sobre uma conta (pessoa ou empresa).
--   remover           apaga a conta. Se for empresa, apaga também os pedidos dela e desfaz os vínculos.
--   bloquear          impede de entrar e derruba quem estiver conectado.
--   desbloquear       libera de novo.
--   encerrar_sessoes  desconecta a conta em todos os aparelhos (útil se a senha vazou:
--                     a pessoa entra de novo usando "Esqueci a senha").
-- Não age sobre você mesmo nem sobre outro administrador.
create or replace function public.admin_acao(alvo uuid, acao text) returns void
language plpgsql security definer set search_path = '' as $$
declare nm text;
begin
  if not public.sou_admin() then raise exception 'Acesso negado'; end if;
  if acao not in ('remover','bloquear','desbloquear','encerrar_sessoes') then raise exception 'Ação inválida'; end if;
  if alvo = auth.uid() then raise exception 'Você não pode fazer isso na sua própria conta'; end if;
  if exists (select 1 from public.admins where user_id = alvo) then raise exception 'Não é possível agir sobre outro administrador'; end if;
  select coalesce((select e.nome || ' (empresa)' from public.empresas e where e.dono_id = alvo), p.nome) into nm
    from public.perfis p where p.id = alvo;
  if nm is null then raise exception 'Conta não encontrada'; end if;

  if acao in ('bloquear','encerrar_sessoes','remover') then
    delete from auth.sessions where user_id = alvo;
  end if;
  if acao = 'bloquear' then update auth.users set banned_until = 'infinity' where id = alvo; end if;
  if acao = 'desbloquear' then update auth.users set banned_until = null where id = alvo; end if;
  if acao = 'remover' then delete from auth.users where id = alvo; end if;

  insert into public.admin_log(admin_id, alvo_nome, acao) values (auth.uid(), nm, acao);
end $$;

-- LGPD: a pessoa exclui a própria conta e todos os dados ligados a ela
create or replace function public.excluir_minha_conta() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.mfa_ok() then raise exception 'Não autorizado'; end if;
  delete from auth.users where id = auth.uid();
end $$;

-- ---------- PERMISSÕES ----------
revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon, public;
grant execute on function public.meu_estado(), public.heartbeat(), public.solicitar_vinculo(text),
  public.criar_pedido(jsonb, text, text), public.registrar_leitura(), public.admin_painel(),
  public.editar_pedido(uuid, jsonb, text), public.excluir_pedido(uuid), public.itens_validos(jsonb),
  public.admin_acao(uuid, text), public.sou_admin(),
  public.excluir_minha_conta(), public.mfa_ok(), public.dono_da_empresa(uuid), public.membro_aprovado(uuid)
  to authenticated;
grant execute on function public.novo_usuario() to supabase_auth_admin;
grant select, update on public.dados_pessoais to authenticated;
grant select on public.perfis, public.empresas, public.empresa_dados, public.pedidos to authenticated;
grant select, update, delete on public.vinculos to authenticated;
revoke all on public.admins, public.leituras_foto, public.admin_log from authenticated;

-- =====================================================================
-- DEPOIS de criar a sua conta pessoal no app, rode a linha abaixo
-- (troque pelo seu e-mail) para virar administrador geral:
--
-- insert into public.admins(user_id) select id from auth.users where email = 'seu-email@exemplo.com';
-- =====================================================================
