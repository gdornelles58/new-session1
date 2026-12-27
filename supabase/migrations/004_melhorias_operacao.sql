begin;
-- Permite ao administrador excluir itens cadastrados incorretamente no estoque
-- (protegido pela policy estoque_admin: using (public.sou_admin())).
grant delete on public.estoque to authenticated;

-- Índices para filtros por etapa em aberto e categoria
create index if not exists pedidos_abertos_idx on public.pedidos(criado_em desc) where etapa < 4;
create index if not exists pedidos_categoria_idx on public.pedidos(categoria, criado_em desc);
commit;
