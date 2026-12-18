// Preencha com os dados do SEU projeto Supabase
// (botão Connect do projeto, ou Project Settings > Data API e > API Keys).
// A chave pública ("Publishable key" sb_publishable_... ou a antiga "anon public") pode ficar aqui:
// ela não dá acesso a nada sozinha, quem protege os dados são as regras do banco.
window.CONFIG = {
  SUPABASE_URL: 'COLE_AQUI_A_PROJECT_URL',        // ex.: https://abcdxyz.supabase.co
  SUPABASE_ANON_KEY: 'COLE_AQUI_A_CHAVE_ANON_PUBLIC',  // a Publishable key (ou anon). NUNCA a Secret/service_role
};
