// Executar apenas na cópia descartável usada para gerar os instaladores de teste.
const fs = require('node:fs');
const nome = 'Pedidos Dorneles Teste';
const arquivo = 'apps/desktop/src-tauri/tauri.conf.json';
const config = JSON.parse(fs.readFileSync(arquivo));
config.productName = nome;
config.identifier = 'com.dornelesmango.pedidos.teste';
config.app.windows[0].title = nome;
config.bundle.createUpdaterArtifacts = false;
fs.writeFileSync(arquivo, JSON.stringify(config, null, 2));
// Uma troca que não acha o texto geraria um "teste" que instala por cima do app oficial: melhor parar aqui.
function trocar(caminho, pares) {
  let texto = fs.readFileSync(caminho, 'utf8');
  for (const [antes, depois] of pares) {
    if (!texto.includes(antes)) throw new Error(`Não achei ${JSON.stringify(antes)} em ${caminho}`);
    texto = texto.replaceAll(antes, depois);
  }
  fs.writeFileSync(caminho, texto);
}
trocar('apps/android/app/build.gradle', [['applicationId "com.dornelesmango.pedidos"', `applicationId "${config.identifier}"`]]);
trocar('apps/android/app/src/main/res/values/strings.xml', [['Pedidos Dorneles', nome], ['com.dornelesmango.pedidos', config.identifier]]);
fs.writeFileSync('app-src/atualizacao.js', '// Atualização automática desativada no teste.\n');
trocar('app-src/index.html', [['<main>', `<main><p class="msg warn">Teste ${config.version}. Os pedidos são gravados no banco da empresa.</p>`]]);
