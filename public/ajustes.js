// Ajustes e Este aparelho: o que a janela do botão ⚙ mostra, conforme onde o painel está aberto. Puro, sem DOM.
// As quatro chaves valem para todas as Telas e só mudam no painel aberto no próprio Mac (o servidor recusa de outro
// lugar, src/actions.js). Fora do Mac, a janela vira a aba Este aparelho: os Avisos dele e as chaves só para ler.

export const CHAVES = Object.freeze([
  { key: 'chat', titulo: 'Mandar mensagens às sessões', dica: 'Campo de mensagem no detalhe. Chega marcada como vinda do painel.' },
  { key: 'launch', titulo: 'Abrir sessões pelo painel', dica: 'Botão Nova demanda e Demanda filha no detalhe.' },
  {
    key: 'closeRemove',
    titulo: 'Fechar e apagar sessões',
    dica: 'Só as abertas com claude --bg. Apagar remove a worktree e pede um segundo toque.',
  },
  {
    key: 'machines',
    titulo: 'Agir nas máquinas',
    dica: 'Limpar disco, encerrar processo no Mac e reiniciar container nas VPSs. Ver a Carga continua livre.',
  },
].map(Object.freeze));

// No Mac a janela é a do quadro "Web · Comando": as chaves e os Avisos deste aparelho numa lista só, sem título
// de seção (por isso os títulos vazios), o aviso do link logo depois, e então Parear e Sobre.
const NO_MAC = Object.freeze({
  titulo: 'Ajustes',
  subtitulo: 'Valem para todas as Telas e só mudam aqui no Mac. Desligado, o botão some das Telas.',
  chavesMudam: true,
  blocos: Object.freeze(['chaves', 'aparelho', 'aviso', 'escolha', 'woodpecker', 'auditoria', 'parear', 'sobre']),
  tituloDasChaves: '',
  tituloDoAparelho: '',
  notaDasChaves: '',
});

const FORA_DO_MAC = Object.freeze({
  titulo: 'Este aparelho',
  subtitulo: 'Os Avisos valem só para este aparelho.',
  chavesMudam: false,
  blocos: Object.freeze(['aparelho', 'chaves', 'aviso', 'escolha', 'woodpecker', 'auditoria', 'sobre']),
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
