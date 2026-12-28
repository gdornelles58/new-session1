# Pedidos Dorneles

**Versão 1.5.0** · Pedidos de mangueiras e de gaxetas e raspadores, mesa de pedidos com a ficha ao lado, compras por categoria sem somar peças com metros, fila de envio sem duplicar e telas novas em claro e escuro. Os arquivos `app-src/base.css`, `componentes.css` e `telas.css` são compartilhados entre Windows e Android. O banco precisa da migração [005_mangueiras_vedacoes.sql](supabase/migrations/005_mangueiras_vedacoes.sql) **antes** de publicar esta versão; a 1.3.0 e a 1.4.0 continuam funcionando com ela (ver [supabase/migrations](supabase/migrations/README.md)).

Para publicar uma versão oficial com atualização automática pelo GitHub Actions, execute o workflow manual `.github/workflows/publicar-versao.yml` com os Secrets `TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` e `ANDROID_KEYSTORE_BASE64` configurados em *Settings → Secrets and variables → Actions*.

O GitHub Actions gera instaladores de teste, um instalador manual do Windows e um APK oficial ainda sem assinatura, destinado apenas à preparação da distribuição. O fluxo não altera os manifestos de atualização automática. Para atualizar pelo canal oficial, use as chaves originais e confira as assinaturas antes de publicar.

Aplicativo interno de pedidos de terminais, mangueiras, vedações e engates da **Dorneles Mango Hidráulica**. O funcionário fotografa a caixinha do terminal, o app lê o código e converte para o código do fornecedor (Multi Conexões), e o pedido fica salvo no Supabase.

- **1 administrador** vê, edita e exclui **todos** os pedidos, com filtro por funcionário e data, copiar e WhatsApp, e libera ou suspende funcionários.
- **Cada funcionário** vê e cria **apenas os próprios** pedidos. Quem garante isso é o banco (RLS), não só a tela.

## Onde está cada coisa

| Pasta | O que é |
|---|---|
| `app-src/` | **A interface (HTML/CSS/JS), comum aos dois apps. É aqui que se edita.** `catalogo.js` (tabela de conversão), `lote.js` (fotos e quantidades), `app.js` (telas e regras), `mesa.js` (lista e ficha dos pedidos), `bancada.js` + `mangueiras.js` + `vedacoes.js` (pedidos de mangueiras, gaxetas e raspadores), `itens.js` (nome, soma e conferência de cada item), `pedidos.js` (fila de envio), `operacao.js` (compras, estoque e histórico), `base.css` + `componentes.css` + `telas.css` (visual), `movimento.js` (transições e avisos), `nav.js` (menu), `olho.js` (mostrar senha), `tema.js` (claro/escuro), `nativo.js` (links no app), `atualizacao.js` (aviso de versão nova), `imagens/` (fotos das categorias), `engates.js` + `engates-catalogo.json` + `imagens/engates/` (aba Engates / Pinos, catálogo Hidrauservice), `config.js` (endereço do Supabase), `vendor/supabase.js` (biblioteca do Supabase, local) |
| `apps/desktop/` | App **Windows** (Tauri). Configuração em `apps/desktop/src-tauri/tauri.conf.json` |
| `apps/android/` | App **Android** (Capacitor). Projeto Android Studio normal |
| `dist/atualizacao/` | Arquivos que os apps leem para saber se há versão nova |
| `scripts/catalogo-engates.py` | Importa de novo o catálogo da Hidrauservice (166 produtos, fotos) e atualiza o catálogo usado pela IA em `ler-foto/engates.ts` |
| `scripts/gerar-icones.py` | Refaz os ícones a partir de `marca/logo-dorneles.jpg` |
| `scripts/nova-versao.py` | Lança uma versão nova (gera, assina e publica em `dist/`) |
| `capacitor.config.json` | Configuração do Capacitor (`appId` `com.dornelesmango.pedidos`, `webDir` `app-src`) |
| `supabase/migrations/001_pedidos_por_usuario.sql` | Regras de acesso novas (administrador e funcionários). Rode depois de `servidor/supabase/schema.sql` |
| `supabase/migrations/002_admin_total.sql` | Sem contas de empresa: só pede quem o administrador liberou; ações Negar e Cadastrou; contador de cadastros aguardando. Rode depois da 001 |
| `servidor/supabase/functions/admin-contas/` | O administrador cria a conta de um funcionário, já liberada (usa a chave de serviço, que só existe no servidor do Supabase). Deploy: `npx supabase functions deploy admin-contas --project-ref ffacfcfinlkwkjeccvxo` |
| `servidor/supabase/functions/ler-foto/` | Função que lê a foto (exige login; aceita os apps Windows e Android). Modo padrão: código do terminal. `modo: "engates"`: os 3 a 5 itens do catálogo mais parecidos com a peça (`engates.ts`, gerado) |
| `servidor/web/` | **Site antigo (descontinuado)**: veja abaixo |
| `prototipo/` | Primeira versão (artefato do Claude), só para referência |

## Lançar uma versão nova (atualização automática)

Desde a versão 1.0.1, os apps procuram versão nova sozinhos: ao abrir e a cada 6 horas, e também pelo botão "Procurar atualização" em **Meus dados**. Eles leem `dist/atualizacao/windows.json` e `dist/atualizacao/android.json` aqui no GitHub.

- **Windows:** baixa o instalador novo, confere a assinatura digital (plugin `updater` do Tauri), instala por cima e reabre.
- **Android:** baixa o `.apk`, confere o SHA-256 e abre o instalador do Android. A pessoa toca em **Atualizar**. O Android só aceita se o `.apk` tiver a mesma assinatura da versão instalada.

Mudanças no Supabase (regras, funções, leitura de foto) valem na hora, sem versão nova. Versão nova só é preciso quando muda algo em `app-src/` ou em `apps/`.

**Como lançar:** edite `app-src/` e rode, em Linux (é como os arquivos de `dist/` foram gerados, cruzando para Windows com mingw-w64 e NSIS):
```
export TAURI_SIGNING_PRIVATE_KEY="$(cat /caminho/windows-atualizacao.key)"
export TAURI_SIGNING_PRIVATE_KEY_PASSWORD="$(cat /caminho/windows-atualizacao.senha.txt)"
python3 scripts/nova-versao.py 1.0.2 "O que mudou" --teste   # só gera, em dist-teste/ (ninguém recebe)
python3 scripts/nova-versao.py 1.0.2 "O que mudou" --pronto  # publica os mesmos arquivos do --teste, sem gerar de novo
python3 scripts/nova-versao.py 1.0.2 "O que mudou"           # ou: gera e publica em dist/ de uma vez
git add -A dist apps app-src && git add -f dist/*.zip && git commit -m "Versão 1.0.2" && git push
```
O script recusa número igual ou menor que o publicado, sobe a versão uma vez só (pode testar e depois publicar o mesmo número, desde que ninguém tenha instalado o teste; se instalou e o código mudou, publique um número maior, senão esse aparelho não atualiza), troca o `?v=` dos arquivos em `app-src/index.html` (para o WebView nunca usar CSS/JS antigo), gera o instalador e o `.apk` assinados, troca os arquivos de `dist/` e escreve os dois `.json`. Em poucos minutos depois do push, os apps instalados mostram "Nova versão disponível".

O `--pronto` é o caminho recomendado: o que chega aos aparelhos são os bytes que foram testados. Ele recusa se o código ou os pacotes mudaram desde o `--teste`.

**Se uma versão publicada der problema:** os apps só aceitam versão maior, então não dá para voltar o número. Corrija a partir da versão atual e publique um número maior (por exemplo 1.5.1). Se precisar voltar a interface inteira, troque só a pasta `app-src/` pela da versão boa (`git checkout <commit bom> -- app-src`) e deixe `apps/`, `package.json` e `scripts/` como estão: o Android só aceita um `versionCode` maior, e o script calcula o próximo a partir de `apps/` e de tudo o que já foi publicado, mesmo que os manifestos tenham voltado. Enquanto isso, para parar a distribuição na hora, volte só os dois arquivos de `dist/atualizacao/` ao conteúdo anterior e faça push: quem ainda não atualizou deixa de receber. Quem já atualizou continua com os dados: rascunhos e fila ficam no aparelho. Atenção: a 1.5.0 guarda cada pedido da fila separado, e a interface 1.4.0 ou anterior não lê esse formato: se voltar a interface inteira, os pedidos ainda não enviados ficam guardados mas não aparecem nem são enviados até uma versão com o `pedidos.js` da 1.5.0. Por isso, prefira corrigir para a frente e, se voltar a interface, mantenha esse arquivo. As migrações do banco continuam valendo com as versões 1.3.0 e seguintes, então não precisam ser desfeitas.

**Peso da interface:** a abertura lê 810 KB na 1.5.0 (550 KB na 1.4.0 e 511 KB na 1.3.0). O aumento vem das abas Mangueiras e Gaxetas e raspadores, da ficha de pedidos ao lado da lista e do CSS dos dois temas. Os arquivos ficam dentro do app instalado, sem download a cada abertura. No mesmo computador, a tela pronta leva cerca de 0,22 s na 1.5.0, igual à 1.3.0 (média de três aberturas, medida no Chromium). Por isso os arquivos seguem inteiros, sem etapa de compactação, que deixaria os erros mais difíceis de localizar.

**As chaves (guarde com cuidado, NUNCA no GitHub):**

| Arquivo | Para quê |
|---|---|
| `windows-atualizacao.key` + `windows-atualizacao.senha.txt` | Assinam as atualizações do Windows. A chave pública correspondente está em `tauri.conf.json` |
| `android-assinatura.keystore` (alias `androiddebugkey`, senha `android`) | Assina o `.apk`. Aponte para ele em `apps/android/keystore.properties` (modelo abaixo) |

`apps/android/keystore.properties` (já ignorado pelo git):
```
storeFile=/caminho/android-assinatura.keystore
storePassword=android
keyAlias=androiddebugkey
keyPassword=android
```
Se perder uma das chaves, os apps instalados param de aceitar atualização. Aí é preciso gerar chaves novas, e cada pessoa reinstala o app uma vez (no Android, desinstalando antes). A chave do Android é do tipo "debug" (é a mesma da 1.0.0, para ninguém precisar desinstalar). A Play Store não aceita esse tipo: para publicar na loja, gere uma chave nova.

**Gerar só para testar, sem publicar:**
- Windows, num PC com Windows, [Node.js 24+](https://nodejs.org) e [Rust](https://rustup.rs): `cd apps/desktop && npm install && npm run build`.
- Android, com o Android Studio: `npm install && npm run android:apk:release` (ou `npx cap open android`).

Os arquivos já compilados ficam em `dist/` (veja `dist/LEIA-ME.txt`).

## Primeira configuração do Supabase (uma vez)

1. No **SQL Editor**, rode `servidor/supabase/schema.sql` (se ainda não rodou) depois `supabase/migrations/001_pedidos_por_usuario.sql` e `supabase/migrations/002_admin_total.sql`.
2. Se ainda não é administrador, rode a linha do fim da migração com o seu e-mail.
3. Envie a função de foto de novo, porque ela agora aceita os apps: `npx supabase functions deploy ler-foto --project-ref ffacfcfinlkwkjeccvxo` (na pasta `servidor`).

Nunca coloque neste repositório a chave da Anthropic nem a chave `service_role` do Supabase: elas ficam só nos segredos do Supabase. A chave pública (`sb_publishable_...`) em `config.js` pode ficar, porque quem protege os dados são as regras do banco.

## Site público: DESCONTINUADO

O site `pedidosprecisos.netlify.app` (pasta `servidor/web`) foi substituído pelos apps. O código continua no repositório e não foi apagado. Para tirar o site do ar:

- **Painel**: app.netlify.com → projeto **pedidosprecisos** → **Project configuration** (ou **Site configuration**) → **General** → **Danger zone** → **Delete project**. Para só parar de publicar sem apagar: **Build & deploy** → **Continuous deployment** → **Stop builds**.
- **Terminal**: `npx netlify-cli login`, depois `npx netlify-cli sites:list` (anote o *ID* do pedidosprecisos) e `npx netlify-cli sites:delete ID_DO_SITE`.

Depois de apagar, tire `https://pedidosprecisos.netlify.app/**` de Supabase → Authentication → URL Configuration → Redirect URLs.
