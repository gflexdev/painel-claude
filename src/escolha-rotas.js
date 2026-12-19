// src/escolha-rotas.js
// Rotas da escolha da máquina: GET /api/escolha?projeto=<nome> (a sugestão para a Nova demanda, calculada na hora)
// e GET/POST /api/ajustes/escolha (os dois Ajustes da escolha). Todas pedem o token no cabeçalho; mudar os Ajustes
// pede também o próprio Mac: o host:porta vira um teste TCP disparado das VPSs, e o túnel não pode mudá-lo.
import { escolhaDoProjeto, sessoesPorMaquina } from './escolha-maquina.js';
import { readBody, sendJson } from './http.js';
import { redeDoProjeto } from './redes.js';

const MAX_BODY = 16 * 1024;
const CHAVES = Object.freeze(['testesDeRede', 'limiteDeSessoes']);
const ehObjeto = (valor) => Boolean(valor) && typeof valor === 'object' && !Array.isArray(valor);

/**
 * @param {object} deps projetos() (src/projetos.js#projetosDaEscolha), fichaDoCliente(nome) (os Blocos gravados, para
 *   a rede do Cliente), maquinas() (maquinasDaEscolha), sessoes()
 *   (store.all()), niveis() ({ id: { nivel, puxou } } da Carga), redes (src/redes.js), ajustes ({ get, set }),
 *   isOn(chave), isLoopback(req), hasToken(req, url) e log(linha)
 */
export function createEscolhaRoutes(deps) {
  const { projetos, fichaDoCliente, maquinas, sessoes, niveis, redes, ajustes, isOn, isLoopback, hasToken, log = () => {} } = deps;

  function escolha(res, nome) {
    const projeto = projetos().find((p) => p.nome.toLowerCase() === nome.toLowerCase());
    if (!projeto) return sendJson(res, 404, { success: false, error: 'projeto não encontrado' });
    const { limiteDeSessoes } = ajustes.get();
    return sendJson(res, 200, {
      success: true,
      data: escolhaDoProjeto({
        projeto,
        rede: redeDoProjeto(projeto.cliente, fichaDoCliente),
        maquinas: maquinas(),
        contagem: sessoesPorMaquina(sessoes()),
        limites: limiteDeSessoes,
        niveis: niveis(),
        estadoDaRede: redes.estado,
      }),
    });
  }

  const leitura = (req) => ({
    ...ajustes.get(),
    maquinas: maquinas().map(({ id, nome }) => ({ id, nome })),
    teste: redes.view(),
    canChange: isLoopback(req),
  });

  async function gravar(req, res) {
    if (!isLoopback(req)) {
      req.resume();
      return sendJson(res, 403, { success: false, error: 'para mudar os Ajustes, abra o painel no Mac' });
    }
    let corpo;
    try {
      corpo = JSON.parse((await readBody(req, MAX_BODY)) || '{}');
    } catch (error) {
      if (error.status) throw error;
      return sendJson(res, 400, { success: false, error: 'JSON inválido' });
    }
    const mudancas = ehObjeto(corpo) ? Object.fromEntries(CHAVES.filter((chave) => chave in corpo).map((chave) => [chave, corpo[chave]])) : {};
    if (!Object.keys(mudancas).length) return sendJson(res, 400, { success: false, error: 'nada para mudar' });
    // Chave com o tipo errado é recusada: o normalize a zeraria sem avisar.
    const errada = Object.keys(mudancas).find((chave) => !ehObjeto(mudancas[chave]));
    if (errada) return sendJson(res, 400, { success: false, error: `${errada} com formato inválido` });
    const salvo = ajustes.set(mudancas);
    redes.rodada().catch((erro) => log(`teste de rede depois dos Ajustes: ${erro?.message ?? erro}`));
    log(`escolha da máquina mudada pelo Mac: ${Object.keys(salvo.testesDeRede).length} testes de rede`);
    return sendJson(res, 200, { success: true, data: leitura(req) });
  }

  return {
    /** Devolve false quando o caminho não é destas rotas. */
    async handle(req, res, url) {
      const { pathname } = url;
      const ehEscolha = req.method === 'GET' && pathname === '/api/escolha';
      const ehAjustes = pathname === '/api/ajustes/escolha' && (req.method === 'GET' || req.method === 'POST');
      if (!ehEscolha && !ehAjustes) return false;
      if (!hasToken(req, url)) {
        req.resume();
        sendJson(res, 401, { success: false, error: 'token inválido' });
        return true;
      }
      if (ehEscolha) {
        if (isOn('launch')) escolha(res, url.searchParams.get('projeto') ?? '');
        else sendJson(res, 403, { success: false, error: 'desligado nos Ajustes' });
      } else if (req.method === 'GET') {
        sendJson(res, 200, { success: true, data: leitura(req) });
      } else {
        await gravar(req, res);
      }
      return true;
    },
  };
}
