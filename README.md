# Pedidos Dorneles

Aplicativo interno de pedidos de terminais da **Dorneles Mango Hidráulica**. O funcionário fotografa a caixinha do terminal, o app lê o código e converte para o código do fornecedor (Multi Conexões), e o pedido fica salvo no Supabase.

- **1 administrador** vê, edita e exclui **todos** os pedidos, com filtro por funcionário e data, copiar e WhatsApp, e libera ou suspende funcionários.
- **Cada funcionário** vê e cria **apenas os próprios** pedidos. Quem garante isso é o banco (RLS), não só a tela.

## Onde está cada coisa

| Pasta | O que é |
|---|---|
| `app-src/` | **A interface (HTML/CSS/JS), comum aos dois apps. É aqui que se edita.** `catalogo.js` (tabela de conversão), `lote.js` (fotos e quantidades), `app.js` (telas e regras), `estilo.css` (visual), `nav.js` (menu), `olho.js` (mostrar senha), `tema.js` (claro/escuro), `nativo.js` (links no app), `config.js` (endereço do Supabase), `vendor/supabase.js` (biblioteca do Supabase, local) |
| `apps/desktop/` | App **Windows** (Tauri). Configuração em `apps/desktop/src-tauri/tauri.conf.json` |
| `apps/android/` | App **Android** (Capacitor). Projeto Android Studio normal |
| `capacitor.config.json` | Configuração do Capacitor (`appId` `com.dornelesmango.pedidos`, `webDir` `app-src`) |
| `supabase/migrations/001_pedidos_por_usuario.sql` | Regras de acesso novas (administrador e funcionários). Rode depois de `servidor/supabase/schema.sql` |
| `servidor/supabase/functions/ler-foto/` | Função que lê a foto (exige login; aceita os apps Windows e Android) |
| `servidor/web/` | **Site antigo (descontinuado)**: veja abaixo |
| `prototipo/` | Primeira versão (artefato do Claude), só para referência |

## Mudou algo na interface? Gere os apps de novo

Edite os arquivos de `app-src/` e depois:

**Windows (.exe)**: no PC com Windows, instale [Node.js 24+](https://nodejs.org) e [Rust](https://rustup.rs) (o instalador do Rust oferece as *Visual Studio Build Tools*: aceite), e rode:
```
cd apps/desktop
npm install
npm run build
```
O instalador sai em `apps/desktop/src-tauri/target/release/bundle/nsis/`.

**Android (.apk)**: com [Node.js 24+](https://nodejs.org) e o [Android Studio](https://developer.android.com/studio) instalados, rode:
```
npm install
npm run android:apk
```
O APK sai em `apps/android/app/build/outputs/apk/debug/app-debug.apk`. Para abrir no Android Studio: `npx cap open android`.

Os arquivos já compilados ficam em `dist/` (veja `dist/LEIA-ME.txt`).

## Primeira configuração do Supabase (uma vez)

1. No **SQL Editor**, rode `servidor/supabase/schema.sql` (se ainda não rodou) e depois `supabase/migrations/001_pedidos_por_usuario.sql`.
2. Se ainda não é administrador, rode a linha do fim da migração com o seu e-mail.
3. Envie a função de foto de novo, porque ela agora aceita os apps: `npx supabase functions deploy ler-foto --project-ref ffacfcfinlkwkjeccvxo` (na pasta `servidor`).

Nunca coloque neste repositório a chave da Anthropic nem a chave `service_role` do Supabase: elas ficam só nos segredos do Supabase. A chave pública (`sb_publishable_...`) em `config.js` pode ficar, porque quem protege os dados são as regras do banco.

## Site público: DESCONTINUADO

O site `pedidosprecisos.netlify.app` (pasta `servidor/web`) foi substituído pelos apps. O código continua no repositório e não foi apagado. Para tirar o site do ar:

- **Painel**: app.netlify.com → projeto **pedidosprecisos** → **Project configuration** (ou **Site configuration**) → **General** → **Danger zone** → **Delete project**. Para só parar de publicar sem apagar: **Build & deploy** → **Continuous deployment** → **Stop builds**.
- **Terminal**: `npx netlify-cli login`, depois `npx netlify-cli sites:list` (anote o *ID* do pedidosprecisos) e `npx netlify-cli sites:delete ID_DO_SITE`.

Depois de apagar, tire `https://pedidosprecisos.netlify.app/**` de Supabase → Authentication → URL Configuration → Redirect URLs.
