// src/comandos-rotas.js
// GET /api/comandos (spec do PR 5, 4.3): a lista do autocomplete, numa de três formas:
//   ?sessao=<id>             a de uma sessão (do motor: do próprio processo ou da pasta; de fora no Mac: da pasta)
//   ?mae=<id>                a da filha que a Nova demanda vai abrir (máquina da mãe, raiz do repositório dela)
//   ?maquina=<id>&pasta=<p>  a de uma pasta vista naquela máquina (a Nova demanda)
// Resposta: { itens: [{ nome, descricao, dica, origem }], chamaOClaude? }. Pede o token das Telas no cabeçalho. Sem
// `comandos` (motor desligado), a lista vem vazia.
import { MAC_ID } from './config.js';
import { sendJson, SESSION_ID } from './http.js';
import { projectRoot } from './state.js';

/**
 * @param {object} deps comandos (src/comandos.js, ou null), motor, store, maquinas() (os ids da escolha),
 *   pastas() (as linhas { maquina, caminho } das pastas cadastradas e das vistas), hasToken(req, url) e log(linha)
 */
export function createComandosRoutes({ comandos, motor, store, maquinas, pastas: pastasConhecidas, hasToken, log = () => {} }) {
  const erro = (res, status, texto) => sendJson(res, status, { success: false, error: texto });
  const responder = (res, itens, chamaOClaude = false) =>
    sendJson(res, 200, { success: true, data: { itens, ...(chamaOClaude && { chamaOClaude }) } });

  async function listar(res, alvo, { nativos, chamaOClaude = false }) {
    let lista;
    try {
      lista = await comandos.listar(alvo);
    } catch (error) {
      return erro(res, 502, error.message);
    }
    return responder(res, comandos.normalizar(lista, { nativos }), chamaOClaude);
  }

  async function daSessao(res, id) {
    if (motor.conhece(id)) {
      let fonte;
      try {
        fonte = await motor.fonteDeComandos(id);
      } catch (error) {
        log(`comandos da sessão ${id.slice(0, 8)}: ${error.message}`);
        return erro(res, 502, error.message);
      }
      if (!fonte) return responder(res, []);
      if (fonte.itens) return responder(res, comandos.normalizar(fonte.itens));
      return listar(res, fonte, { nativos: true });
    }
    const sessao = store.get(id);
    if (!sessao) return erro(res, 404, 'sessão não encontrada');
    // De fora: no Mac lista pela pasta, sem nativos (o Claude chama a skill); de outra máquina o painel não manda.
    if (sessao.machine) return responder(res, []);
    return listar(res, { maquina: MAC_ID, pasta: sessao.cwd }, { nativos: false, chamaOClaude: true });
  }

  /** A filha abre na máquina da mãe, na raiz do repositório dela (o POST /api/demandas ainda confere que a pasta é de um projeto). */
  function daFilha(res, id) {
    const mae = store.get(id);
    if (!mae || (mae.machine && !mae.motor)) return erro(res, 404, 'sessão mãe não encontrada');
    return daPasta(res, mae.machine ?? MAC_ID, projectRoot(mae.cwd));
  }

  function daPasta(res, maquina, pasta) {
    if (!maquinas().includes(maquina)) return erro(res, 400, 'escolha uma máquina da lista');
    const pastas = pastasConhecidas().filter((linha) => linha.maquina === maquina).map((linha) => linha.caminho);
    if (!pastas.includes(pasta)) return erro(res, 400, 'escolha uma pasta de projeto da lista');
    return listar(res, { maquina, pasta }, { nativos: true });
  }

  return {
    /** Devolve false quando o caminho não é desta rota. */
    async handle(req, res, url) {
      if (url.pathname !== '/api/comandos' || req.method !== 'GET') return false;
      if (!hasToken(req, url)) {
        erro(res, 401, 'token inválido');
        return true;
      }
      if (!comandos) {
        responder(res, []);
        return true;
      }
      const busca = url.searchParams;
      const sessao = busca.get('sessao');
      const mae = busca.get('mae');
      if (sessao !== null || mae !== null) {
        const id = sessao ?? mae;
        if (!SESSION_ID.test(id)) erro(res, 404, 'sessão não encontrada');
        else await (sessao !== null ? daSessao(res, id) : daFilha(res, id));
      } else if (busca.get('maquina') && busca.get('pasta')) {
        await daPasta(res, busca.get('maquina'), busca.get('pasta'));
      } else {
        erro(res, 400, 'diga a sessão, a mãe ou a máquina e a pasta');
      }
      return true;
    },
  };
}
