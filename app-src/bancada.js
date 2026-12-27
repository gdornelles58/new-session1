'use strict';
/* Motor comum das abas Mangueiras e Gaxetas e raspadores (em construção). */
window.Bancada = (A, tipo) => ({
  abrir() { A.$('v-' + tipo.secao).innerHTML = '<h1>' + A.esc(tipo.titulo) + '</h1>'; A.view(tipo.secao); },
  reset() {}, restaurar() {}, vazio: () => true,
});
