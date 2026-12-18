// O nome exibido do Mac do painel: o `nomeLocal` do config.json, que chega em cada snapshot ("Mac" sem ele; ADR
// 0011). O id dele segue `mac` no banco e nas rotas; só o texto da tela muda.
let nome = 'Mac';

export const nomeLocal = () => nome;

/** Chamado pelo app.js a cada snapshot. */
export function definirNomeLocal(valor) {
  nome = typeof valor === 'string' && valor ? valor : 'Mac';
}
