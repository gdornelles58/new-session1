/* Confere o instalador do Windows com a chave pública que está dentro do app, como o atualizador faz.
   node scripts/conferir-assinatura.cjs <instalador.exe> <arquivo.sig ou windows.json>
   Só lê: não usa a chave privada. Formato minisign: Ed25519 sobre o BLAKE2b-512 do arquivo. */
const fs = require('node:fs'),
  crypto = require('node:crypto'),
  path = require('node:path');

const linhas = (b64) => Buffer.from(b64.trim(), 'base64').toString('utf8').split(/\r?\n/);
function chavePublica(conf = path.join(__dirname, '../apps/desktop/src-tauri/tauri.conf.json')) {
  const b = Buffer.from(linhas(JSON.parse(fs.readFileSync(conf, 'utf8')).plugins.updater.pubkey)[1], 'base64');
  if (b.length !== 42 || b.subarray(0, 2).toString() !== 'Ed') throw new Error('Chave pública do atualizador em formato inesperado.');
  return { id: b.subarray(2, 10), chave: crypto.createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: b.subarray(10).toString('base64url') }, format: 'jwk' }) };
}
function conferir(arquivo, assinatura, publica = chavePublica()) {
  const [, corpo, comentario, global] = linhas(assinatura);
  const b = Buffer.from(corpo || '', 'base64'), tipo = b.subarray(0, 2).toString();
  if (b.length !== 74 || !['ED', 'Ed'].includes(tipo)) throw new Error('Assinatura em formato inesperado.');
  if (!b.subarray(2, 10).equals(publica.id)) throw new Error('A assinatura foi feita com outra chave: quem já tem o app recusaria esta atualização.');
  const dados = tipo === 'ED' ? crypto.createHash('blake2b512').update(arquivo).digest() : arquivo, assinado = b.subarray(10);
  if (!crypto.verify(null, dados, publica.chave, assinado)) throw new Error('A assinatura não confere com o instalador.');
  const texto = (comentario || '').replace(/^trusted comment: /, '');
  if (!crypto.verify(null, Buffer.concat([assinado, Buffer.from(texto)]), publica.chave, Buffer.from(global || '', 'base64'))) throw new Error('O comentário da assinatura foi alterado.');
  return texto;
}
module.exports = { conferir, chavePublica };
if (require.main === module) {
  const [exe, sig] = process.argv.slice(2);
  if (!exe || !sig) throw new Error('Uso: node scripts/conferir-assinatura.cjs <instalador.exe> <arquivo.sig ou windows.json>');
  const t = fs.readFileSync(sig, 'utf8');
  console.log('Assinatura confere: ' + conferir(fs.readFileSync(exe), sig.endsWith('.json') ? JSON.parse(t).platforms['windows-x86_64'].signature : t));
}
