// Função "ler-foto" (Supabase Edge Function).
// Recebe uma foto, confere se a pessoa pode fazer pedidos e pede ao Claude para:
//   - modo "terminais" (padrão): ler o código do terminal na caixinha ou na peça;
//   - modo "engates": comparar a peça com o catálogo de engates/pinos (engates.ts)
//     e devolver os 3 a 5 itens mais parecidos.
// Segredos (Supabase > Edge Functions > Secrets):
//   ANTHROPIC_API_KEY  obrigatório
//   ANTHROPIC_MODEL    opcional; sem ele (ou com valor inválido) usa MODELO_PADRAO
//   SITE_URL           opcional; endereço(s) do site que pode(m) chamar esta função (separados por vírgula).
//                      Os aplicativos Windows (Tauri) e Android (Capacitor) já são aceitos.
import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";
import { ENGATES } from "./engates.ts"; // gerado por scripts/catalogo-engates.py a partir de app-src/engates-catalogo.json

// Quem pode chamar esta função pelo navegador (CORS). A autenticação continua obrigatória
// para todos (passo 1 abaixo); isto só diz de quais "origens" o navegador aceita a resposta.
//   - o site (segredo SITE_URL; aceita vários separados por vírgula), se ainda existir;
//   - os aplicativos: Android/Capacitor (https://localhost) e Windows/Tauri (tauri.localhost).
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
const resposta = (cors: Record<string, string>) => (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const PROMPT_FOTO = "Você recebe a foto de uma caixinha de terminal hidráulico prensável (conexão de mangueira) OU do próprio terminal sem caixa.\nTarefa: descobrir o código do terminal no padrão interno da empresa.\n\nPadrão interno (família, ângulo opcional 45 ou 90, depois \"rosca-mangueira\" em traços de 2 dígitos):\n- FJ xx-xx: Fêmea giratória reta JIC 37° (fornecedor 100FJ)\n- FJ45 xx-xx: Fêmea giratória 45° JIC 37° (fornecedor 145FJ)\n- FJ90 xx-xx: Fêmea giratória 90° JIC 37° (fornecedor 190FJ)\n- MJ xx-xx: Macho fixo reto JIC 37° (fornecedor 100MJ)\n- FP xx-xx: Fêmea giratória reta BSP JIC (fornecedor 100FBJ)\n- FP90 xx-xx: Fêmea giratória 90° BSP JIC (fornecedor 190FBJ)\n- MM xx-xx Txx: Macho fixo reto métrico c/ rosca de vedação cone 24° (fornecedor 100MM)\n- FA xx-xx Txx: Fêmea reta DKO-DIN 2353 métrica (fornecedor 100FD)\n- FA45 xx-xx Txx: Fêmea 45° DKO-DIN 2353 métrica (fornecedor 145FD)\n- FA90 xx-xx Txx: Fêmea 90° DKO-DIN 2353 métrica (fornecedor 190FD)\n- OL xx-xx: Banjo métrico reto (olhal) (fornecedor 100BM)\n- OL90 xx-xx: Banjo métrico 90° (olhal) (fornecedor 190BM)\n- FM xx-xx: Fêmea reta giratória métrica boleada (fornecedor 100FM)\n- FM90 xx-xx: Fêmea 90° giratória métrica boleada (fornecedor 190FM)\n- MSP xx-xx: Macho fixo reto ORFS (fornecedor 100MO)\n- SP xx-xx: Fêmea giratória reta ORFS (fornecedor 100FO)\n- SP45 xx-xx: Fêmea giratória 45° ORFS (fornecedor 145FO)\n- SP90 xx-xx: Fêmea giratória 90° ORFS (fornecedor 190FO)\n- FB xx-xx: Fêmea giratória reta BSP vedação boleada 60° (fornecedor 100FB)\n- FB45 xx-xx: Fêmea giratória 45° BSP vedação boleada 60° (fornecedor 145FB)\n- FB90 xx-xx: Fêmea giratória 90° BSP vedação boleada 60° (fornecedor 190FB)\n- MN xx-xx: Macho fixo reto rosca NPTF (cônica) (fornecedor 100MN)\n- FL xx-xx 3000psi: Flange reto 3000 PSI (fornecedor 100F3)\n- FL45 xx-xx 3000psi: Flange 45° 3000 PSI (fornecedor 145F3)\n- FL90 xx-xx 3000psi: Flange 90° 3000 PSI (fornecedor 190F3)\n- FL xx-xx 6000psi: Flange reto 6000 PSI (fornecedor 100F6)\n- FL45 xx-xx 6000psi: Flange 45° 6000 PSI (fornecedor 145F6)\n- FL90 xx-xx 6000psi: Flange 90° 6000 PSI (fornecedor 190F6)\n- FL xx-xx 9000psi: Flange reto 9000 PSI Super Cat 14 mm (fornecedor 100F9)\n- FL45 xx-xx 9000psi: Flange 45° 9000 PSI Super Cat 14 mm (fornecedor 145F9)\n- FL90 xx-xx 9000psi: Flange 90° 9000 PSI Super Cat 14 mm (fornecedor 190F9)\n- MN XX - MJ XX: adaptador macho NPT × macho JIC (200NJ)\n- MO XX - MJ XX: adaptador macho O-ring × macho JIC (200OJ)\n- MM XX - MJ XX: adaptador macho métrico × macho JIC (200MJ)\n- MN XX - MN XX: niple duplo NPT (210N)\n- MJ XX - MJ XX: niple duplo JIC (210J)\n- IMBMJ XX-XX: adaptador macho BSP × macho JIC (200BJ)\nAlguns curvos 90° têm versão longa, marcada com L no final (ex.: FJ90 06-06 L).\n\nA etiqueta pode trazer o código do fornecedor (ex.: 100FJ-06-06, 190FD-16-06-T10). Nesse caso devolva-o exatamente como está.\nSe houver etiqueta: leia SOMENTE o código do terminal, ignore lote, marca, código de barras e outras palavras. Traços sempre com 2 dígitos (6 -> 06).\nSe não houver etiqueta: examine a peça (macho ou fêmea, porca giratória, cone JIC 37°, vedação boleada 60°, face plana ORFS com anel, rosca métrica DKO com tubo, rosca cônica NPT, banjo/olhal, flange, ângulo reto/45°/90°) e estime o código. Se as medidas forem estimadas, a confiança deve ser no máximo 0.5.\n\nResponda só JSON: {\"codigo\":\"string ou null\",\"origem\":\"etiqueta|peca\",\"confianca\":0.0-1.0,\"observacao\":\"frase curta em português\"}";

// Modo engates: o catálogo vai no texto (id | categoria | nome | ref | código | marca).
const LISTA_ENGATES = ENGATES.map((p) => [p.id, p.categoria, p.nome, p.ref, p.codigo, p.marca].join(" | ")).join("\n");
const IDS_ENGATES = new Set(ENGATES.map((p) => p.id));
const PROMPT_ENGATES = `Você recebe a foto de uma peça hidráulica/agrícola (engate rápido, pino, eixo, luva, flange, engrenagem, acessório de comando, adaptador ou cilindro).
Compare com o catálogo abaixo e escolha os 3 a 5 itens MAIS PARECIDOS com a peça da foto.
Observe: formato geral, macho ou fêmea, face plana ou esfera, tipo e medida de rosca (NPT cônica, BSP, métrica, UNF), estrias e quantidade de dentes, flange e furação, trava/pino, sextavado, tamanho aparente e marcações gravadas (código, marca, medida). Se houver código ou referência legível, priorize o item com esse código.
Para cada item dê "semelhanca" de 0 a 100 (100 = certeza de ser a mesma peça; medida só estimada pela foto = no máximo 70) e um "motivo" curto em português (até 15 palavras).
Ordene do mais parecido para o menos. Use somente ids que existem no catálogo. Em "observacao", uma frase curta sobre a foto (ex.: "Foto sem escala: confira a medida da rosca.").
Se a foto não mostrar uma peça desse tipo, devolva resultados vazio e explique em observacao.

CATÁLOGO (id | categoria | nome | ref | código | marca):
${LISTA_ENGATES}`;
const ESQUEMA_ENGATES = {
  type: "object",
  properties: {
    resultados: {
      type: "array",
      items: {
        type: "object",
        properties: { id: { type: "string" }, semelhanca: { type: "integer" }, motivo: { type: "string" } },
        required: ["id", "semelhanca", "motivo"],
        additionalProperties: false,
      },
    },
    observacao: { type: "string" },
  },
  required: ["resultados", "observacao"],
  additionalProperties: false,
};

const anthropic = new Anthropic(); // lê ANTHROPIC_API_KEY

// Modelo: configurável pelo segredo ANTHROPIC_MODEL. Só aceita um id no formato "claude-...";
// qualquer outra coisa cai no padrão, para um erro de digitação não derrubar a leitura.
const MODELO_PADRAO = "claude-opus-5-5";
const modeloCfg = (Deno.env.get("ANTHROPIC_MODEL") ?? "").trim();
const MODELO = /^claude-[a-z0-9.-]{3,60}$/.test(modeloCfg) ? modeloCfg : MODELO_PADRAO;

Deno.serve(async (req) => {
  const cors = corsPara(req.headers.get("Origin"));
  const json = resposta(cors);
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ erro: "Método não permitido" }, 405);

  // 1. Quem está pedindo? (o token vem do login do app)
  const supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: { user } } = await supa.auth.getUser();
  if (!user) return json({ erro: "Faça login de novo" }, 401);

  // 2. Pode fazer pedidos? (liberado pelo administrador, duas etapas ok, limite de 60 por hora)
  const { error: permErr } = await supa.rpc("registrar_leitura");
  if (permErr) return json({ erro: permErr.message }, 403);

  // 3. Foto
  let body: { imagem?: string; tipo?: string; modo?: string };
  try { body = await req.json(); } catch { return json({ erro: "Pedido inválido" }, 400); }
  const imagem = body.imagem ?? "";
  const tipo = ["image/jpeg", "image/png", "image/webp"].includes(body.tipo ?? "") ? body.tipo! : "image/jpeg";
  if (!imagem || imagem.length > 7_000_000 || !/^[A-Za-z0-9+/=]+$/.test(imagem)) {
    return json({ erro: "Foto inválida ou grande demais" }, 400);
  }

  // 4a. Modo engates: os itens do catálogo mais parecidos com a peça
  if (body.modo === "engates") {
    if (!ENGATES.length) return json({ erro: "Catálogo de engates ainda não carregado" }, 503);
    try {
      const resp = await anthropic.messages.create({
        model: MODELO,
        max_tokens: 16000,
        output_config: { effort: "medium", format: { type: "json_schema", schema: ESQUEMA_ENGATES } },
        messages: [{
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: tipo as "image/jpeg", data: imagem } },
            { type: "text", text: PROMPT_ENGATES },
          ],
        }],
      });
      if (resp.stop_reason === "refusal") return json({ resultados: [], observacao: "Não foi possível analisar esta foto. Procure pelo nome ou código." });
      if (resp.stop_reason === "max_tokens") return json({ resultados: [], observacao: "A análise não terminou. Tente outra foto." });
      const texto = resp.content.map((b) => (b.type === "text" ? b.text : "")).join("");
      let r: { resultados?: { id?: unknown; semelhanca?: unknown; motivo?: unknown }[]; observacao?: unknown };
      try { r = JSON.parse(texto); } catch { return json({ resultados: [], observacao: "Não consegui comparar a peça. Tente outra foto." }); }
      const vistos = new Set<string>();
      const resultados = (Array.isArray(r.resultados) ? r.resultados : [])
        .filter((x) => typeof x.id === "string" && IDS_ENGATES.has(x.id) && !vistos.has(x.id) && vistos.add(x.id))
        .slice(0, 5)
        .map((x) => ({
          id: x.id as string,
          semelhanca: Math.max(0, Math.min(100, Math.round(Number(x.semelhanca) || 0))),
          motivo: String(x.motivo ?? "").slice(0, 160),
        }));
      return json({ resultados, observacao: String(r.observacao ?? "").slice(0, 300) });
    } catch (e) {
      return erroAnthropic(e);
    }
  }

  // 4b. Modo terminais (padrão): leitura do código pelo Claude
  try {
    const resp = await anthropic.messages.create({
      model: MODELO,
      max_tokens: 16000,
      output_config: { effort: "medium" },
      messages: [{
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: tipo as "image/jpeg", data: imagem } },
          { type: "text", text: PROMPT_FOTO + "\nSe houver várias etiquetas, devolva um objeto com a chave etiquetas contendo um array de até 20 objetos nesse mesmo formato, um por etiqueta visível. Não invente etiquetas." },
        ],
      }],
    });
    if (resp.stop_reason === "refusal") return json({ codigo: null, origem: "etiqueta", confianca: 0, observacao: "Não foi possível analisar esta foto. Digite o código." });
    if (resp.stop_reason === "max_tokens") return json({ codigo: null, origem: "etiqueta", confianca: 0, observacao: "A leitura não terminou. Tente outra foto ou digite o código." });
    const texto = resp.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    const m = texto.match(/\{[\s\S]*\}/);
    if (!m) return json({ codigo: null, origem: "etiqueta", confianca: 0, observacao: "Não consegui ler o código." });
    type Leitura = { codigo?: unknown; origem?: unknown; confianca?: unknown; observacao?: unknown };
    let r: Leitura & { etiquetas?: Leitura[] };
    try { r = JSON.parse(m[0]); } catch { return json({ codigo: null, origem: "etiqueta", confianca: 0, observacao: "Não consegui ler o código." }); }
    const limpar = (r: Leitura) => ({
      codigo: typeof r.codigo === "string" ? r.codigo.slice(0, 40) : null,
      origem: r.origem === "peca" ? "peca" : "etiqueta",
      confianca: Math.max(0, Math.min(1, Number(r.confianca) || 0)),
      observacao: String(r.observacao ?? "").slice(0, 300),
    });
    const etiquetas = Array.isArray(r?.etiquetas) ? r.etiquetas.filter(Boolean).slice(0,20).map(limpar) : [];
    return json({...(etiquetas[0] || limpar(r || {})), etiquetas});
  } catch (e) {
    return erroAnthropic(e);
  }

  function erroAnthropic(e: unknown) {
    if (e instanceof Anthropic.RateLimitError) return json({ erro: "Muitas leituras agora. Tente em instantes." }, 429);
    if (e instanceof Anthropic.AuthenticationError) { console.error("Anthropic: chave inválida"); return json({ erro: "Serviço de leitura mal configurado" }, 502); }
    if (e instanceof Anthropic.NotFoundError) { console.error("Anthropic: modelo não encontrado", MODELO); return json({ erro: "Serviço de leitura mal configurado" }, 502); }
    if (e instanceof Anthropic.APIError) { console.error("Anthropic", e.status, e.message); return json({ erro: "Serviço de leitura indisponível" }, 502); }
    console.error(e);
    return json({ erro: "Erro ao ler a foto" }, 500);
  }
});
