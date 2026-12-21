// admin-contas: o ADMINISTRADOR cria a conta de um funcionário, já liberada.
// - Quem chama precisa estar logado, ser administrador e ter passado pela
//   verificação em duas etapas (se tiver): conferido por sou_admin() no banco.
// - A chave de serviço (service_role) existe só aqui no servidor do Supabase,
//   nunca no aplicativo nem no GitHub.
// - O e-mail já nasce confirmado: não depende do envio de e-mail do Supabase.
import { createClient } from "npm:@supabase/supabase-js@2";

const SITE_PADRAO = "https://pedidosprecisos.netlify.app";
const ORIGENS_APPS = ["https://localhost", "capacitor://localhost", "http://tauri.localhost", "https://tauri.localhost", "tauri://localhost"];
const origem = (u: string) => { try { return new URL(u.trim()).origin; } catch { return ""; } };
const SITES = (Deno.env.get("SITE_URL") ?? SITE_PADRAO).split(",").map((x) => x.trim() === "*" ? "*" : origem(x)).filter(Boolean);
const PERMITIDAS = new Set([...SITES, ...ORIGENS_APPS]);
const corsPara = (o: string | null) => ({
  "Access-Control-Allow-Origin": SITES.includes("*") ? "*" : (o && PERMITIDAS.has(o) ? o : SITES[0] ?? ORIGENS_APPS[0]),
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});

// Chave de serviço: nome antigo (SUPABASE_SERVICE_ROLE_KEY) ou o novo formato (SUPABASE_SECRET_KEYS).
function chaveServico(): string {
  const antiga = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (antiga) return antiga;
  try {
    const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    return k.default ?? Object.values(k)[0] ?? "";
  } catch { return ""; }
}

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/i;
// Mesma regra de senha do aplicativo: 10+ caracteres com maiúscula, minúscula, número e símbolo.
const senhaOk = (s: string) => s.length >= 10 && s.length <= 72 && /[a-z]/.test(s) && /[A-Z]/.test(s) && /\d/.test(s) && /[^A-Za-z0-9]/.test(s);

Deno.serve(async (req) => {
  const cors = corsPara(req.headers.get("Origin"));
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: "Método não permitido" }, 405);

  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return json({ erro: "Faça login de novo." }, 401);
  const url = Deno.env.get("SUPABASE_URL")!;
  const usuario = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: eu, error: e1 } = await usuario.auth.getUser();
  if (e1 || !eu?.user) return json({ erro: "Faça login de novo." }, 401);
  const { data: admin, error: e2 } = await usuario.rpc("sou_admin");
  if (e2 || admin !== true) return json({ erro: "Só o administrador pode cadastrar funcionários." }, 403);

  let body: { nome?: unknown; email?: unknown; senha?: unknown };
  try { body = await req.json(); } catch { return json({ erro: "Pedido inválido." }, 400); }
  const nome = String(body.nome ?? "").trim().replace(/\s+/g, " ");
  const email = String(body.email ?? "").trim().toLowerCase();
  const senha = String(body.senha ?? "");
  if (nome.length < 3 || nome.length > 80) return json({ erro: "Escreva o nome completo do funcionário." }, 400);
  if (!EMAIL.test(email)) return json({ erro: "E-mail inválido." }, 400);
  if (!senhaOk(senha)) return json({ erro: "A senha precisa de 10 caracteres ou mais, com maiúscula, minúscula, número e símbolo." }, 400);

  const chave = chaveServico();
  if (!chave) return json({ erro: "Servidor sem a chave de serviço configurada." }, 500);
  const servico = createClient(url, chave, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: novo, error: e3 } = await servico.auth.admin.createUser({
    email, password: senha, email_confirm: true,
    user_metadata: { tipo: "pessoa", nome, lgpd: true, dados: {} },
  });
  if (e3 || !novo?.user) {
    const m = String(e3?.message ?? "");
    if (/already|registered|exists/i.test(m)) return json({ erro: "Já existe uma conta com este e-mail." }, 409);
    if (/password/i.test(m)) return json({ erro: "Senha fraca ou comum demais. Escolha outra." }, 400);
    console.error("createUser", m);
    return json({ erro: "Não foi possível criar a conta. Tente de novo." }, 500);
  }

  // Libera e registra no histórico em nome do administrador (admin_acao confere de novo se é admin).
  const { error: e4 } = await usuario.rpc("admin_acao", { alvo: novo.user.id, acao: "cadastrou" });
  if (e4) {
    console.error("admin_acao", e4.message);
    return json({ ok: true, id: novo.user.id, aviso: "Conta criada, mas não foi liberada. Use Liberar na lista." });
  }
  return json({ ok: true, id: novo.user.id });
});
