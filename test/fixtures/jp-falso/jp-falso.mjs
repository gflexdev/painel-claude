#!/usr/bin/env node
// O plugin jp falso da Mesa (spec do PR 8, 4.2 critério 6): responde às chamadas que a Mesa faz (src/mesa-plugin.js)
// com o JSON no formato do jp 0.49.2 e o conteúdo do canvas (docs/redesign/mesa). O repositório é o basename de
// CLAUDE_PROJECT_DIR; os dados de cada um ficam em dados/<repositório>.json, compactos, e as linhas da Fila saem
// completas daqui. Os horários são relativos a agora, menos os da Ficha, que são os do canvas.
//   JP_FALSO_FORA=1     o Dev-flow não responde: o que fala com ele sai com código 3
//   JP_FALSO_FORA=<arquivo>  o mesmo, só enquanto o arquivo existir (liga e desliga com o painel de pé)
//   JP_FALSO_FORMATO=1  a Fila sai sem `mesa` (o "formato novo do plugin")
//   JP_FALSO_SEM_LOGIN=<arquivo>  enquanto o arquivo existir, o `whoami` recusa: o login da máquina venceu
//   JP_FALSO_RECUSA=1 (ou <arquivo>)  o `validated` e o `rejected` são recusados (saída 1), como com o Pipeline em curso
//   JP_FALSO_CI=<origem>  as execuções da Ficha apontam para esta origem no lugar de https://ci.example.com (o
//                         Woodpecker falso de test/fixtures/woodpecker-falso.mjs)
// O que muda com o uso (PR 9) fica no clone, em <clone>/.jp-falso/: o registro local das Sessões de passo
// (registros/<chave>.json, como o session.sh de verdade, que o teste escreve e apaga), o que foi descartado, os eventos
// de cada PR (eventos.json, o `events <pr>`).
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DADOS = join(dirname(fileURLToPath(import.meta.url)), 'dados');
const DONO = 'onebeatco';
const VOCE = 'eu';
const MIN = 60_000;
const ler = (arquivo) => JSON.parse(readFileSync(join(DADOS, arquivo), 'utf8'));
const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

/** O estado de cada linha da Fila, com os textos do jp. */
const ESTADOS = {
  '3': { acao: 'self_review', comando: 'pr-self-review', label: 'par aberto, self-review pendente', rotulo: 'self-review pendente', papel: 'author' },
  '4': { acao: 'handle_round', comando: 'pr-answer', label: 'rodada de review aguardando tratamento', rotulo: 'rodada 1 para tratar', papel: 'author' },
  '4a': { acao: 'review', comando: 'pr-review', label: 'aguardando o review do revisor', rotulo: '1ª rodada', papel: 'maintainer' },
  '5': { acao: 'release_staging', comando: 'aguardar o merge do PR de HML pelo revisor', label: 'revisado e aprovado, aguardando o revisor merjar o PR de HML', rotulo: 'aprovado', papel: 'maintainer' },
  '5c': { acao: 'follow_staging', comando: 'flow pipeline', label: 'HML merjado, a Publicação aguarda o Pipeline de homologação (rodando, por começar ou falho)', rotulo: 'Pipeline em HML', papel: 'maintainer' },
  '6': { acao: 'validate', comando: 'flow validate', label: 'em homolog, aguardando validação', rotulo: 'validar em HML', papel: 'author' },
  '6b': { acao: 'release_production', comando: 'avisar o revisor para merjar o PR de PROD', label: 'validado em homolog, aguardando liberação de produção', rotulo: 'validado', papel: 'maintainer' },
};
const ESTADO_DO_GRUPO = { revisar: '4a', publicarHml: '5', publicarProd: '6b', comAutores: '6' };

/** "2d", "40h", "<1h" → há quanto tempo, em ms. */
function idade(parada) {
  const [, n, unidade] = /^(\d+)([dh])$/.exec(parada) ?? [];
  if (!n) return 30 * MIN;
  return Number(n) * (unidade === 'd' ? 24 * 60 : 60) * MIN;
}

function espera(e, daqui) {
  if (!e) return { em_espera: false, segura: 0, raizes: [] };
  const ambiente = e.ambiente ?? 'HML';
  const pr = e.numero ? { repo: e.repo, numero: e.numero } : null;
  return {
    em_espera: true,
    segura: 0,
    raizes: [pr ? { tipo: 'pr', ...pr } : { tipo: 'author', id: `${daqui}#${e.branch}`, repo: daqui, numero: e.prDaqui, login: e.login }],
    ambiente,
    linhas: [{
      ordem: 1, ambiente, oque: e.oque, situacao: pr ? 'pending' : 'not_verified',
      quem: pr ? `${e.repo.split('/')[1]}#${e.numero}` : `@${e.login} (dependência sem PR)`,
      texto: e.texto ?? "cites no PR: stays not verified until this line's dependency_met event", pr,
    }],
    cobranca: { papel: 'author', login: e.login },
  };
}

function linha(bruta, grupo, repo, agora) {
  const url = `https://github.com/${repo}`;
  const state = bruta.state ?? ESTADO_DO_GRUPO[grupo];
  const { papel, ...textos } = ESTADOS[state];
  const sua = papel === 'maintainer';
  const branch = bruta.branch ?? `feat/change-${bruta.prod}`;
  return {
    branch, titulo: bruta.titulo, hml: bruta.hml, prod: bruta.prod, review: bruta.hml, base_review: 'staging', autor: bruta.autor,
    state, label: textos.label, comando: textos.comando, acao: textos.acao, rotulo: bruta.rotulo ?? textos.rotulo, rodadas: bruta.rodadas ?? 0,
    vez: { papel, sua, texto: sua ? 'the Turn is yours' : `the Turn is @${bruta.autor}'s` },
    desde: iso(agora - idade(bruta.parada)), parada: bruta.parada,
    urls: { hml: `${url}/pull/${bruta.hml}`, prod: `${url}/pull/${bruta.prod}` },
    migracao_manual: false, alerta: false, origem: 'open',
    conjunto: bruta.bundle ? { membros: 2, previstos: 0, validados: null, sem_validado: [], elegiveis: [] } : null,
    espera: espera(bruta.espera && { ...bruta.espera, branch, prDaqui: bruta.prod }, repo), em_preparo: false,
  };
}

/** flow-queue.mjs --summary: o topo da Fila e as quatro listas da `mesa`. */
function fila(repo, dados, agora) {
  const url = `https://github.com/${DONO}/${repo}`;
  const mesa = { alerta: [] };
  for (const grupo of Object.keys(ESTADO_DO_GRUPO)) mesa[grupo] = (dados.fila[grupo] ?? []).map((l) => linha(l, grupo, `${DONO}/${repo}`, agora));
  const linhas = Object.values(mesa).flat();
  const resumo = {
    viewer: VOCE, repo: linhas.some((l) => l.espera.em_espera) ? `${DONO}/${repo}` : null, now: iso(agora), total: linhas.length, bots: 0,
    souRevisor: true, urlRepo: url,
    topologia: {
      migracao_cmd: null, merge_back: false, ambiente_unico: false,
      pipeline: { hml: ['staging-web'], prod: ['production-web'], provider: 'woodpecker' },
    },
    alerta: [], suas: [], suasComOutros: [], porPessoa: [], mesa, ciclo: [],
    minhas: { suaVez: [], comRevisor: [], encerradas: [], emPreparo: [] },
    avisos: [], github: { read_until: iso(agora - 2 * MIN), origin: 'consulta', partial: false },
  };
  if (process.env.JP_FALSO_FORMATO === '1') delete resumo.mesa;
  return resumo;
}

/** step-session list --json: as Sessões de passo vivas de todos os repositórios, mais as do clone (.jp-falso/passos.json). */
function passos(agora, doClone = []) {
  return {
    now: iso(agora),
    minutes_without_heartbeat: 120,
    sessions: [...ler('passos.json'), ...doClone].map(({ ha, ...s }) => ({ ...s, since: iso(agora - ha * MIN), heartbeat_at: iso(agora - MIN) })),
  };
}

const sair = (codigo, texto) => {
  process.stderr.write(`${texto}\n`);
  process.exitCode = codigo;
};
const json = (valor) => process.stdout.write(`${JSON.stringify(valor)}\n`);

/** Uma chamada da Mesa: fila, devflow, rascunho ou flow, com os argumentos do script de verdade. */
export function rodar(qual, args) {
  const agora = Date.now();
  const repo = basename(process.env.CLAUDE_PROJECT_DIR ?? '');
  const arquivo = `${repo}.json`;
  const doRepo = () => (repo && existsSync(join(DADOS, arquivo)) ? ler(arquivo) : null);
  const botaoFora = process.env.JP_FALSO_FORA;
  const fora = (botaoFora === '1' || (Boolean(botaoFora) && existsSync(botaoFora))) && !['rascunho', 'registro'].includes(qual);
  const local = join(process.env.CLAUDE_PROJECT_DIR ?? '.', '.jp-falso');
  const lista = (nome) => (existsSync(join(local, nome)) ? JSON.parse(readFileSync(join(local, nome), 'utf8')) : []);
  const guardar = (nome, valor) => {
    mkdirSync(local, { recursive: true });
    writeFileSync(join(local, nome), JSON.stringify(valor));
  };
  const registros = join(local, 'registros');
  if (fora) return sair(3, '🛑 o Dev-flow não respondeu (jp falso, JP_FALSO_FORA)');
  const comando = args.join(' ');
  if (qual === 'fila' && comando === '--summary') {
    const dados = doRepo();
    return dados ? json(fila(repo, dados, agora)) : sair(1, `flow-queue: ${repo || '?'} não tem topologia do fluxo`);
  }
  if (qual === 'devflow' && comando === 'step-session list --json') {
    const fora = new Set(lista('passos-descartados.json'));
    const vivos = passos(agora, lista('passos.json'));
    return json({ ...vivos, sessions: vivos.sessions.filter((s) => !fora.has(s.id)) });
  }
  // events <pr> --json: os eventos do PR em <clone>/.jp-falso/eventos.json ([{ pr, type, at, actor }]), que o teste escreve.
  const doPr = /^events (\d+) --json$/.exec(comando)?.[1];
  if (qual === 'devflow' && doPr) {
    const eventos = lista('eventos.json').filter((e) => e.pr === Number(doPr)).map(({ pr: _, ...e }, i) => ({ id: i + 1, origin: 'marked', marker: { type: e.type }, body: null, ...e }));
    return json({ pr: { number: Number(doPr) }, events: eventos });
  }
  // event.sh <pr> validated|rejected --note "<texto>" (o flow-validated.sh chama o mesmo): grava em eventos.json.
  if (qual === 'evento') {
    const [pr, tipo, opcao, nota = ''] = args;
    if (!/^\d+$/.test(pr ?? '') || !['validated', 'rejected'].includes(tipo) || (opcao !== undefined && opcao !== '--note')) return sair(2, `jp falso: event.sh torto: ${comando}`);
    const botaoRecusa = process.env.JP_FALSO_RECUSA;
    if (botaoRecusa === '1' || (Boolean(botaoRecusa) && existsSync(botaoRecusa))) {
      return sair(1, '🛑 the Change is at 5c: the Staging Pipeline is running; validate after it finishes');
    }
    if (tipo === 'rejected' && !nota.trim()) return sair(1, "🛑 the reason is required: it goes in the event's `note`");
    guardar('eventos.json', [...lista('eventos.json'), { pr: Number(pr), type: tipo, at: iso(agora), actor: VOCE, note: nota }]);
    return process.stdout.write(`event  : ${tipo} on #${pr}\nnote   : ${nota}\nwritten: yes\n`);
  }
  const passo = /^step-session discard ([\w-]+)$/.exec(comando)?.[1];
  if (qual === 'devflow' && passo) {
    guardar('passos-descartados.json', [...lista('passos-descartados.json'), passo]);
    return process.stdout.write(`in the Dev-flow: Step session ${passo} discarded\n`);
  }
  if (qual === 'registro' && comando === 'list --json') {
    const nomes = existsSync(registros) ? readdirSync(registros).filter((n) => n.endsWith('.json')).sort() : [];
    return json(nomes.map((n) => JSON.parse(readFileSync(join(registros, n), 'utf8'))));
  }
  const chave = /^discard (review-[1-9]\d*|esteira-(?:hml|prod))$/.exec(comando)?.[1];
  if (qual === 'registro' && chave) {
    const arquivo = join(registros, `${chave}.json`);
    if (!existsSync(arquivo)) return process.stdout.write(`there was no record of the Step session ${chave}.\n`);
    rmSync(arquivo);
    return process.stdout.write(`Step session record discarded: ${chave}\n`);
  }
  const rascunho = /^discard (\d+)$/.exec(comando)?.[1];
  if (qual === 'rascunho' && rascunho) {
    guardar('rascunhos-descartados.json', [...lista('rascunhos-descartados.json'), Number(rascunho)]);
    return process.stdout.write(`Pending review of PR #${rascunho} discarded\n`);
  }
  if (qual === 'devflow' && /^reread \d+$/.test(comando)) return process.stdout.write(`reread : PR #${args[1]}\n`);
  if (qual === 'devflow' && comando === 'whoami') {
    // O login é da máquina (o whoami roda no HOME): enquanto o arquivo de JP_FALSO_SEM_LOGIN existir, ele está vencido.
    if (process.env.JP_FALSO_SEM_LOGIN && existsSync(process.env.JP_FALSO_SEM_LOGIN)) return sair(1, '🛑 the Dev-flow session expired: run `devflow login`');
    const repos = ['hering-jaguar-beta', 'hering-jaguar-plus-frontend', 'jaguar-beta', 'jaguar-plus-frontend'].map((r) => `${DONO}/${r}`);
    return process.stdout.write(`you    : @${VOCE}\nmaintainer: ${repos.join(', ')}\nsession: valid until ${iso(agora + 3 * 24 * 60 * MIN)}\n`);
  }
  if (qual === 'rascunho' && comando === 'list --json') {
    const fora = new Set(lista('rascunhos-descartados.json'));
    // .jp-falso/rascunhos.json no clone: o rascunho que a sessão de review "salvou", para simular o fim do review à mão.
    return json([...(doRepo()?.rascunhos ?? []), ...lista('rascunhos.json')].filter((r) => !fora.has(r.pr)));
  }
  const ambiente = /^plan --environment (staging|production) --json$/.exec(comando)?.[1];
  if (qual === 'train' && ambiente) {
    const dados = doRepo();
    if (!dados) return sair(1, `flow-train-collect: ${repo || '?'} não tem topologia do fluxo`);
    const grupo = ambiente === 'staging' ? 'publicarHml' : 'publicarProd';
    // Em curso: as mergeadas esperando o Pipeline (5c); em Espera: as de fora; a ordem: o resto, a mais parada primeiro.
    const linhas = (dados.fila[grupo] ?? []).map((l) => linha(l, grupo, `${DONO}/${repo}`, agora));
    const passo = (l) => ({ branch: l.branch, titulo: l.titulo, autor: l.autor, pr: ambiente === 'staging' ? l.hml : l.prod, hml: l.hml, prod: l.prod,
      state: l.state, migracao_manual: false, desde: l.desde, espera: l.espera });
    const curso = linhas.filter((l) => l.state === '5c');
    const fila = linhas.filter((l) => l.state !== '5c' && !l.espera.em_espera).sort((a, b) => Date.parse(a.desde) - Date.parse(b.desde));
    return json({
      ambiente: ambiente === 'staging' ? 'HML' : 'PROD', repo: `${DONO}/${repo}`, em_curso: curso.map(passo),
      ordem: fila.map((l, i) => ({ ...passo(l), encosta: fila.length > 1 && i === fila.length - 1, depois_de: [] })),
      espera: linhas.filter((l) => l.espera.em_espera).map(passo), motivo: null, arquivos_nao_lidos: [],
    });
  }
  const pr = /^--json --pr (\d+)$/.exec(comando)?.[1];
  if (qual === 'flow' && pr) {
    const ficha = join(DADOS, 'fichas', `${repo}-${pr}.json`);
    if (existsSync(ficha)) return process.stdout.write(readFileSync(ficha, 'utf8').replaceAll('https://ci.example.com', process.env.JP_FALSO_CI || 'https://ci.example.com'));
    return sair(1, `🛑 the Dev-flow has no Change with PR #${pr} in ${DONO}/${repo}`);
  }
  return sair(2, `jp falso: chamada desconhecida: ${qual} ${comando}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) rodar(process.argv[2], process.argv.slice(3));
