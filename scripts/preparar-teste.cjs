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
const gradle = 'apps/android/app/build.gradle';
fs.writeFileSync(gradle, fs.readFileSync(gradle, 'utf8')
  .replace('applicationId "com.dornelesmango.pedidos"', 'applicationId "com.dornelesmango.pedidos.teste"'));
const strings = 'apps/android/app/src/main/res/values/strings.xml';
fs.writeFileSync(strings, fs.readFileSync(strings, 'utf8')
  .replaceAll('Pedidos Dorneles', nome).replaceAll('com.dornelesmango.pedidos', config.identifier));
fs.writeFileSync('app-src/atualizacao.js', '// Atualização automática desativada no teste.\n');
const html = 'app-src/index.html';
fs.writeFileSync(html, fs.readFileSync(html, 'utf8')
  .replace('<main>', `<main><p class="msg warn">Teste ${config.version} · Os pedidos são gravados no banco da empresa.</p>`));
