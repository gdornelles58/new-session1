/* Faz o papel de raw.githubusercontent.com dentro da máquina de teste do Windows.
   node servidor.mjs <certificado.pem> <chave.pem> <windows.json> <instalador.exe>
   Só entrega o manifesto e o instalador; qualquer outro endereço responde 404. */
import https from 'node:https';
import { readFileSync } from 'node:fs';
const [cert, key, manifesto, instalador] = process.argv.slice(2).map((f) => readFileSync(f));
https.createServer({ cert, key }, (req, res) => {
  const corpo = req.url.endsWith('/windows.json') ? manifesto : req.url.endsWith('.exe') ? instalador : null;
  console.log(req.method, req.url, corpo ? corpo.length : 404);
  res.writeHead(corpo ? 200 : 404, { 'content-length': corpo?.length || 0 });
  res.end(corpo || undefined);
}).listen(443, '127.0.0.1', () => console.log('pronto'));
