// A máscara dos segredos (spec-detalhe, decisão 9): o que vai à tela no Detalhe passa por aqui no servidor, sem como
// revelar. Formatos conhecidos viram ••••; `NOME=valor` com nome de segredo guarda o nome e esconde o valor. Puro.
import { basename } from 'node:path';

const OCULTO = '••••';
const NOME_DE_SEGREDO = String.raw`[A-Z0-9_]*(?:TOKEN|SECRET|PASSWORD|SENHA|KEY|PASS)[A-Z0-9_]*|(?:[a-z0-9]+_)*(?:token|secret|password|senha|key|pass)(?:_[a-z0-9]+)*`;
const TROCAS = Object.freeze([
  // A chave PEM inteira; cortada no meio (sem o END), até o fim do texto.
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, OCULTO],
  [/\bsk-ant-[\w-]+/g, OCULTO],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}/g, OCULTO],
  [/\bgithub_pat_\w+/g, OCULTO],
  [/\bAKIA[0-9A-Z]{16}\b/g, OCULTO],
  [/\bxox[abposr]-[A-Za-z0-9-]+/g, OCULTO],
  [/\bBearer\s+[\w.~+/=-]+/g, `Bearer ${OCULTO}`],
  // URL com senha: postgres://user:senha@host.
  [/\b([a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:)[^\s@/]+@/g, `$1${OCULTO}@`],
  // shortcut: o nome de segredo que não é segredo (SORT_KEY=nome) também some; aceito na spec.
  [new RegExp(String.raw`(?<![\w$.])(${NOME_DE_SEGREDO})=(?:"[^"]*"|'[^']*'|[^\s"'\`;&|]+)`, 'g'), `$1=${OCULTO}`],
]);
const ARQUIVO_DE_SEGREDO = /^(?:\.env.*|.+\.pem|.+\.key|credentials.*|segredos\.json)$/;

/** O texto com os segredos trocados por ••••. */
export function mascarar(texto) {
  return TROCAS.reduce((atual, [padrao, troca]) => atual.replace(padrao, troca), String(texto ?? ''));
}

/** Edit e Write num destes não mostram o conteúdo: .env*, *.pem, *.key, credentials*, segredos.json. */
export function arquivoDeSegredo(caminho) {
  return typeof caminho === 'string' && ARQUIVO_DE_SEGREDO.test(basename(caminho));
}
