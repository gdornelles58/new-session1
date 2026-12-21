// Preencha com os dados do SEU projeto Supabase
// (botão Connect do projeto, ou Project Settings > Data API e > API Keys).
// A chave pública ("Publishable key" sb_publishable_... ou a antiga "anon public") pode ficar aqui:
// ela não dá acesso a nada sozinha, quem protege os dados são as regras do banco.
window.CONFIG = {
  SUPABASE_URL: 'https://ffacfcfinlkwkjeccvxo.supabase.co',        // ex.: https://abcdxyz.supabase.co
  SUPABASE_ANON_KEY: 'sb_publishable_X5wywyjYgWE53xJEKnkG0w_9lTbpPck',  // a Publishable key (ou anon). NUNCA a Secret/service_role
  // Opcional: para onde os links de e-mail (cadastro / nova senha) apontam.
  // Vazio = "Site URL" do Supabase. No app, o funcionário copia o link do e-mail e cola na tela.
  REDIRECT_URL: '',
};
// Se trocar SUPABASE_URL, troque também o endereço na linha Content-Security-Policy do index.html.
