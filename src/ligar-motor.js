import { createBanco } from './banco.js';
import { createMotor } from './motor.js';

/** Motor desligado: nenhuma sessão é dele e não abre nenhuma; o resto do painel segue igual. */
export const MOTOR_DESLIGADO = Object.freeze({
  disponivel: () => false,
  conhece: () => false,
  modo: () => undefined,
  seq: () => 0,
  titulo: () => undefined,
  cartaoDaFilha: () => null,
  fonteDeComandos: async () => null,
  limparSobras: async () => {},
  semear() {},
  fecharTudo() {},
});

/**
 * Liga o banco e o motor (ADR 0006). Banco corrompido, disco cheio ou SDK faltando desligam só o motor: o servidor
 * sobe mesmo assim (senão o KeepAlive do launchd entra num ciclo de queda e o painel some também para as sessões
 * de terminal).
 * @param {{ arquivo: string, carregarSdk?: () => Promise<object>, onErro: (contexto: string, erro: Error) => void }} deps
 *   e o resto das dependências do createMotor (claudePath, permissions, store, transcriptOf)
 * @returns {Promise<{ banco: object | null, motor: object, query: Function | null, ferramentas: object | null }>} o `query` do SDK carregado, para
 *   a lista de comandos (src/comandos.js), e as `ferramentas` do SDK (o Checkup, src/checkup.js); null com o motor desligado
 */
export async function ligarMotor({ arquivo, carregarSdk = () => import('@anthropic-ai/claude-agent-sdk'), onErro, ...deps }) {
  let banco = null;
  try {
    const { query, getSessionMessages, createSdkMcpServer, tool } = await carregarSdk();
    banco = createBanco({ arquivo });
    // createSdkMcpServer e tool: o servidor `painel` das sessões de leitura (src/ferramentas-painel.js).
    const motor = createMotor({ ...deps, query, getSessionMessages, ferramentas: { createSdkMcpServer, tool }, banco, onErro });
    return { banco, motor, query, ferramentas: { createSdkMcpServer, tool } };
  } catch (erro) {
    onErro('motor desligado', erro);
    try {
      banco?.fechar();
    } catch {
      // Já está desligando: o erro que importa foi registrado acima.
    }
    return { banco: null, motor: MOTOR_DESLIGADO, query: null, ferramentas: null };
  }
}
