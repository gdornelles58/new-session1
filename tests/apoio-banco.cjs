// Banco em memória com o esquema do projeto e as mesmas permissões de fábrica do Supabase.
const fs = require('node:fs');
const { PGlite } = require('@electric-sql/pglite');
const ARQUIVOS = {
  base: 'servidor/supabase/schema.sql',
  '001': 'supabase/migrations/001_pedidos_por_usuario.sql',
  '002': 'supabase/migrations/002_admin_total.sql',
  '003': 'supabase/migrations/003_operacao.sql',
  '004': 'supabase/migrations/004_melhorias_operacao.sql',
  '005': 'supabase/migrations/005_mangueiras_vedacoes.sql',
};
const sql = (n) => fs.readFileSync(ARQUIVOS[n], 'utf8');
const CONTAS = Object.fromEntries(['admin', 'a', 'b', 'suspenso', 'novo'].map((c, n) => [c, `00000000-0000-4000-a000-00000000000${n + 1}`]));

async function banco(ate = '005', { sem = [] } = {}) {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role supabase_auth_admin;
    create schema auth; grant usage on schema auth to anon, authenticated;
    create table auth.users(id uuid primary key, raw_user_meta_data jsonb, email text, email_confirmed_at timestamptz, banned_until timestamptz, last_sign_in_at timestamptz);
    create table auth.mfa_factors(user_id uuid, status text);
    create table auth.sessions(user_id uuid);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('teste.uid', true), '')::uuid$$;
    create function auth.jwt() returns jsonb language sql stable as $$select '{}'::jsonb$$;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
    grant usage on schema public to anon, authenticated;`);
  for (const n of Object.keys(ARQUIVOS)) if ((n === 'base' || n <= ate) && !sem.includes(n)) await db.exec(sql(n));
  for (const [c, id] of Object.entries(CONTAS)) await db.query('insert into auth.users(id, raw_user_meta_data) values ($1, $2)', [id, { nome: 'Conta ' + c, lgpd: true }]);
  await db.query('update perfis set ativo = id = any($1)', [[CONTAS.admin, CONTAS.a, CONTAS.b]]);
  await db.query('insert into admins(user_id) values ($1)', [CONTAS.admin]);
  // Executa como a conta (ou 'anon'), com o papel e as regras de acesso dela.
  const como = async (conta, texto, valores = []) => {
    await db.query("select set_config('teste.uid', $1, false)", [CONTAS[conta] || '']);
    await db.exec('set role ' + (conta === 'anon' ? 'anon' : 'authenticated'));
    try {
      const r = await db.query(texto, valores);
      return r.rows.length ? r.rows : Array(r.affectedRows || 0).fill({});
    } finally {
      await db.exec('reset role');
    }
  };
  const enviar = (conta, categoria, itens, chave = crypto.randomUUID(), obs = '') =>
    como(conta, 'select registrar_pedido($1, $2, $3, $4, $5) p', [CONTAS[conta], chave, categoria, JSON.stringify(itens), obs]).then((r) => r[0].p);
  return { db, como, enviar, sql: (t, v) => db.query(t, v).then((r) => r.rows), aplicar: (n) => db.exec(sql(n)) };
}
module.exports = { banco, CONTAS };
