begin;
create or replace function public.itens_validos(p_itens jsonb) returns boolean
language plpgsql immutable set search_path='' as $$
declare i jsonb;
begin
 if jsonb_typeof(p_itens) is distinct from 'array' then return false; end if;
 if jsonb_array_length(p_itens) not between 1 and 300 then return false; end if;
 for i in select * from jsonb_array_elements(p_itens) loop
   if jsonb_typeof(i->'forn') is distinct from 'string' or length(trim(i->>'forn'))=0
      or length(i->>'forn')>40 or coalesce(i->>'qtd','') !~ '^[1-9][0-9]{0,5}$'
      or length(i->>'nosso')>60 or length(i->>'desc')>200 then return false; end if;
 end loop;
 return true;
end $$;
alter table public.pedidos add column etapa integer not null default 0 check(etapa between 0 and 4);
create index pedidos_ordem on public.pedidos(criado_em desc,id desc);
create table public.recibos_pedido(
 usuario uuid not null, chave uuid not null, pedido uuid not null, primary key(usuario,chave)
);
alter table public.recibos_pedido enable row level security;
revoke all on public.recibos_pedido from public,anon,authenticated;

-- A chave continua reservada mesmo se um administrador excluir o pedido.
create function public.registrar_pedido(p_usuario uuid,p_chave uuid,p_categoria text,p_itens jsonb,p_obs text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare pid uuid; resultado jsonb;
begin
 if auth.uid() is distinct from p_usuario or not public.pode_pedir() then raise exception 'Conta não liberada'; end if;
 if p_categoria not in ('terminais','engates') or p_categoria is null or not public.itens_validos(p_itens) then raise exception 'Confira os itens'; end if;
 insert into public.recibos_pedido values(p_usuario,p_chave,gen_random_uuid())
 on conflict do nothing returning pedido into pid;
 if found then
   insert into public.pedidos(id,user_id,autor_nome,categoria,itens,obs)
   values(pid,p_usuario,(select nome from public.perfis where id=p_usuario),p_categoria,p_itens,left(p_obs,500));
 else
   select pedido into pid from public.recibos_pedido where usuario=p_usuario and chave=p_chave;
 end if;
 select to_jsonb(p) into resultado from public.pedidos p where id=pid and user_id=p_usuario;
 return coalesce(resultado,jsonb_build_object('excluido',true,'id',pid));
end $$;

create table public.historico_pedido(
 seq bigint generated always as identity primary key, pedido uuid not null,
 momento timestamptz not null default now(), autor text, acao text, antes jsonb, depois jsonb
);
create index historico_por_pedido on public.historico_pedido(pedido,seq desc);
alter table public.historico_pedido enable row level security;
revoke all on public.historico_pedido from public,anon,authenticated;
grant select on public.historico_pedido to authenticated;
create policy leitura_admin on public.historico_pedido for select to authenticated using(public.sou_admin());
create function public.auditar_pedido() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' and new.etapa<>0 then raise exception 'Etapa inicial inválida'; end if;
 if tg_op='UPDATE' and new.etapa<>old.etapa and not public.sou_admin() then raise exception 'Acesso negado'; end if;
 insert into public.historico_pedido(pedido,autor,acao,antes,depois)
 values(coalesce(new.id,old.id),(select nome from public.perfis where id=auth.uid()),tg_op,to_jsonb(old),to_jsonb(new));
 return null;
end $$;
create trigger auditar after insert or update or delete on public.pedidos for each row execute function public.auditar_pedido();

create table public.estoque(
 categoria text check(categoria in ('terminais','engates')), codigo text check(length(trim(codigo)) between 1 and 40),
 fornecedor text not null check(length(trim(fornecedor)) between 1 and 100),
 saldo integer not null check(saldo>=0), minimo integer not null check(minimo>=0),
 primary key(categoria,codigo)
);
alter table public.estoque enable row level security;
revoke all on public.estoque from public,anon,authenticated;
grant select,insert,update on public.estoque to authenticated;
create policy estoque_admin on public.estoque for all to authenticated using(public.sou_admin()) with check(public.sou_admin());

create table public.correcoes_leitura(
 seq bigint generated always as identity primary key, momento timestamptz default now(),
 sugerido text not null check(length(sugerido)<=40), corrigido text not null check(length(corrigido)<=40),
 confianca real check(confianca between 0 and 1)
);
alter table public.correcoes_leitura enable row level security;
revoke all on public.correcoes_leitura from public,anon,authenticated;
grant insert(sugerido,corrigido,confianca),select on public.correcoes_leitura to authenticated;
create policy registrar_correcao on public.correcoes_leitura for insert to authenticated with check(public.pode_pedir());
create policy consultar_correcao on public.correcoes_leitura for select to authenticated using(public.sou_admin());
revoke execute on function public.auditar_pedido(),public.registrar_pedido(uuid,uuid,text,jsonb,text) from public,anon;
grant execute on function public.registrar_pedido(uuid,uuid,text,jsonb,text) to authenticated;

create function public.resumo_compras() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare resultado jsonb;
begin
 if not public.sou_admin() then raise exception 'Acesso negado'; end if;
 with pedidos as (
   select id,autor_nome,user_id,etapa,(criado_em at time zone 'America/Sao_Paulo')::date dia,itens
   from public.pedidos
 ), recentes as (
   select * from pedidos where dia >= (now() at time zone 'America/Sao_Paulo')::date-29
 ), linhas as (
   select dia,i->>'forn' codigo,(i->>'qtd')::bigint qtd from pedidos cross join lateral jsonb_array_elements(itens) i
   where dia>=date_trunc('month',now() at time zone 'America/Sao_Paulo')-interval '5 months'
 )
 select jsonb_build_object(
 'hoje',(select count(*) from recentes where dia=(now() at time zone 'America/Sao_Paulo')::date),
 'pendentes',(select count(*) from pedidos where etapa<4),
 'pecas',(select coalesce(sum(qtd),0) from linhas where dia>=(now() at time zone 'America/Sao_Paulo')::date-29),
 'produtos',(select jsonb_agg(t) from (select codigo as nome,sum(qtd) as valor from linhas where dia>=(now() at time zone 'America/Sao_Paulo')::date-29 group by 1 order by 2 desc limit 5)t),
 'meses',(select jsonb_agg(t) from (select to_char(dia,'YYYY-MM') as nome,sum(qtd) as valor from linhas group by 1 order by 1)t),
 'pessoas',(select jsonb_agg(t) from (select max(autor_nome) as nome,count(*) as valor from recentes group by user_id order by 2 desc limit 10)t)
 ) into resultado;
 return resultado;
end $$;
revoke execute on function public.resumo_compras() from public,anon;
grant execute on function public.resumo_compras() to authenticated;
commit;
