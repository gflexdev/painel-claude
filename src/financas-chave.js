// src/financas-chave.js
// A Chave de Finanças (ADR 0009): a visão Finanças só abre depois de o dono destravar com a passkey guardada no
// 1Password. O servidor confere a assinatura (WebAuthn, só com node:crypto) e devolve um cookie que vale 15 minutos;
// todas as rotas /api/financas* pedem esse cookie além do token das Telas.
// - A primeira chave só se cadastra no próprio Mac (http://localhost:<porta>). As outras pedem Finanças destravada:
//   no mesmo endereço, direto; em outro (o celular em painel.gflex.dev), por um link de uso único gerado no destravado.
// - A passkey vale para um endereço só (o rpId): 127.0.0.1 e IP da rede não servem, o navegador recusa.
// - As chaves públicas ficam em financas-chaves.json (0600); a sessão só na memória: reiniciar o painel trava.
// - Revogar uma chave: apague a linha dela em financas-chaves.json e reinicie o painel.
import { createHash, createPublicKey, randomBytes, timingSafeEqual, verify } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { readBody, sendJson } from './http.js';

export const SESSAO_MS = 15 * 60_000;
const DESAFIO_MS = 2 * 60_000;
export const CODIGO_MS = 10 * 60_000;
const MAX_CORPO = 16 * 1024;
export const COOKIE = 'financas';
const NOME_DO_RP = 'Finanças do painel';
/** Um dono só: o mesmo user.id em toda chave (o 1Password mostra "Finanças do painel" na lista). */
const USUARIO = Buffer.from('dono-do-painel').toString('base64url');
/** ES256 (o do 1Password), EdDSA e RS256: o que o Chrome pede por padrão. */
const ALGORITMOS = [-7, -8, -257];

const sha256 = (dados) => createHash('sha256').update(dados).digest();
const b64 = (texto) => Buffer.from(String(texto ?? ''), 'base64url');
const iguais = (a, b) => a.length === b.length && timingSafeEqual(a, b);

/** CBOR mínimo (RFC 8949) para o attestationObject e a chave COSE: inteiros, bytes, texto, listas e mapas. */
export function lerCbor(bytes) {
  let i = 0;
  const tamanho = (info) => {
    if (info < 24) return info;
    const n = { 24: 1, 25: 2, 26: 4 }[info];
    if (!n) throw new Error('CBOR fora do suportado');
    const valor = bytes.readUIntBE(i, n);
    i += n;
    return valor;
  };
  const item = () => {
    if (i >= bytes.length) throw new Error('CBOR incompleto');
    const inicial = bytes[i++];
    const tipo = inicial >> 5;
    const n = tamanho(inicial & 31);
    if (tipo === 0) return n;
    if (tipo === 1) return -1 - n;
    if (tipo === 2 || tipo === 3) {
      if (i + n > bytes.length) throw new Error('CBOR incompleto');
      const pedaco = bytes.subarray(i, i + n);
      i += n;
      return tipo === 2 ? Buffer.from(pedaco) : pedaco.toString('utf8');
    }
    if (tipo === 4) return Array.from({ length: n }, item);
    if (tipo === 5) {
      const mapa = new Map();
      for (let k = 0; k < n; k += 1) mapa.set(item(), item());
      return mapa;
    }
    if (tipo === 7 && n === 20) return false;
    if (tipo === 7 && n === 21) return true;
    throw new Error('CBOR fora do suportado');
  };
  const valor = item();
  return { valor, fim: i };
}

/** A chave COSE do autenticador em SPKI DER (o formato que o crypto.verify aceita). */
export function spkiDaCose(cose) {
  const kty = cose.get(1);
  const b = (k) => cose.get(k)?.toString('base64url');
  let jwk;
  if (kty === 2 && cose.get(-1) === 1) jwk = { kty: 'EC', crv: 'P-256', x: b(-2), y: b(-3) };
  else if (kty === 1 && cose.get(-1) === 6) jwk = { kty: 'OKP', crv: 'Ed25519', x: b(-2) };
  else if (kty === 3) jwk = { kty: 'RSA', n: b(-1), e: b(-2) };
  else throw new Error('tipo de chave não suportado');
  return createPublicKey({ key: jwk, format: 'jwk' }).export({ type: 'spki', format: 'der' });
}

/** authenticatorData: rpIdHash, flags, contador e (no cadastro) o id e a chave COSE da credencial. */
export function lerAuthData(dados) {
  if (dados.length < 37) throw new Error('authenticatorData curto');
  const r = { rpIdHash: dados.subarray(0, 32), presente: Boolean(dados[32] & 0x01), verificado: Boolean(dados[32] & 0x04), contador: dados.readUInt32BE(33) };
  if (dados[32] & 0x40) {
    const tam = dados.readUInt16BE(53);
    r.credencialId = Buffer.from(dados.subarray(55, 55 + tam));
    r.cose = lerCbor(dados.subarray(55 + tam)).valor;
  }
  return r;
}

/**
 * O endereço (origin) do pedido, se ele serve a uma passkey: o Endereço do painel pelo túnel, ou localhost:<porta> no
 * Mac. 127.0.0.1 e IP da rede: null (o navegador não aceita IP como rpId).
 */
export function origemDoPedido(req, { pelaPorta, hostDoTunel, porta }) {
  if (pelaPorta) return hostDoTunel ? `https://${hostDoTunel}` : null;
  return req.headers.host === `localhost:${porta}` ? `http://localhost:${porta}` : null;
}

function lerChaves(file) {
  try {
    const lidas = JSON.parse(readFileSync(file, 'utf8'));
    return Array.isArray(lidas) ? lidas.filter((c) => c && typeof c.id === 'string' && typeof c.rpId === 'string' && typeof c.chave === 'string') : [];
  } catch {
    return [];
  }
}

/**
 * @param {{ file: string, now?: () => number, aleatorio?: (n: number) => Buffer }} opcoes
 */
export function createChaveDeFinancas({ file, now = Date.now, aleatorio = randomBytes }) {
  let chaves = lerChaves(file);
  /** hash do cookie → vence em. */
  const sessoes = new Map();
  /** desafio (base64url) → { para, origem, vence }. */
  const desafios = new Map();
  /** O link de cadastro de uso único (como o pareamento): só o hash, um por vez. */
  let codigo = null;

  const gravar = () => {
    writeFileSync(`${file}.tmp`, `${JSON.stringify(chaves, null, 2)}\n`, { mode: 0o600 });
    renameSync(`${file}.tmp`, file);
  };
  const limpar = () => {
    const t = now();
    for (const [k, v] of sessoes) if (v <= t) sessoes.delete(k);
    for (const [k, v] of desafios) if (v.vence <= t) desafios.delete(k);
    if (codigo && codigo.vence <= t) codigo = null;
  };
  const rpIdDe = (origem) => new URL(origem).hostname;
  const doEndereco = (origem) => chaves.filter((c) => c.rpId === rpIdDe(origem));

  /** Vence em (ms) da sessão do cookie, ou null. */
  function sessao(cookie) {
    limpar();
    if (typeof cookie !== 'string' || !cookie) return null;
    return sessoes.get(sha256(cookie).toString('hex')) ?? null;
  }

  function abrirSessao() {
    const token = aleatorio(32).toString('base64url');
    const vence = now() + SESSAO_MS;
    sessoes.set(sha256(token).toString('hex'), vence);
    return { token, vence };
  }

  /** O desafio pendente que bate com o clientDataJSON; consumido aqui (uso único). */
  function conferirCliente(clientDataJSON, tipo, para, origem) {
    let dados;
    try {
      dados = JSON.parse(b64(clientDataJSON).toString('utf8'));
    } catch {
      return null;
    }
    limpar();
    const pendente = typeof dados?.challenge === 'string' ? desafios.get(dados.challenge) : null;
    if (!pendente) return null;
    desafios.delete(dados.challenge);
    if (dados.type !== tipo || pendente.para !== para || pendente.origem !== origem || dados.origin !== origem) return null;
    return pendente;
  }

  /** Quem pode cadastrar agora: a primeira chave no Mac; depois, só com Finanças destravada ou com o código. */
  function podeCadastrar({ origem, doMac, cookie, codigoDado }) {
    if (!origem) return false;
    if (!chaves.length) return doMac;
    if (sessao(cookie)) return true;
    limpar();
    return Boolean(codigo && typeof codigoDado === 'string' && codigoDado && iguais(sha256(codigoDado), codigo.hash) && codigo.origem === origem);
  }

  return {
    sessao,
    estado({ origem, doMac, cookie }) {
      const vence = sessao(cookie);
      return {
        destravada: Boolean(vence),
        /** Quanto falta, e não a hora: o relógio do aparelho pode não bater com o do Mac. */
        restaMs: vence ? vence - now() : 0,
        endereco: Boolean(origem),
        chaves: origem ? doEndereco(origem).length : 0,
        primeira: chaves.length === 0,
        podeCadastrar: podeCadastrar({ origem, doMac, cookie }),
        doMac,
      };
    },

    desafio({ para, origem, doMac, cookie, codigoDado }) {
      if (para !== 'cadastrar' && para !== 'destravar') return { erro: 'pedido inválido', status: 400 };
      if (!origem) return { erro: 'a passkey não funciona neste endereço. Abra pelo localhost ou pelo Endereço do painel', status: 409 };
      if (para === 'cadastrar' && !podeCadastrar({ origem, doMac, cookie, codigoDado })) return { erro: 'para cadastrar outra chave, destrave Finanças primeiro', status: 403 };
      if (para === 'destravar' && !doEndereco(origem).length) return { erro: 'nenhuma chave cadastrada neste endereço', status: 409 };
      limpar();
      const challenge = aleatorio(32).toString('base64url');
      desafios.set(challenge, { para, origem, vence: now() + DESAFIO_MS });
      const rpId = rpIdDe(origem);
      const ids = doEndereco(origem).map((c) => ({ type: 'public-key', id: c.id }));
      if (para === 'destravar') return { opcoes: { challenge, rpId, allowCredentials: ids, userVerification: 'required', timeout: DESAFIO_MS } };
      return {
        opcoes: {
          challenge,
          rp: { id: rpId, name: NOME_DO_RP },
          user: { id: USUARIO, name: 'financas', displayName: NOME_DO_RP },
          pubKeyCredParams: ALGORITMOS.map((alg) => ({ type: 'public-key', alg })),
          excludeCredentials: ids,
          authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
          attestation: 'none',
          timeout: DESAFIO_MS,
        },
      };
    },

    /** Cadastra a passkey (attestation "none": a chave vem do authenticatorData) e já destrava. null se recusou. */
    cadastrar({ origem, doMac, cookie, codigoDado, credencial }) {
      if (!podeCadastrar({ origem, doMac, cookie, codigoDado })) return null;
      if (!conferirCliente(credencial?.clientDataJSON, 'webauthn.create', 'cadastrar', origem)) return null;
      try {
        const { valor } = lerCbor(b64(credencial.attestationObject));
        const auth = lerAuthData(valor.get('authData'));
        if (!iguais(auth.rpIdHash, sha256(rpIdDe(origem))) || !auth.presente || !auth.verificado || !auth.credencialId) return null;
        const alg = auth.cose.get(3);
        if (!ALGORITMOS.includes(alg)) return null;
        const id = auth.credencialId.toString('base64url');
        if (chaves.some((c) => c.id === id)) return null;
        chaves.push({ id, rpId: rpIdDe(origem), alg, chave: spkiDaCose(auth.cose).toString('base64url'), contador: auth.contador, criadaEm: new Date(now()).toISOString() });
        gravar();
        if (!sessao(cookie)) codigo = null;
        return abrirSessao();
      } catch {
        return null;
      }
    },

    /** Confere a assinatura da passkey e abre a sessão de 15 minutos. null se recusou. */
    destravar({ origem, credencial }) {
      if (!origem) return null;
      const chave = doEndereco(origem).find((c) => c.id === credencial?.id);
      if (!chave || !conferirCliente(credencial?.clientDataJSON, 'webauthn.get', 'destravar', origem)) return null;
      try {
        const authData = b64(credencial.authenticatorData);
        const auth = lerAuthData(authData);
        if (!iguais(auth.rpIdHash, sha256(chave.rpId)) || !auth.presente || !auth.verificado) return null;
        const assinado = Buffer.concat([authData, sha256(b64(credencial.clientDataJSON))]);
        const publica = createPublicKey({ key: b64(chave.chave), format: 'der', type: 'spki' });
        if (!verify(chave.alg === -8 ? null : 'sha256', assinado, publica, b64(credencial.signature))) return null;
        // Contador: o 1Password manda sempre 0; quem manda um número tem que subir (uma cópia clonada repetiria).
        if ((auth.contador || chave.contador) && auth.contador <= chave.contador) return null;
        if (auth.contador) {
          chave.contador = auth.contador;
          gravar();
        }
        return abrirSessao();
      } catch {
        return null;
      }
    },

    travar(cookie) {
      if (typeof cookie === 'string' && cookie) sessoes.delete(sha256(cookie).toString('hex'));
    },

    /** O link de uso único para cadastrar a chave em outro endereço (o celular). Só com Finanças destravada. */
    codigoDeCadastro({ cookie, hostDoTunel }) {
      if (!sessao(cookie)) return { erro: 'destrave Finanças primeiro', status: 403 };
      if (!hostDoTunel) return { erro: 'sem Endereço do painel (config.json → tunnel.host)', status: 409 };
      const texto = aleatorio(16).toString('base64url');
      const vence = now() + CODIGO_MS;
      codigo = { hash: sha256(texto), origem: `https://${hostDoTunel}`, vence };
      return { url: `https://${hostDoTunel}/#/financas/chave/${texto}`, restaMs: CODIGO_MS };
    },
  };
}

/**
 * A Chave vale no painel de verdade: o da pasta padrão, ou qualquer um com o túnel no ar (aberto para fora). O painel
 * de teste (PAINEL_DIR próprio, só no Mac) não pede a passkey, para não travar o desenvolvimento.
 */
export const chaveDeFinancasLigada = ({ painelDir, tunel }) => !painelDir || tunel;

/** O valor do cookie de Finanças no pedido, ou ''. */
export function cookieDe(req) {
  const cabecalho = typeof req.headers.cookie === 'string' ? req.headers.cookie : '';
  for (const parte of cabecalho.split(';')) {
    const [nome, ...resto] = parte.trim().split('=');
    if (nome === COOKIE) return resto.join('=');
  }
  return '';
}

/** Só /api/financas: o cookie não vai às outras rotas. Secure no túnel (https); o localhost do Mac é http. */
const cookieDaSessao = (valor, maxAge, seguro) => `${COOKIE}=${valor}; Path=/api/financas; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${seguro ? '; Secure' : ''}`;

/**
 * Rotas da Chave (todas com o token das Telas): GET /api/financas/chave (o estado), POST …/desafio, …/cadastrar,
 * …/destravar, …/travar e …/codigo. `handle` devolve false quando a rota não é dela. Desligada (painel de teste), o
 * estado diz `semChave` e destravada.
 * @param {{ chave: ReturnType<typeof createChaveDeFinancas>, hasToken: Function, isLoopback: Function,
 *   pelaPorta: Function, hostDoTunel: () => string, porta: number, log?: Function }} deps
 */
export function createChaveRoutes({ ligada = true, chave, hasToken, isLoopback, pelaPorta, hostDoTunel, porta, log = () => {} }) {
  const contexto = (req) => ({
    origem: origemDoPedido(req, { pelaPorta: pelaPorta(req), hostDoTunel: hostDoTunel(), porta }),
    doMac: isLoopback(req),
    cookie: cookieDe(req),
  });
  const abrir = (res, req, sessao, texto) => {
    log(texto);
    res.setHeader('Set-Cookie', cookieDaSessao(sessao.token, SESSAO_MS / 1000, pelaPorta(req)));
    sendJson(res, 200, { success: true, data: { restaMs: SESSAO_MS } });
  };

  return {
    async handle(req, res, url) {
      if (!url.pathname.startsWith('/api/financas/chave')) return false;
      const acao = url.pathname.slice('/api/financas/chave'.length);
      const get = req.method === 'GET' && acao === '';
      if (!get && (req.method !== 'POST' || !['/desafio', '/cadastrar', '/destravar', '/travar', '/codigo'].includes(acao))) return false;
      if (!hasToken(req, url)) {
        req.resume();
        sendJson(res, 401, { success: false, error: 'token inválido' });
        return true;
      }
      if (!ligada) {
        req.resume();
        if (get) sendJson(res, 200, { success: true, data: { destravada: true, semChave: true } });
        else sendJson(res, 409, { success: false, error: 'a Chave de Finanças está desligada neste painel de teste' });
        return true;
      }
      const ctx = contexto(req);
      if (get) {
        req.resume();
        sendJson(res, 200, { success: true, data: chave.estado(ctx) });
        return true;
      }
      let corpo = {};
      try {
        corpo = JSON.parse((await readBody(req, MAX_CORPO)) || '{}') ?? {};
      } catch {
        sendJson(res, 400, { success: false, error: 'corpo inválido' });
        return true;
      }
      const codigoDado = typeof corpo.codigo === 'string' ? corpo.codigo : '';
      if (acao === '/desafio') {
        const r = chave.desafio({ ...ctx, para: corpo.para, codigoDado });
        if (r.erro) sendJson(res, r.status, { success: false, error: r.erro });
        else sendJson(res, 200, { success: true, data: r.opcoes });
      } else if (acao === '/cadastrar') {
        const sessao = chave.cadastrar({ ...ctx, codigoDado, credencial: corpo.credencial });
        if (sessao) abrir(res, req, sessao, 'Finanças: chave nova cadastrada');
        else {
          log('Finanças: cadastro de chave recusado');
          sendJson(res, 403, { success: false, error: 'o cadastro não foi aceito. Tente de novo (no celular, gere um link novo no painel do Mac)' });
        }
      } else if (acao === '/destravar') {
        const sessao = chave.destravar({ ...ctx, credencial: corpo.credencial });
        if (sessao) abrir(res, req, sessao, 'Finanças destravada');
        else {
          log('Finanças: destravar recusado');
          sendJson(res, 403, { success: false, error: 'a chave não foi aceita. Tente de novo' });
        }
      } else if (acao === '/travar') {
        chave.travar(ctx.cookie);
        res.setHeader('Set-Cookie', cookieDaSessao('', 0, pelaPorta(req)));
        sendJson(res, 200, { success: true, data: {} });
      } else {
        const r = chave.codigoDeCadastro({ cookie: ctx.cookie, hostDoTunel: hostDoTunel() });
        if (r.erro) sendJson(res, r.status, { success: false, error: r.erro });
        else sendJson(res, 200, { success: true, data: r });
      }
      return true;
    },
  };
}
