# Como colocar o app de pedidos no ar

Este guia leva o app do protótipo para um sistema de verdade. Com ele, várias pessoas usam ao mesmo tempo, em celulares diferentes. Também passa a ter recuperação de senha por **e-mail** e por **SMS**.

Leva cerca de 1 hora. Não precisa instalar nada no computador: tudo é feito no navegador.

## O que você vai usar

| Serviço | Para quê | Custo |
|---|---|---|
| **Supabase** (supabase.com) | Servidor: logins, banco de dados, e-mails de senha, verificação em duas etapas | Grátis para começar. No plano grátis o projeto **pausa depois de 7 dias sem uso**. Para uso diário da empresa, o plano Pro custa US$ 25/mês. |
| **Netlify** (netlify.com) | Hospedar o site do app | Grátis |
| **Resend** (resend.com) ou **Brevo** (brevo.com) | Enviar os e-mails de "esqueci a senha" | Grátis até alguns milhares de e-mails por mês |
| **Twilio** (twilio.com) | SMS de recuperação de senha (opcional) | Pago por mensagem, perto de US$ 0,05 a 0,08 por SMS no Brasil |
| **Anthropic** (console.anthropic.com) | Ler o código na foto da caixinha | Pago por uso, poucos centavos por foto |

## Arquivos desta pasta

- `supabase/schema.sql`: cria o banco de dados e todas as regras de segurança.
- `supabase/functions/ler-foto/index.ts`: função que lê a foto da caixinha.
- `web/`: o site do app. É esta pasta que vai para o Netlify.
- `web/config.js`: onde você cola o endereço do seu Supabase.
- `web/manifest.json`, `web/sw.js`, `web/instalar.js` e `web/icones/`: fazem o app ser instalável no celular e no computador. Não precisa mexer.

---

## Passo 1: criar o projeto no Supabase

1. Entre em **supabase.com**, crie uma conta e ative a verificação em duas etapas da sua conta (Account > Security). **A conta do Supabase dá acesso a tudo. Proteja-a bem.**
2. Clique em **New project**.
   - Nome: `pedidos-terminais`
   - Região: **South America (São Paulo)**
   - Database password: gere uma senha forte e guarde.
3. Espere o projeto ficar pronto (1 a 2 minutos).

## Passo 2: criar o banco de dados

1. No menu da esquerda, abra **SQL Editor** e clique em **New query**.
2. Abra o arquivo `supabase/schema.sql`, copie **tudo** e cole no editor.
3. Clique em **Run**. Deve aparecer "Success".

## Passo 3: configurar login e senha

Em **Authentication**:

1. **Sign In / Providers > Email**:
   - deixe **Enable Email provider** ligado;
   - ligue **Confirm email**;
   - em "Minimum password length", coloque `10`;
   - em "Password requirements", escolha a opção com letras minúsculas, maiúsculas, números e símbolos.
2. **Multi-Factor**: confira se **TOTP** está ligado (vem ligado). É a verificação em duas etapas por app autenticador.
3. **Attack Protection**: ligue o **CAPTCHA** se quiser proteção extra contra robôs. Isso é opcional.

## Passo 4: e-mails de recuperação de senha

O Supabase manda só **2 ou 3 e-mails por hora** com o servidor dele. Para uso real, ligue um servidor de e-mail seu:

1. Crie conta no **Resend** (ou no Brevo) e verifique o seu domínio. Se não tiver domínio, use o Brevo com o seu e-mail.
2. Pegue os dados de SMTP: servidor, porta, usuário e senha.
3. No Supabase, vá em **Authentication > Emails > SMTP Settings**, ligue **Enable Custom SMTP** e preencha os dados.
4. Em **Authentication > Emails > Templates**, troque os textos para português:
   - **Confirm signup**:
     - Assunto: `Confirme seu cadastro`
     - Texto: `Olá! Toque no link para ativar sua conta de pedidos: {{ .ConfirmationURL }}`
   - **Reset password**:
     - Assunto: `Troca de senha`
     - Texto: `Recebemos um pedido para trocar sua senha. Toque no link para criar uma nova: {{ .ConfirmationURL }} Se não foi você, ignore este e-mail.`

## Passo 5 (opcional): recuperação por SMS

1. Crie conta no **Twilio**, compre um número e crie um **Messaging Service**.
2. No Supabase, vá em **Authentication > Sign In / Providers > Phone** e ligue o provedor.
3. Escolha **Twilio** e preencha **Account SID**, **Auth Token** e **Message Service SID**. Em "SMS Message", escreva: `Seu código de pedidos: {{ .Code }}`
4. **Desligue** a opção "Allow new users to sign up" do telefone. Assim o SMS serve só para recuperar a senha.

Depois disso, cada pessoa cadastra o celular dentro do app, em **Segurança > Cadastrar celular**. Aí "Esqueci a senha > Por SMS" passa a funcionar para ela.

## Passo 6: leitura da foto da caixinha

1. Entre em **console.anthropic.com** e crie uma conta.
2. Coloque crédito (US$ 5 já dá para centenas de fotos).
3. Vá em **API Keys** e crie uma chave. Copie a chave e guarde: ela só aparece uma vez.
4. No Supabase, vá em **Edge Functions > Secrets** e adicione:
   - `ANTHROPIC_API_KEY` = a chave que você copiou
   - `SITE_URL` = `https://pedidosprecisos.netlify.app` (o endereço do seu site). Este segredo é opcional: a função já vem com esse endereço.
   - `ANTHROPIC_MODEL` (opcional) = o modelo de IA que lê a foto, por exemplo `claude-opus-5-5`. Sem ele, a função usa `claude-opus-5-5`. Um valor que não comece com `claude-` é ignorado.
5. Vá em **Edge Functions > Deploy a new function > Via Editor**.
   - Nome da função: `ler-foto` (exatamente assim)
   - Apague o código de exemplo.
   - Cole todo o conteúdo de `supabase/functions/ler-foto/index.ts`.
   - Clique em **Deploy**.
   - Alternativa pelo terminal (na pasta `servidor` do repositório): `npx supabase login` e depois `npx supabase functions deploy ler-foto --project-ref ffacfcfinlkwkjeccvxo`.

## Passo 7: ligar o site ao seu Supabase

1. No Supabase, abra o seu projeto e pegue dois dados. O jeito mais fácil é o botão **Connect** no alto da página do projeto, que mostra os dois juntos. Se preferir pelo menu:
   - **Project URL** (algo como `https://abcdxyz.supabase.co`): engrenagem **Project Settings** → **Data API**. Em alguns painéis fica em **Project Settings** → **General**, campo **Project URL**, ou dá para montar trocando `abcdxyz` pelo **Project ID** (ou Reference ID) que aparece lá.
   - **Chave pública**: **Project Settings** → **API Keys**. Copie a **Publishable key** (começa com `sb_publishable_`). Se o seu painel mostrar a aba **Legacy API Keys**, a chave **anon public** de lá também serve.
   - **Nunca** use a **Secret key** nem a **service_role**: essas não podem ir para o site.
2. Abra `web/config.js` num editor de texto (o Bloco de Notas serve).
3. Troque `COLE_AQUI_A_PROJECT_URL` e `COLE_AQUI_A_CHAVE_ANON_PUBLIC` pelos dados copiados e salve.

A chave pública (publishable ou anon) pode ficar no site. Ela sozinha não abre nada: quem protege os dados são as regras do banco do passo 2.

O contato do responsável pelos dados (exigido pela LGPD) já está preenchido em `web/index.html`, na política de privacidade. Se mudar, procure `polContato` nesse arquivo.

## Passo 8: colocar o site no ar

1. Entre em **app.netlify.com/drop** (crie uma conta grátis).
2. **Arraste a pasta `web` inteira** para a página e espere terminar.
3. O Netlify mostra o endereço do site, por exemplo `https://nome-aleatorio.netlify.app`. Para trocar esse nome, vá em **Site configuration > Change site name**.
4. Volte ao Supabase:
   - **Authentication > URL Configuration**: coloque `https://pedidosprecisos.netlify.app` em **Site URL** e adicione `https://pedidosprecisos.netlify.app/**` em **Redirect URLs**.
   - **Edge Functions > Secrets**: confira se `SITE_URL` é `https://pedidosprecisos.netlify.app`. Se você mudar o endereço do site, troque aqui também.

Sempre que mudar algum arquivo da pasta `web`, arraste a pasta de novo em **Deploys** no Netlify.

## Passo 9: virar administrador geral

1. Abra o site e faça o seu **cadastro pessoal**.
2. Confirme pelo e-mail.
3. No Supabase, vá em **SQL Editor** e rode a linha abaixo, trocando pelo seu e-mail:

   ```sql
   insert into public.admins(user_id) select id from auth.users where email = 'seu-email@exemplo.com';
   ```

4. Saia do app e entre de novo. Agora aparece o **Painel** de administração. Ele mostra:
   - empresas e pessoas cadastradas, quem está online e o total de pedidos;
   - a situação de cada conta: e-mail confirmado ou não, último login, verificação em duas etapas, bloqueada ou não.

   E em cada conta você pode:
   - **Bloquear / Desbloquear**: impede a conta de entrar (você pode liberar depois);
   - **Desconectar**: tira a conta de todos os aparelhos (use se a senha vazou ou um celular foi perdido);
   - **Remover**: apaga a conta. Se for empresa, apaga também os pedidos dela e desfaz os vínculos dos funcionários. Pede confirmação duas vezes.

   Tudo que você faz fica no **Histórico do administrador**. Não dá para agir sobre a sua própria conta nem sobre outro administrador.

   **Senhas não podem ser vistas** por ninguém (nem pelo administrador, nem pelo Supabase): o sistema guarda só um código embaralhado. Quem esqueceu usa **Esqueci a senha**.

   CPF, e-mail, telefone, nascimento e endereço continuam fora do painel (LGPD).

   **Recomendado:** ative a **verificação em duas etapas** na sua conta de administrador (botão no fim do painel). Assim, mesmo que alguém descubra sua senha, não consegue remover cadastros.

**Atualizou o app?** Sempre que o arquivo `supabase/schema.sql` mudar, rode ele de novo inteiro no **SQL Editor** (pode rodar quantas vezes quiser, não apaga nada) e arraste a pasta `web` de novo no Netlify.

## Passo 10: instalar no celular e no computador

O app é um aplicativo instalável (PWA): o mesmo endereço vira um ícone no celular e no computador, abre em janela própria, sem barra do navegador, e continua abrindo mesmo com internet fraca. Ninguém precisa baixar nada da Play Store ou da App Store.

No menu do app aparece o botão **Instalar app**. Ele some quando o app já está instalado.

- **Android (Chrome):** toque em **Instalar app** e confirme. Ou use o menu ⋮ → **Instalar app**.
- **iPhone/iPad:** abra o site no **Safari**, toque em **Compartilhar** e depois em **Adicionar à Tela de Início**. O botão **Instalar app** mostra esse passo a passo.
- **Computador (Chrome ou Edge, Windows ou Mac):** clique em **Instalar app**, ou no ícone de instalar no fim da barra de endereço. O app ganha um atalho na área de trabalho e no menu Iniciar.

Para funcionar, o site precisa estar em **https**. O Netlify já entrega assim.

No computador e no Android, segurar ou clicar com o botão direito no ícone mostra o atalho **Novo pedido de terminais**.

Quando você subir uma versão nova do site, o app instalado se atualiza sozinho na próxima vez que for aberto com internet.

**O que fica guardado no aparelho:** só os arquivos do próprio app (telas, estilo, ícones). Login, pedidos e dados pessoais nunca ficam guardados pelo modo offline. Eles continuam vindo só do servidor protegido.

---

## Editar e excluir pedidos (conta da empresa)

Na conta da **empresa**, em **Pedidos da empresa**, cada pedido tem os botões **Editar** e **Excluir**:
- **Editar**: troca códigos, muda quantidades, tira ou inclui itens e muda a observação. O pedido mostra "editado em ... por ..." para todo mundo da empresa ver.
- **Excluir**: apaga o pedido (pede confirmação).

Funcionários só veem e copiam os pedidos; quem edita e exclui é só a conta da empresa. Isso é garantido pelo banco de dados, não só pela tela.

## Como fica o uso no dia a dia

1. **Empresa:** faz o cadastro na aba Empresa, confirma o e-mail e entra. No painel aparece o **código da empresa**.
2. **Funcionário:** faz o cadastro pessoal, confirma o e-mail, entra e digita o código da empresa.
3. **Empresa:** aprova o funcionário em "Pedidos de vínculo".
4. **Funcionário:** abre Terminais, tira a foto, confere o código, coloca a quantidade e gera o pedido. O pedido fica salvo para a empresa e pode ser copiado ou mandado por WhatsApp.

## O que protege os dados

- **Senhas:** o Supabase guarda as senhas com bcrypt. Ninguém consegue ver a senha, nem você.
- **Regras do banco (RLS):** o próprio banco de dados confere quem pode ver cada linha. Mesmo que alguém copie o site ou a chave pública, só vê o que a conta dele permite. Essas regras foram testadas:
  - quem é de fora não vê pedidos nem dados de ninguém;
  - funcionário pendente não consegue fazer pedido;
  - o administrador não consegue ler CPF, telefone nem endereço;
  - com a verificação em duas etapas ativada, sem o código nada abre.
- **Dados pessoais:** CPF, nascimento, celular e dados da empresa ficam em tabelas que só o dono lê.
- **Ações sensíveis:** criar pedido, pedir vínculo e o painel do administrador passam por funções que conferem a permissão no servidor.
- **Leitura de fotos:** limite de 60 por hora por pessoa e só para funcionários aprovados. A chave da Anthropic fica só no servidor.
- **Site:** cabeçalhos de segurança no arquivo `web/_headers` (bloqueiam scripts de outros sites e embutir o app em outra página), saída automática após 15 minutos parado e bloqueio do Supabase contra muitas tentativas de login.
- **LGPD:** a política de privacidade fica no app e o aceite é obrigatório no cadastro. Cada pessoa pode ver, copiar e excluir os próprios dados.

**Para ser honesto:** nenhum sistema é 100% à prova de hackers. Os pontos que mais dependem de você são:

1. **Proteger a conta do Supabase com duas etapas.** Quem entra nela vê tudo.
2. **Não compartilhar a chave da Anthropic** nem a senha do banco.
3. **Pedir que cada pessoa ative as duas etapas** no app.
