// Ajustes e Este aparelho: o que a janela do botão ⚙ mostra, conforme onde o painel está aberto. Puro, sem DOM.
// As quatro chaves valem para todas as Telas e só mudam no painel aberto no próprio Mac (o servidor recusa de outro
// lugar, src/actions.js). Fora do Mac, a janela vira a aba Este aparelho: os Avisos dele e as chaves só para ler.

export const CHAVES = Object.freeze([
  { key: 'chat', titulo: 'Mandar mensagens às sessões', dica: 'Campo de mensagem no detalhe. Chega marcada como vinda do painel.' },
  { key: 'launch', titulo: 'Abrir sessões pelo painel', dica: 'Botão Nova sessão e Nova filha no detalhe.' },
  {
    key: 'closeRemove',
    titulo: 'Fechar e apagar sessões',
    dica: 'Só as de segundo plano (abertas pelo painel ou com claude --bg). Apagar remove a worktree e pede um segundo toque.',
  },
  {
    key: 'machines',
    titulo: 'Agir nas máquinas',
    dica: 'Limpar disco, encerrar processo no Mac e reiniciar container nas VPSs. Ver a Carga continua livre.',
  },
].map(Object.freeze));

const NO_MAC = Object.freeze({
  titulo: 'Ajustes',
  subtitulo: 'Valem para todas as Telas. Desligado, o botão some delas.',
  chavesMudam: true,
  blocos: Object.freeze(['chaves', 'parear', 'aparelho', 'sobre']),
  tituloDasChaves: 'Chaves',
  tituloDoAparelho: 'Este aparelho',
  notaDasChaves: '',
});

const FORA_DO_MAC = Object.freeze({
  titulo: 'Este aparelho',
  subtitulo: 'Os Avisos valem só para este aparelho.',
  chavesMudam: false,
  blocos: Object.freeze(['aparelho', 'chaves', 'sobre']),
  tituloDasChaves: 'Ajustes do Mac',
  tituloDoAparelho: 'Avisos',
  notaDasChaves: 'Só mudam no painel aberto no próprio Mac.',
});

/**
 * A janela do botão ⚙. `noMac` vem do servidor (`canChange` de GET /api/settings); antes da resposta, ou se ela
 * falhar, vale a forma de fora do Mac: nada muda e o Parear não aparece.
 * @param {{ noMac?: boolean }} onde
 */
export function janelaDosAjustes({ noMac }) {
  return noMac === true ? NO_MAC : FORA_DO_MAC;
}
