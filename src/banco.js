// src/banco.js
// Banco do painel (node:sqlite, Node ≥ 22.13, ADR 0006): demandas, sessões abertas pelo motor e a medição de cada
// turno. A conversa não vem para cá: o transcript do Claude Code é a fonte. Arquivo em DATA_DIR/painel.db, modo 600.
import { chmodSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { CAMPOS, arredondar, diferenca } from './medicao.js';
import { chave } from './projetos.js';

/** Campo da medição → coluna do acumulado. A coluna do turno é a mesma com `_turno`. */
const COLUNA = Object.freeze({ custo: 'custo_api_usd', entrada: 'entrada', cacheLido: 'cache_lido', cacheGravado: 'cache_gravado', saida: 'saida' });
const TIPO = (campo) => (campo === 'custo' ? 'REAL' : 'INTEGER');
const COLUNAS_DE_MEDICAO = CAMPOS
  .flatMap((campo) => [`${COLUNA[campo]} ${TIPO(campo)} NOT NULL`, `${COLUNA[campo]}_turno ${TIPO(campo)} NOT NULL`])
  .join(', ');

/** Cada item é uma versão do banco (PRAGMA user_version); só se acrescenta no fim. */
export const MIGRACOES = Object.freeze([
  `CREATE TABLE demanda (
     id TEXT PRIMARY KEY, titulo TEXT NOT NULL, pasta TEXT NOT NULL, projeto TEXT NOT NULL,
     criada_em INTEGER NOT NULL, concluida_em INTEGER);
   CREATE TABLE sessao (
     id TEXT PRIMARY KEY, demanda_id TEXT NOT NULL REFERENCES demanda(id), modo TEXT NOT NULL,
     maquina TEXT NOT NULL, modelo TEXT NOT NULL, cwd TEXT NOT NULL, aberta_em INTEGER NOT NULL, encerrada_em INTEGER);
   CREATE TABLE turno (
     id INTEGER PRIMARY KEY AUTOINCREMENT, sessao_id TEXT NOT NULL REFERENCES sessao(id), fim INTEGER NOT NULL,
     duracao_ms INTEGER NOT NULL, resultado TEXT NOT NULL, ${COLUNAS_DE_MEDICAO});
   CREATE INDEX turno_por_sessao ON turno(sessao_id, id);
   CREATE TABLE turno_modelo (
     turno_id INTEGER NOT NULL REFERENCES turno(id), modelo TEXT NOT NULL, ${COLUNAS_DE_MEDICAO},
     PRIMARY KEY (turno_id, modelo));`,
  // 2: pastas de projeto que o painel viu em cada máquina (Nova demanda; o store esquece as sessões encerradas).
  `CREATE TABLE pasta_vista (
     maquina TEXT NOT NULL, caminho TEXT NOT NULL, nome TEXT NOT NULL, vista_em INTEGER NOT NULL,
     PRIMARY KEY (maquina, caminho));`,
  // 3: os modos (PR 3): a entrega da demanda, a proposta de troca de modo da sessão e o modo de cada turno.
  `CREATE TABLE entrega (
     id INTEGER PRIMARY KEY AUTOINCREMENT, demanda_id TEXT NOT NULL REFERENCES demanda(id),
     sessao_id TEXT NOT NULL REFERENCES sessao(id), modo TEXT NOT NULL, tipo TEXT NOT NULL, texto TEXT NOT NULL,
     criada_em INTEGER NOT NULL, respondida_em INTEGER);
   CREATE INDEX entrega_por_demanda ON entrega(demanda_id, id);
   ALTER TABLE sessao ADD COLUMN proposta_modo TEXT;
   ALTER TABLE sessao ADD COLUMN proposta_motivo TEXT;
   ALTER TABLE turno ADD COLUMN modo TEXT NOT NULL DEFAULT 'livre';`,
  // 4: os projetos (PR 4), sem diferença de maiúsculas (a pasta Loja e o loja do log-job são um só), e as sessões de
  // fora ligadas a uma demanda. A semente usa OR IGNORE: Loja e loja na pasta_vista não podem derrubar a migração.
  `CREATE TABLE projeto (
     nome TEXT PRIMARY KEY COLLATE NOCASE, cliente TEXT, escondido INTEGER NOT NULL DEFAULT 0,
     criado_em INTEGER NOT NULL, mudado_em INTEGER);
   CREATE TABLE ligacao (
     sessao_id TEXT PRIMARY KEY, demanda_id TEXT NOT NULL REFERENCES demanda(id),
     maquina TEXT NOT NULL, titulo TEXT NOT NULL, ligada_em INTEGER NOT NULL);
   CREATE INDEX ligacao_por_demanda ON ligacao(demanda_id);
   INSERT OR IGNORE INTO projeto (nome, criado_em)
     SELECT nome, MIN(vista_em) FROM pasta_vista WHERE nome <> '' GROUP BY nome
     UNION ALL SELECT projeto, MIN(criada_em) FROM demanda WHERE projeto <> '' GROUP BY projeto;`,
  // 5: o cadastro à mão (PR 6): a pasta de cada máquina e os nomes (repositórios e apelidos) de cada projeto. Começa do
  // zero: os projetos criados sozinhos (semente da 4, pasta vista e log-job) saem. As demandas guardam o nome em texto.
  // O projeto das filhas é NOCASE como o do pai: trocar só a grafia não dispara o CASCADE, e o DELETE pelo nome novo acha as filhas da grafia velha.
  `CREATE TABLE projeto_pasta (
     projeto TEXT NOT NULL COLLATE NOCASE REFERENCES projeto(nome) ON UPDATE CASCADE ON DELETE CASCADE,
     maquina TEXT NOT NULL, caminho TEXT NOT NULL,
     PRIMARY KEY (projeto, maquina));
   CREATE UNIQUE INDEX projeto_pasta_unica ON projeto_pasta(maquina, caminho);
   CREATE TABLE projeto_nome (
     nome TEXT PRIMARY KEY COLLATE NOCASE,
     projeto TEXT NOT NULL COLLATE NOCASE REFERENCES projeto(nome) ON UPDATE CASCADE ON DELETE CASCADE,
     tipo TEXT NOT NULL CHECK (tipo IN ('repositorio', 'apelido')));
   DELETE FROM projeto;`,
  // 6: as chaves de cada raia da Mesa (PR 8). repositorio '' é "a própria pasta é o repositório". NOCASE na chave do
  // projeto pela mesma razão da 5: trocar só a grafia do nome tem de levar as chaves.
  `CREATE TABLE mesa_repo (
     projeto TEXT NOT NULL COLLATE NOCASE REFERENCES projeto(nome) ON UPDATE CASCADE ON DELETE CASCADE,
     repositorio TEXT NOT NULL COLLATE NOCASE DEFAULT '',
     na_mesa INTEGER NOT NULL DEFAULT 1, vigiado INTEGER NOT NULL DEFAULT 0, auto INTEGER NOT NULL DEFAULT 1,
     ordem INTEGER NOT NULL,
     PRIMARY KEY (projeto, repositorio));`,
  // 7: as ações da Mesa (PR 9). Uma linha por ação; `pr` é o número que vai no comando e `change` o da Change (o prod),
  // `caixa` a caixa do pedido. `vista` liga quando a chave do registro local apareceu (o fim do passo é ela sumir).
  `CREATE TABLE mesa_acao (
     id TEXT PRIMARY KEY,
     projeto TEXT NOT NULL COLLATE NOCASE REFERENCES projeto(nome) ON UPDATE CASCADE ON DELETE CASCADE,
     repositorio TEXT NOT NULL COLLATE NOCASE DEFAULT '',
     acao TEXT NOT NULL, caixa TEXT, pr INTEGER, change INTEGER, chave TEXT, maquina TEXT,
     estado TEXT NOT NULL CHECK (estado IN ('esperando', 'rodando', 'terminada', 'cancelada')),
     vista INTEGER NOT NULL DEFAULT 0,
     pedida_em INTEGER NOT NULL, demanda_id TEXT REFERENCES demanda(id) ON DELETE SET NULL,
     terminada_em INTEGER, resumo TEXT);
   CREATE INDEX mesa_acao_estado ON mesa_acao (estado, pedida_em);`,
  // 8: a ação terminada que você dispensou sai da gaveta antes das 24 h.
  'ALTER TABLE mesa_acao ADD COLUMN dispensada_em INTEGER;',
  // 9: a sessão tem um dono, Demanda ou Ação (spec da Mesa com Ações, 3.5). O SQLite não tira NOT NULL de outro jeito:
  // cria, copia, apaga e renomeia (migrar roda com as chaves estrangeiras desligadas). A tabela acao nasce no #117:
  // até lá acao_id não tem REFERENCES.
  `CREATE TABLE sessao_nova (
     id TEXT PRIMARY KEY, demanda_id TEXT REFERENCES demanda(id), acao_id TEXT, modo TEXT NOT NULL,
     maquina TEXT NOT NULL, modelo TEXT NOT NULL, cwd TEXT NOT NULL, aberta_em INTEGER NOT NULL, encerrada_em INTEGER,
     proposta_modo TEXT, proposta_motivo TEXT,
     CHECK ((demanda_id IS NULL) <> (acao_id IS NULL)));
   INSERT INTO sessao_nova (id, demanda_id, modo, maquina, modelo, cwd, aberta_em, encerrada_em, proposta_modo, proposta_motivo)
     SELECT id, demanda_id, modo, maquina, modelo, cwd, aberta_em, encerrada_em, proposta_modo, proposta_motivo FROM sessao;
   DROP TABLE sessao;
   ALTER TABLE sessao_nova RENAME TO sessao;
   CREATE INDEX sessao_por_demanda ON sessao(demanda_id, aberta_em);
   CREATE INDEX sessao_por_acao ON sessao(acao_id, aberta_em);`,
  // 10: a Ação e o histórico dela (spec da Mesa com Ações, 3.5). O projeto da Ação é texto, sem chave: apagar o projeto
  // não pode levar o histórico. A sessão é reconstruída de novo só para o acao_id ganhar o REFERENCES. A mesa_acao vira
  // arquivo: o que esperava é cancelado e o que rodava deixa de ser rastreado (a sessão e a Demanda seguem).
  `CREATE TABLE acao (
     id TEXT PRIMARY KEY, projeto TEXT NOT NULL, repositorio TEXT NOT NULL DEFAULT '', tipo TEXT NOT NULL, caixa TEXT,
     changes TEXT NOT NULL, titulo TEXT NOT NULL,
     estado TEXT NOT NULL CHECK (estado IN ('registrada', 'aguardando', 'executando', 'confirmando', 'validada', 'divergencia', 'cancelada', 'resolvida')),
     motivo TEXT, por_que TEXT, nota TEXT, quem TEXT NOT NULL CHECK (quem IN ('mac', 'celular', 'auto')),
     maquina TEXT, comando TEXT, modelo TEXT, contexto TEXT,
     pedida_em INTEGER NOT NULL, prazo_ate INTEGER, prazo_parado_em INTEGER, refeita_de TEXT REFERENCES acao(id), resolvida_em INTEGER);
   CREATE INDEX acao_estado ON acao (estado, pedida_em);
   CREATE TABLE acao_evento (
     id INTEGER PRIMARY KEY AUTOINCREMENT, acao_id TEXT NOT NULL REFERENCES acao(id), em INTEGER NOT NULL,
     de TEXT, para TEXT NOT NULL, por_que TEXT NOT NULL);
   CREATE INDEX acao_evento_por_acao ON acao_evento (acao_id, id);
   CREATE TABLE sessao_nova (
     id TEXT PRIMARY KEY, demanda_id TEXT REFERENCES demanda(id), acao_id TEXT REFERENCES acao(id), modo TEXT NOT NULL,
     maquina TEXT NOT NULL, modelo TEXT NOT NULL, cwd TEXT NOT NULL, aberta_em INTEGER NOT NULL, encerrada_em INTEGER,
     proposta_modo TEXT, proposta_motivo TEXT,
     CHECK ((demanda_id IS NULL) <> (acao_id IS NULL)));
   CREATE TEMP TABLE contagem AS SELECT COUNT(*) AS n FROM sessao;
   INSERT INTO sessao_nova SELECT id, demanda_id, acao_id, modo, maquina, modelo, cwd, aberta_em, encerrada_em, proposta_modo, proposta_motivo FROM sessao;
   -- A reconstrução conta as linhas antes e depois (Risco 5): o CHECK de baixo derruba a migração se faltar alguma.
   CREATE TEMP TABLE conferida (ok INTEGER CHECK (ok = 1));
   INSERT INTO conferida SELECT (SELECT n FROM contagem) = (SELECT COUNT(*) FROM sessao_nova);
   DROP TABLE conferida;
   DROP TABLE contagem;
   DROP TABLE sessao;
   ALTER TABLE sessao_nova RENAME TO sessao;
   CREATE INDEX sessao_por_demanda ON sessao(demanda_id, aberta_em);
   CREATE INDEX sessao_por_acao ON sessao(acao_id, aberta_em);
   UPDATE mesa_acao SET estado = 'cancelada', terminada_em = CAST(unixepoch('subsec') * 1000 AS INTEGER),
     resumo = 'a Mesa passou a usar Ações' WHERE estado = 'esperando';
   UPDATE mesa_acao SET estado = 'cancelada', terminada_em = CAST(unixepoch('subsec') * 1000 AS INTEGER),
     resumo = 'a Mesa passou a usar Ações; a sessão segue aberta' WHERE estado = 'rodando';`,
  // 11: os alarmes (spec-auditoria, 2): um por problema, aberto até a regra deixar de valer. `rotulo` é o nome do alvo
  // que pode ir ao Aviso (a raia, a máquina, o título da Ação); `avisado` diz se a abertura mandou Aviso (o fechamento
  // só manda se ela mandou). Um só aberto por regra e alvo.
  `CREATE TABLE alarme (
     id INTEGER PRIMARY KEY AUTOINCREMENT, regra TEXT NOT NULL, alvo TEXT NOT NULL, rotulo TEXT NOT NULL,
     aberto_em INTEGER NOT NULL, fechado_em INTEGER, detalhe TEXT NOT NULL, avisado INTEGER NOT NULL DEFAULT 0);
   CREATE UNIQUE INDEX alarme_aberto ON alarme (regra, alvo) WHERE fechado_em IS NULL;
   CREATE INDEX alarme_fechado ON alarme (fechado_em);`,
  // 12: as rodadas do Checkup (spec-auditoria, 4): o gatilho, a situação, os achados (JSON), os tokens e o custo, e o
  // erro quando a rodada não chegou ao fim (aí situação e achados ficam vazios).
  `CREATE TABLE checkup (
     id INTEGER PRIMARY KEY AUTOINCREMENT, em INTEGER NOT NULL, gatilho TEXT NOT NULL, situacao TEXT CHECK (situacao IN ('ok', 'alerta')),
     achados TEXT NOT NULL DEFAULT '[]', ms INTEGER NOT NULL DEFAULT 0, entrada INTEGER NOT NULL DEFAULT 0, saida INTEGER NOT NULL DEFAULT 0,
     cache_lido INTEGER NOT NULL DEFAULT 0, cache_gravado INTEGER NOT NULL DEFAULT 0, custo_api_usd REAL NOT NULL DEFAULT 0, erro TEXT);
   CREATE INDEX checkup_em ON checkup (em);`,
  // 13: as rodadas da Auditoria (spec-auditoria, 5): os números das issues criadas e comentadas (JSON), o resumo do
  // agente, os tokens e o custo, e o erro quando a rodada não chegou ao fim.
  `CREATE TABLE auditoria (
     id INTEGER PRIMARY KEY AUTOINCREMENT, em INTEGER NOT NULL, criadas TEXT NOT NULL DEFAULT '[]', comentadas TEXT NOT NULL DEFAULT '[]',
     resumo TEXT, ms INTEGER NOT NULL DEFAULT 0, entrada INTEGER NOT NULL DEFAULT 0, saida INTEGER NOT NULL DEFAULT 0,
     cache_lido INTEGER NOT NULL DEFAULT 0, cache_gravado INTEGER NOT NULL DEFAULT 0, custo_api_usd REAL NOT NULL DEFAULT 0, erro TEXT);
   CREATE INDEX auditoria_em ON auditoria (em);`,
  // 14: a regra que produziu a Divergência (spec-investigar-divergencia, 1), na Ação e no evento da transição. As
  // antigas ficam sem regra.
  `ALTER TABLE acao ADD COLUMN regra TEXT;
   ALTER TABLE acao_evento ADD COLUMN regra TEXT;`,
  // 15: a recomendação da Investigação de uma Divergência (spec-investigar-divergencia, 4), uma linha por propor_saida:
  // vale a última da Ação. O registro da Investigação (#178) acrescenta a regra, a evidência, o custo e a saída escolhida.
  `CREATE TABLE investigacao (
     id INTEGER PRIMARY KEY AUTOINCREMENT, acao_id TEXT NOT NULL REFERENCES acao(id), sessao_id TEXT NOT NULL REFERENCES sessao(id), em INTEGER NOT NULL,
     saida TEXT NOT NULL CHECK (saida IN ('resolver', 'refazer', 'inconclusiva')),
     origem TEXT NOT NULL CHECK (origem IN ('painel', 'maquina', 'devflow', 'trabalho')),
     causa TEXT NOT NULL, nota TEXT, porque TEXT NOT NULL, falta TEXT);
   CREATE INDEX investigacao_acao ON investigacao (acao_id);`,
  // 16: o registro da Investigação (spec-investigar-divergencia, 6; #178): a regra da Divergência e o custo da sessão;
  // a saída que o dono escolheu, a nota dele e a hora, na linha mais recente da Ação (o custo fecha nela).
  `ALTER TABLE investigacao ADD COLUMN regra TEXT;
   ALTER TABLE investigacao ADD COLUMN custo_api_usd REAL NOT NULL DEFAULT 0;
   ALTER TABLE investigacao ADD COLUMN escolhida TEXT CHECK (escolhida IN ('resolver', 'refazer'));
   ALTER TABLE investigacao ADD COLUMN nota_do_dono TEXT;
   ALTER TABLE investigacao ADD COLUMN saiu_em INTEGER;
   CREATE INDEX investigacao_saiu ON investigacao (saiu_em);`,
  // 17: o worktree próprio da sessão que escreve (ADR 0015; #241): a pasta na Máquina dela, a branch `painel/…` e a
  // base de onde ela nasceu. As de leitura e as antigas ficam sem.
  `ALTER TABLE sessao ADD COLUMN worktree TEXT;
   ALTER TABLE sessao ADD COLUMN branch TEXT;
   ALTER TABLE sessao ADD COLUMN base TEXT;`,
  // 18: o Cliente cadastrado (#233, ADR 0013). O projeto aponta para ele pelo nome (projeto.cliente, sem chave: quem
  // renomeia leva os projetos junto). Cada cliente em texto de hoje vira um Cliente, sem diferença de maiúsculas, e o
  // projeto passa a ter a grafia dele.
  `CREATE TABLE cliente (nome TEXT PRIMARY KEY COLLATE NOCASE, criado_em INTEGER NOT NULL, mudado_em INTEGER NOT NULL);
   UPDATE projeto SET cliente = NULL WHERE trim(cliente) = '';
   INSERT OR IGNORE INTO cliente (nome, criado_em, mudado_em)
     SELECT cliente, criado_em, criado_em FROM projeto WHERE cliente IS NOT NULL ORDER BY criado_em;
   UPDATE projeto SET cliente = (SELECT c.nome FROM cliente c WHERE c.nome = projeto.cliente) WHERE cliente IS NOT NULL;`,
  // 19: a Ficha do cliente (#234): os Blocos gravados, em JSON (public/blocos.js diz os fixos). Vai junto quando o
  // Cliente muda de nome.
  `ALTER TABLE cliente ADD COLUMN ficha TEXT NOT NULL DEFAULT '[]';`,
  // 20: a Spec da demanda (#250): a issue `dono/repo#N` com os Tickets. Opcional; o Mapa é lido do GitHub, nunca guardado.
  `ALTER TABLE demanda ADD COLUMN spec TEXT;`,
  // 21: a limpeza do worktree da sessão encerrada (#246): 'limpa', 'ficou' (trabalho que não subiu) ou 'pendente' (a
  // Máquina não respondeu), o motivo e a hora da última tentativa. Encerrada com worktree e sem 'limpa' é Sobra.
  `ALTER TABLE sessao ADD COLUMN limpeza TEXT;
   ALTER TABLE sessao ADD COLUMN limpeza_motivo TEXT;
   ALTER TABLE sessao ADD COLUMN limpeza_em INTEGER;`,
  // 22: a Ficha do projeto (#236): os Blocos gravados, em JSON, como a do cliente. Vai junto quando o projeto muda de
  // nome e sai quando ele é apagado.
  `ALTER TABLE projeto ADD COLUMN ficha TEXT NOT NULL DEFAULT '[]';`,
  // 23: a Análise da ficha (#248): a Ficha que a Demanda analisa e a proposta Bloco por Bloco na entrega. Fica na 23
  // porque o banco do painel instalado no mac-m4 já a recebeu nesta posição (19/12); a da filha passou para a 24.
  `ALTER TABLE demanda ADD COLUMN ficha TEXT;
   ALTER TABLE entrega ADD COLUMN ficha TEXT;`,
  // 24: a Sessão filha (#243, ADR 0014): a principal de quem ela é filha (sem ela, a sessão é a principal da Demanda),
  // o título que a principal deu a ela e o Ticket (dono/repo#N), se houver.
  `ALTER TABLE sessao ADD COLUMN principal_id TEXT REFERENCES sessao(id);
   ALTER TABLE sessao ADD COLUMN titulo TEXT;
   ALTER TABLE sessao ADD COLUMN ticket TEXT;`,
  // 25 (#247): a URL do origin do worktree, para o `gh` achar o repositório da branch, e a branch remota ao concluir a
  // Demanda: 'apagada' (PR mergeado, ou o dono mandou), 'pergunta' (sem PR mergeado: espera o dono), 'mantida', 'fora'
  // (não estava no GitHub) ou 'pendente' (o gh falhou); remota_info, em JSON, o que a pergunta mostra ou o motivo e a
  // hora da falha.
  `ALTER TABLE sessao ADD COLUMN origem TEXT;
   ALTER TABLE sessao ADD COLUMN remota TEXT;
   ALTER TABLE sessao ADD COLUMN remota_info TEXT;`,
  // 26: a Análise da ficha do cliente (#249): o Cliente de quem a Demanda é a Análise (demanda.ficha = 'cliente'). A
  // Demanda não é de um projeto (demanda.projeto fica ''); renomear o Cliente leva o nome junto.
  `ALTER TABLE demanda ADD COLUMN cliente TEXT;`,
]);

/** As linhas do node:sqlite não têm protótipo; viram objetos comuns (e null quando não há linha). */
const plano = (linha) => (linha ? { ...linha } : null);
const sessaoPlana = (linha) => (linha ? { ...linha, remotaInfo: linha.remotaInfo ? JSON.parse(linha.remotaInfo) : null } : null);
const soMedicao = (linha) => Object.fromEntries(CAMPOS.map((campo) => [campo, linha[campo]]));
const selecionar = (sufixo) => CAMPOS.map((campo) => `${COLUNA[campo]}${sufixo} AS ${campo}`).join(', ');
const somar = (prefixo = '') => CAMPOS.map((campo) => `COALESCE(SUM(${prefixo}${COLUNA[campo]}_turno), 0) AS ${campo}`).join(', ');
const COLUNAS_GRAVADAS = CAMPOS.flatMap((campo) => [COLUNA[campo], `${COLUNA[campo]}_turno`]);
const valores = (acumulado, turno) => CAMPOS.flatMap((campo) => [acumulado[campo], turno[campo]]);

const SESSAO = `SELECT id, demanda_id AS demandaId, modo, maquina, modelo, cwd, aberta_em AS abertaEm, encerrada_em AS encerradaEm,
  proposta_modo AS propostaModo, proposta_motivo AS propostaMotivo, acao_id AS acaoId, worktree, branch, base,
  limpeza, limpeza_motivo AS limpezaMotivo, limpeza_em AS limpezaEm, principal_id AS principalId, titulo, ticket, origem, remota,
  remota_info AS remotaInfo FROM sessao`;
const ENTREGA = `SELECT id, demanda_id AS demandaId, sessao_id AS sessaoId, modo, tipo, texto, criada_em AS criadaEm,
  respondida_em AS respondidaEm, ficha FROM entrega`;
/** A proposta da Análise da ficha (#248) vem lida do JSON; a entrega sem ela não ganha o campo. */
const entregaDaLinha = (linha) => {
  if (!linha) return null;
  const { ficha, ...resto } = linha;
  return ficha ? { ...resto, ficha: JSON.parse(ficha) } : resto;
};
const DEMANDA = 'SELECT id, titulo, pasta, projeto, criada_em AS criadaEm, concluida_em AS concluidaEm, spec, ficha, cliente FROM demanda';
const PROJETO = 'SELECT nome, cliente, escondido, criado_em AS criadoEm, mudado_em AS mudadoEm FROM projeto';
const CLIENTE = 'SELECT nome, criado_em AS criadoEm, mudado_em AS mudadoEm FROM cliente';
const LIGACAO = 'SELECT sessao_id AS sessaoId, demanda_id AS demandaId, maquina, titulo, ligada_em AS ligadaEm FROM ligacao';
const projetoDaLinha = (linha) => (linha ? { ...linha, escondido: linha.escondido === 1 } : null);
const PASTAS = 'SELECT projeto, maquina, caminho FROM projeto_pasta';
const NOMES = 'SELECT nome, projeto, tipo FROM projeto_nome ORDER BY nome';
const CHAVES = `SELECT projeto, repositorio, na_mesa AS naMesa, vigiado, auto, ordem FROM mesa_repo`;
/** A Ação (tabela acao, spec da Mesa com Ações 3.5): changes e contexto são JSON. */
const ACAO_NOVA = `SELECT id, projeto, repositorio, tipo, caixa, changes, titulo, estado, motivo, por_que AS porQue, nota, quem, maquina,
  comando, modelo, contexto, pedida_em AS pedidaEm, prazo_ate AS prazoAte, prazo_parado_em AS prazoParadoEm, refeita_de AS refeitaDe,
  resolvida_em AS resolvidaEm, regra FROM acao`;
const acaoNovaDaLinha = (l) => (l ? { ...l, changes: JSON.parse(l.changes), contexto: l.contexto ? JSON.parse(l.contexto) : null } : null);
/** Os campos que uma transição muda e a coluna de cada um. */
const COLUNA_DA_ACAO_NOVA = Object.freeze({
  estado: 'estado', motivo: 'motivo', nota: 'nota', maquina: 'maquina', modelo: 'modelo', comando: 'comando', prazoAte: 'prazo_ate',
  prazoParadoEm: 'prazo_parado_em', resolvidaEm: 'resolvida_em', changes: 'changes', regra: 'regra',
});
const ATIVAS = "('registrada', 'aguardando', 'executando', 'confirmando', 'divergencia')";
const ALARME = `SELECT id, regra, alvo, rotulo, detalhe, aberto_em AS abertoEm, fechado_em AS fechadoEm, avisado FROM alarme`;
const alarmeDaLinha = (l) => (l ? { ...l, avisado: l.avisado === 1 } : null);
const CHECKUP = `SELECT id, em, gatilho, situacao, achados, ms, entrada, saida, cache_lido AS cacheLido, cache_gravado AS cacheGravado,
  custo_api_usd AS custo, erro FROM checkup`;
const checkupDaLinha = (l) => (l ? { ...l, achados: JSON.parse(l.achados) } : null);
const AUDITORIA = `SELECT id, em, criadas, comentadas, resumo, ms, entrada, saida, cache_lido AS cacheLido, cache_gravado AS cacheGravado,
  custo_api_usd AS custo, erro FROM auditoria`;
const INVESTIGACAO = `SELECT id, acao_id AS acaoId, sessao_id AS sessaoId, em, saida, origem, causa, nota, porque, falta, regra,
  custo_api_usd AS custo, escolhida, nota_do_dono AS notaDoDono, saiu_em AS saiuEm FROM investigacao`;
const auditoriaDaLinha = (l) => (l ? { ...l, criadas: JSON.parse(l.criadas), comentadas: JSON.parse(l.comentadas) } : null);
const chavesDaLinha = (l) => ({ ...l, naMesa: l.naMesa === 1, vigiado: l.vigiado === 1, auto: l.auto === 1 });
const bit = (valor) => (valor ? 1 : 0);

function transacao(db, fazer) {
  db.exec('BEGIN');
  try {
    const resultado = fazer();
    db.exec('COMMIT');
    return resultado;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

/** Roda com as chaves estrangeiras desligadas (a 9 reconstrói uma tabela referida); confere-as antes de cada COMMIT. */
function migrar(db) {
  const { user_version: versao } = db.prepare('PRAGMA user_version').get();
  MIGRACOES.slice(versao).forEach((sql, indice) => transacao(db, () => {
    db.exec(sql);
    if (db.prepare('PRAGMA foreign_key_check').all().length) throw new Error(`a migração ${versao + indice + 1} quebrou uma chave estrangeira`);
    db.exec(`PRAGMA user_version = ${versao + indice + 1}`);
  }));
}

/** @param {{ arquivo: string }} options caminho do arquivo, ou ':memory:' nos testes */
export function createBanco({ arquivo }) {
  const db = new DatabaseSync(arquivo);
  if (arquivo !== ':memory:') chmodSync(arquivo, 0o600);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = OFF;');
  migrar(db);
  const custoDaSessao = (sessaoId) => arredondar(db.prepare('SELECT COALESCE(SUM(custo_api_usd_turno), 0) AS c FROM turno WHERE sessao_id = ?').get(sessaoId).c);
  const recomendacaoDa = (acaoId) => plano(db.prepare(`${INVESTIGACAO} WHERE acao_id = ? ORDER BY id DESC LIMIT 1`).get(acaoId));
  db.exec('PRAGMA foreign_keys = ON;');

  const insereTurno = db.prepare(`INSERT INTO turno (sessao_id, fim, duracao_ms, resultado, modo, ${COLUNAS_GRAVADAS.join(', ')})
    VALUES (?, ?, ?, ?, ?, ${COLUNAS_GRAVADAS.map(() => '?').join(', ')})`);
  const insereModelo = db.prepare(`INSERT INTO turno_modelo (turno_id, modelo, ${COLUNAS_GRAVADAS.join(', ')})
    VALUES (?, ?, ${COLUNAS_GRAVADAS.map(() => '?').join(', ')})`);
  const vePasta = db.prepare(`INSERT INTO pasta_vista (maquina, caminho, nome, vista_em) VALUES (?, ?, ?, ?)
    ON CONFLICT (maquina, caminho) DO UPDATE SET nome = excluded.nome, vista_em = MAX(vista_em, excluded.vista_em)`);
  const listaPastas = db.prepare('SELECT maquina, caminho, nome, vista_em AS vistaEm FROM pasta_vista ORDER BY vista_em DESC, caminho');

  /** O último acumulado gravado da sessão, com o de cada modelo; null se ela ainda não teve turno. */
  function ultimoRetrato(sessaoId) {
    const linha = db.prepare(`SELECT id, ${selecionar('')} FROM turno WHERE sessao_id = ? ORDER BY id DESC LIMIT 1`).get(sessaoId);
    if (!linha) return null;
    const modelos = db.prepare(`SELECT modelo, ${selecionar('')} FROM turno_modelo WHERE turno_id = ?`).all(linha.id);
    return { ...soMedicao(linha), porModelo: Object.fromEntries(modelos.map((m) => [m.modelo, soMedicao(m)])) };
  }

  /**
   * Os projetos cadastrados, por nome, com as pastas ({ maquina: caminho }) e os nomes de dentro (repositórios e
   * apelidos, em ordem de nome): três leituras, sem uma por projeto.
   */
  function cadastro() {
    const pastas = db.prepare(PASTAS).all();
    const nomes = db.prepare(NOMES).all();
    return db.prepare(`${PROJETO} ORDER BY nome`).all().map((linha) => {
      const dele = (item) => item.projeto.toLowerCase() === linha.nome.toLowerCase();
      return {
        ...projetoDaLinha(linha),
        pastas: Object.fromEntries(pastas.filter(dele).map((p) => [p.maquina, p.caminho])),
        repositorios: nomes.filter((n) => dele(n) && n.tipo === 'repositorio').map((n) => n.nome),
        apelidos: nomes.filter((n) => dele(n) && n.tipo === 'apelido').map((n) => n.nome),
      };
    });
  }

  function criarDemanda({ id, titulo, pasta, projeto, criadaEm, spec = null, ficha = null, cliente = null }) {
    db.prepare('INSERT INTO demanda (id, titulo, pasta, projeto, criada_em, spec, ficha, cliente) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, titulo, pasta, projeto, criadaEm, spec, ficha, cliente);
  }
  function ligar({ sessaoId, demandaId, maquina, titulo, ligadaEm }) {
    db.prepare('INSERT INTO ligacao (sessao_id, demanda_id, maquina, titulo, ligada_em) VALUES (?, ?, ?, ?, ?)')
      .run(sessaoId, demandaId, maquina, titulo, ligadaEm);
  }

  return {
    criarDemanda,
    demanda: (id) => plano(db.prepare(`${DEMANDA} WHERE id = ?`).get(id)),
    /**
     * O dono é a Demanda (demandaId) ou a Ação (acaoId), um só: o CHECK da tabela recusa nenhum e os dois. A filha
     * (#243) leva a principal, o título dela e o Ticket.
     */
    criarSessao({ id, demandaId = null, acaoId = null, modo, maquina, modelo, cwd, abertaEm, principalId = null, titulo = null, ticket = null }) {
      db.prepare(`INSERT INTO sessao (id, demanda_id, acao_id, modo, maquina, modelo, cwd, aberta_em, principal_id, titulo, ticket)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, demandaId, acaoId, modo, maquina, modelo, cwd, abertaEm, principalId, titulo, ticket);
    },
    sessao: (id) => sessaoPlana(db.prepare(`${SESSAO} WHERE id = ?`).get(id)),
    /** O worktree que o painel criou para a sessão (src/worktree.js). */
    gravarWorktree(id, { worktree, branch, base, origem = null }) {
      db.prepare('UPDATE sessao SET worktree = ?, branch = ?, base = ?, origem = ? WHERE id = ?').run(worktree, branch, base, origem, id);
    },
    /** A branch remota ao concluir (#247): 'apagada', 'pergunta', 'mantida', 'fora' ou 'pendente', com o que mostrar. */
    gravarRemota(id, remota, info = null) {
      db.prepare('UPDATE sessao SET remota = ?, remota_info = ? WHERE id = ?').run(remota, info && JSON.stringify(info), id);
    },
    /** As branches remotas que esperam o gh do Mac: Demanda concluída, worktree limpo, e nada ainda ou o gh falhou. */
    remotasPendentes: () => db.prepare(`${SESSAO} WHERE demanda_id IN (SELECT id FROM demanda WHERE concluida_em IS NOT NULL)
      AND branch IS NOT NULL AND limpeza = 'limpa' AND (remota IS NULL OR remota = 'pendente') ORDER BY encerrada_em, id`).all().map(sessaoPlana),
    /** O resultado da última tentativa de limpar o worktree: 'limpa', 'ficou' ou 'pendente', com o motivo. */
    gravarLimpeza(id, { limpeza, motivo = null }, quando) {
      db.prepare('UPDATE sessao SET limpeza = ?, limpeza_motivo = ?, limpeza_em = ? WHERE id = ?').run(limpeza, motivo, quando, id);
    },
    /** As Sobras (GLOSSARY): as sessões encerradas com worktree que não foi limpo, com o título da Demanda. */
    sobras: () => db.prepare(`SELECT s.id AS sessaoId, s.demanda_id AS demandaId, d.titulo, s.maquina, s.worktree, s.branch, s.limpeza,
      s.limpeza_motivo AS limpezaMotivo, s.limpeza_em AS limpezaEm FROM sessao s LEFT JOIN demanda d ON d.id = s.demanda_id
      WHERE s.encerrada_em IS NOT NULL AND s.worktree IS NOT NULL AND s.limpeza IS NOT 'limpa' ORDER BY s.encerrada_em, s.id`).all().map(plano),
    sessoesAbertas: () => db.prepare(`${SESSAO} WHERE encerrada_em IS NULL ORDER BY aberta_em`).all().map(sessaoPlana),
    /** Todas as sessões da demanda, abertas e encerradas, da mais velha para a mais nova. */
    /** As sessões da Ação, da mais velha para a mais nova. */
    sessoesDaAcao: (acaoId) => db.prepare(`${SESSAO} WHERE acao_id = ? ORDER BY aberta_em, id`).all(acaoId).map(sessaoPlana),
    sessoesDaDemanda: (demandaId) => db.prepare(`${SESSAO} WHERE demanda_id = ? ORDER BY aberta_em, id`).all(demandaId).map(sessaoPlana),
    /** true se mudou (a sessão estava aberta). Encerrar limpa a proposta de modo: ela só vale em sessão viva. */
    encerrarSessao: (id, quando) => db.prepare(`UPDATE sessao SET encerrada_em = ?, proposta_modo = NULL, proposta_motivo = NULL
      WHERE id = ? AND encerrada_em IS NULL`).run(quando, id).changes > 0,
    /** Troca o modo da sessão (leitura ↔ leitura) e limpa a proposta. */
    mudarModo(id, modo) {
      db.prepare('UPDATE sessao SET modo = ?, proposta_modo = NULL, proposta_motivo = NULL WHERE id = ?').run(modo, id);
    },
    /** A proposta de troca de modo do agente; a nova substitui a anterior. */
    proporModo(id, { modo, motivo }) {
      db.prepare('UPDATE sessao SET proposta_modo = ?, proposta_motivo = ? WHERE id = ?').run(modo, motivo, id);
    },
    descartarProposta(id) {
      db.prepare('UPDATE sessao SET proposta_modo = NULL, proposta_motivo = NULL WHERE id = ?').run(id);
    },
    /** Devolve o id da entrega nova. */
    gravarEntrega({ demandaId, sessaoId, modo, tipo, texto, criadaEm, ficha = null }) {
      return Number(db.prepare('INSERT INTO entrega (demanda_id, sessao_id, modo, tipo, texto, criada_em, ficha) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(demandaId, sessaoId, modo, tipo, texto, criadaEm, ficha && JSON.stringify(ficha)).lastInsertRowid);
    },
    entrega: (id) => entregaDaLinha(db.prepare(`${ENTREGA} WHERE id = ?`).get(id)),
    /** As respostas do dono à proposta da Análise da ficha: a proposta inteira de novo, com elas. */
    gravarProposta: (id, ficha) => db.prepare('UPDATE entrega SET ficha = ? WHERE id = ?').run(JSON.stringify(ficha), id),
    /**
     * Grava a recomendação de um propor_saida, com a regra da Divergência e o custo da sessão até ali (o registro da
     * Investigação). Uma linha por chamada; só a saída do dono muda a mais recente depois.
     */
    gravarRecomendacao({ acaoId, sessaoId, em, saida, origem, causa, nota = null, porque, falta = null }) {
      db.prepare(`INSERT INTO investigacao (acao_id, sessao_id, em, saida, origem, causa, nota, porque, falta, regra, custo_api_usd)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, (SELECT regra FROM acao WHERE id = ?), ?)`)
        .run(acaoId, sessaoId, em, saida, origem, causa, nota, porque, falta, acaoId, custoDaSessao(sessaoId));
    },
    /** A recomendação que vale para a Ação: a do último propor_saida, ou null. */
    recomendacaoDa,
    /**
     * O dono saiu da Divergência: a saída e a nota dele vão na linha mais recente da Ação, e o custo fecha (o turno que
     * chamou a propor_saida só é gravado quando termina). Devolve a linha, ou null se a Ação não teve Investigação.
     */
    registrarSaidaDoDono(acaoId, { escolhida, nota = null, em }) {
      const ultima = recomendacaoDa(acaoId);
      if (!ultima || ultima.saiuEm != null) return null;
      db.prepare('UPDATE investigacao SET escolhida = ?, nota_do_dono = ?, saiu_em = ?, custo_api_usd = ? WHERE id = ?')
        .run(escolhida, nota, em, custoDaSessao(ultima.sessaoId), ultima.id);
      return recomendacaoDa(acaoId);
    },
    /** A entrega mais nova da demanda, ou null. */
    ultimaEntrega: (demandaId) => entregaDaLinha(db.prepare(`${ENTREGA} WHERE demanda_id = ? ORDER BY id DESC LIMIT 1`).get(demandaId)),
    contarEntregas: (demandaId) => db.prepare('SELECT COUNT(*) AS n FROM entrega WHERE demanda_id = ?').get(demandaId).n,
    /** Marca a entrega mais nova como respondida (Concluir ou Continuar); true se mudou. */
    responderEntrega: (demandaId, quando) => db.prepare(`UPDATE entrega SET respondida_em = ?
      WHERE id = (SELECT MAX(id) FROM entrega WHERE demanda_id = ?) AND respondida_em IS NULL`).run(quando, demandaId).changes > 0,
    /** Marca uma entrega pelo id (a anexada ao passar para Livre); true se mudou. */
    responderEntregaPorId: (id, quando) => db.prepare('UPDATE entrega SET respondida_em = ? WHERE id = ? AND respondida_em IS NULL')
      .run(quando, id).changes > 0,
    /** Liga (ou troca) a Spec da demanda: `dono/repo#N`, já conferida (src/mapa.js). */
    ligarSpec: (id, spec) => db.prepare('UPDATE demanda SET spec = ? WHERE id = ?').run(spec, id).changes > 0,
    /** true se mudou (a demanda não estava concluída). */
    concluirDemanda: (id, quando) => db.prepare('UPDATE demanda SET concluida_em = ? WHERE id = ? AND concluida_em IS NULL').run(quando, id).changes > 0,
    /** Grava o acumulado do `result` e a diferença para o turno anterior; devolve a diferença (o turno). */
    gravarTurno({ sessaoId, fim, duracaoMs, resultado, modo = 'livre', retrato }) {
      const anterior = ultimoRetrato(sessaoId);
      const turno = diferenca(retrato, anterior);
      transacao(db, () => {
        const { lastInsertRowid } = insereTurno.run(sessaoId, fim, duracaoMs, resultado, modo, ...valores(retrato, turno));
        Object.entries(retrato.porModelo ?? {}).forEach(([modelo, acumulado]) => {
          insereModelo.run(lastInsertRowid, modelo, ...valores(acumulado, diferenca(acumulado, anterior?.porModelo?.[modelo] ?? null)));
        });
      });
      return turno;
    },
    /** O fim, a duração e o modo do último turno da sessão (o estado "terminou sem entrega"); null sem turno. */
    ultimoTurno: (sessaoId) => plano(db.prepare('SELECT fim, duracao_ms AS duracaoMs, modo FROM turno WHERE sessao_id = ? ORDER BY id DESC LIMIT 1')
      .get(sessaoId)),
    /** Soma dos turnos da sessão, o último turno e o total por modelo. */
    medicao(sessaoId) {
      const total = db.prepare(`SELECT COUNT(*) AS turnos, ${somar()} FROM turno WHERE sessao_id = ?`).get(sessaoId);
      const ultimo = db.prepare(`SELECT duracao_ms AS duracaoMs, modo, ${selecionar('_turno')} FROM turno WHERE sessao_id = ? ORDER BY id DESC LIMIT 1`).get(sessaoId);
      const modelos = db.prepare(`SELECT m.modelo AS modelo, ${somar('m.')} FROM turno_modelo m JOIN turno t ON t.id = m.turno_id
        WHERE t.sessao_id = ? GROUP BY m.modelo ORDER BY m.modelo`).all(sessaoId);
      const semRuido = (linha) => ({ ...linha, custo: arredondar(linha.custo) });
      return { turnos: total.turnos, total: semRuido(soMedicao(total)), ultimo: plano(ultimo), modelos: modelos.map((m) => semRuido(plano(m))) };
    },
    /** Uma pasta de projeto vista numa máquina; a vista mais nova vale. */
    verPasta({ maquina, caminho, nome, vistaEm }) {
      vePasta.run(maquina, caminho, nome, vistaEm);
    },
    /** As pastas vistas, da mais nova para a mais velha. */
    pastasVistas: () => listaPastas.all().map(plano),
    cadastro,
    /** O projeto pelo nome, sem diferença de maiúsculas, com as pastas e os nomes; null se não existe. */
    projeto: (nome) => cadastro().find((p) => p.nome.toLowerCase() === String(nome).toLowerCase()) ?? null,
    /**
     * Cria (nomeAtual null) ou troca o projeto inteiro: a linha, as pastas e os nomes, numa transação. O nome novo
     * diferente do atual renomeia: as pastas e os nomes vão junto (ON UPDATE CASCADE) e as demandas trocam o texto.
     * A validação é de quem chama (src/cadastro.js); aqui só as chaves do banco seguram o que escapar.
     */
    salvarProjeto(nomeAtual, { nome, cliente, escondido = false, pastas, repositorios, apelidos }, agora = Date.now()) {
      transacao(db, () => {
        if (nomeAtual === null) {
          db.prepare('INSERT INTO projeto (nome, cliente, escondido, criado_em, mudado_em) VALUES (?, ?, ?, ?, ?)')
            .run(nome, cliente, escondido ? 1 : 0, agora, agora);
        } else {
          const { nome: antes } = db.prepare('SELECT nome FROM projeto WHERE nome = ?').get(nomeAtual);
          db.prepare('UPDATE projeto SET nome = ?, cliente = ?, escondido = ?, mudado_em = ? WHERE nome = ?')
            .run(nome, cliente, escondido ? 1 : 0, agora, antes);
          // O lower() do SQLite só dobra ASCII (Órion ≠ órion): a chave é a do JS.
          if (antes !== nome) {
            const troca = db.prepare('UPDATE demanda SET projeto = ? WHERE id = ?');
            db.prepare('SELECT id, projeto FROM demanda').all().filter((d) => chave(d.projeto) === chave(antes)).forEach((d) => troca.run(nome, d.id));
          }
        }
        db.prepare('DELETE FROM projeto_pasta WHERE projeto = ?').run(nome);
        db.prepare('DELETE FROM projeto_nome WHERE projeto = ?').run(nome);
        const pasta = db.prepare('INSERT INTO projeto_pasta (projeto, maquina, caminho) VALUES (?, ?, ?)');
        Object.entries(pastas).forEach(([maquina, caminho]) => pasta.run(nome, maquina, caminho));
        const nomeDoProjeto = db.prepare('INSERT INTO projeto_nome (nome, projeto, tipo) VALUES (?, ?, ?)');
        repositorios.forEach((repositorio) => nomeDoProjeto.run(repositorio, nome, 'repositorio'));
        apelidos.forEach((apelido) => nomeDoProjeto.run(apelido, nome, 'apelido'));
      });
    },
    /** Os Clientes cadastrados (#233), em ordem de nome. */
    clientes: () => db.prepare(`${CLIENTE} ORDER BY nome`).all().map(plano),
    /** O Cliente pelo nome, sem diferença de maiúsculas; null se não existe. */
    cliente: (nome) => plano(db.prepare(`${CLIENTE} WHERE nome = ?`).get(nome)),
    /**
     * Cria (nomeAtual null) ou renomeia o Cliente; renomear leva os projetos dele, numa transação. Quem chama já
     * conferiu o nome (src/cadastro.js); o banco recusa o repetido (UNIQUE).
     */
    salvarCliente(nomeAtual, nome, agora = Date.now()) {
      transacao(db, () => {
        if (nomeAtual === null) {
          db.prepare('INSERT INTO cliente (nome, criado_em, mudado_em) VALUES (?, ?, ?)').run(nome, agora, agora);
          return;
        }
        const { nome: antes } = db.prepare('SELECT nome FROM cliente WHERE nome = ?').get(nomeAtual);
        db.prepare('UPDATE cliente SET nome = ?, mudado_em = ? WHERE nome = ?').run(nome, agora, antes);
        db.prepare('UPDATE projeto SET cliente = ? WHERE cliente = ?').run(nome, antes);
        db.prepare('UPDATE demanda SET cliente = ? WHERE cliente = ?').run(nome, antes);
      });
    },
    /** Os Blocos gravados da Ficha do cliente (#234); [] se o Cliente não existe. */
    fichaDoCliente: (nome) => JSON.parse(db.prepare('SELECT ficha FROM cliente WHERE nome = ?').get(nome)?.ficha ?? '[]'),
    /** Troca os Blocos da Ficha do cliente; quem chama já conferiu (src/ficha.js). */
    salvarFichaDoCliente(nome, blocos, agora = Date.now()) {
      db.prepare('UPDATE cliente SET ficha = ?, mudado_em = ? WHERE nome = ?').run(JSON.stringify(blocos), agora, nome);
    },
    /** Os Blocos gravados da Ficha do projeto (#236); [] se o projeto não existe. */
    fichaDoProjeto: (nome) => JSON.parse(db.prepare('SELECT ficha FROM projeto WHERE nome = ?').get(nome)?.ficha ?? '[]'),
    /** Troca os Blocos da Ficha do projeto; quem chama já conferiu (src/ficha.js). */
    salvarFichaDoProjeto(nome, blocos, agora = Date.now()) {
      db.prepare('UPDATE projeto SET ficha = ?, mudado_em = ? WHERE nome = ?').run(JSON.stringify(blocos), agora, nome);
    },
    /** Tira o Cliente sem projeto. true se apagou; false se não existe ou ainda tem projeto. */
    apagarCliente: (nome) => db.prepare(`DELETE FROM cliente WHERE nome = ?
      AND NOT EXISTS (SELECT 1 FROM projeto WHERE projeto.cliente = cliente.nome COLLATE NOCASE)`).run(nome).changes > 0,
    /** Tira o projeto, as pastas e os nomes; as demandas guardam o texto. true se existia. */
    apagarProjeto: (nome) => db.prepare('DELETE FROM projeto WHERE nome = ?').run(nome).changes > 0,
    /** As demandas do projeto, da mais nova para a mais velha (demanda.projeto guarda o nome como a pasta o tinha). */
    demandasDoProjeto: (nome) => db.prepare(`${DEMANDA} ORDER BY criada_em DESC, id`).all().map(plano).filter((d) => chave(d.projeto) === chave(nome)),
    /** As Análises da ficha do Cliente (#249), da mais nova para a mais velha. */
    analisesDoCliente: (nome) => db.prepare(`${DEMANDA} WHERE cliente = ? COLLATE NOCASE ORDER BY criada_em DESC, id`).all(nome).map(plano),
    demandasAbertas: () => db.prepare(`${DEMANDA} WHERE concluida_em IS NULL ORDER BY criada_em DESC, id`).all().map(plano),
    /** { chave do projeto: a marca mais nova entre a criação das demandas, as entregas e as ligações }. */
    ultimaAtividadePorProjeto() {
      const linhas = db.prepare(`SELECT d.projeto AS projeto, MAX(x.em) AS em FROM (
          SELECT id, criada_em AS em FROM demanda
          UNION ALL SELECT demanda_id, criada_em FROM entrega
          UNION ALL SELECT demanda_id, ligada_em FROM ligacao) x
        JOIN demanda d ON d.id = x.id GROUP BY d.projeto`).all();
      const porChave = {};
      linhas.forEach(({ projeto, em }) => { porChave[chave(projeto)] = Math.max(porChave[chave(projeto)] ?? em, em); });
      return porChave;
    },
    ligar,
    /** As chaves de todas as raias, na ordem gravada (depois projeto e repositório). */
    chavesDaMesa: () => db.prepare(`${CHAVES} ORDER BY ordem, projeto, repositorio`).all().map(chavesDaLinha),
    /**
     * Grava as chaves de uma raia: a linha nova nasce fora da Mesa, sem vigia, com medição automática e na última
     * ordem; a que existe muda só os campos que vieram. O projeto tem de existir (chave estrangeira).
     */
    salvarChavesDaMesa({ projeto, repositorio, naMesa, vigiado, auto, ordem }) {
      transacao(db, () => {
        const atual = db.prepare(`${CHAVES} WHERE projeto = ? AND repositorio = ?`).get(projeto, repositorio);
        if (!atual) {
          const { proxima } = db.prepare('SELECT COALESCE(MAX(ordem), 0) + 1 AS proxima FROM mesa_repo').get();
          db.prepare('INSERT INTO mesa_repo (projeto, repositorio, na_mesa, vigiado, auto, ordem) VALUES (?, ?, ?, ?, ?, ?)')
            .run(projeto, repositorio, bit(naMesa), bit(vigiado), bit(auto ?? true), ordem ?? proxima);
          return;
        }
        db.prepare('UPDATE mesa_repo SET na_mesa = ?, vigiado = ?, auto = ?, ordem = ? WHERE projeto = ? AND repositorio = ?').run(
          bit(naMesa ?? atual.naMesa), bit(vigiado ?? atual.vigiado), bit(auto ?? atual.auto), ordem ?? atual.ordem, projeto, repositorio,
        );
      });
    },
    /** Tira as chaves do projeto cujo repositório não está em `validos` (o projeto editado não o tem mais). */
    limparChavesDaMesa(projeto, validos) {
      const fica = new Set(validos.map(chave));
      const apagar = db.prepare('DELETE FROM mesa_repo WHERE projeto = ? AND repositorio = ?');
      return db.prepare(`${CHAVES} WHERE projeto = ?`).all(projeto).filter((l) => !fica.has(chave(l.repositorio)))
        .reduce((total, l) => total + apagar.run(projeto, l.repositorio).changes, 0);
    },
    /** Grava a Ação nova e o primeiro evento juntos (spec 3.1: o histórico antes de qualquer efeito). */
    registrarAcao(a, porQue) {
      transacao(db, () => {
        db.prepare(`INSERT INTO acao (id, projeto, repositorio, tipo, caixa, changes, titulo, estado, motivo, por_que, nota, quem, maquina, comando,
          modelo, contexto, pedida_em, refeita_de) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
          a.id, a.projeto, a.repositorio ?? '', a.tipo, a.caixa ?? null, JSON.stringify(a.changes), a.titulo, a.estado, a.motivo ?? null,
          a.porQue ?? null, a.nota ?? null, a.quem, a.maquina ?? null, a.comando ?? null, a.modelo ?? null, a.contexto ? JSON.stringify(a.contexto) : null,
          a.pedidaEm, a.refeitaDe ?? null,
        );
        db.prepare('INSERT INTO acao_evento (acao_id, em, de, para, por_que) VALUES (?, ?, NULL, ?, ?)').run(a.id, a.pedidaEm, a.estado, porQue);
      });
    },
    /** Uma transição: os campos e o evento na mesma transação. Sem evento, lança (nenhuma mudança sem histórico). */
    transitarAcao(id, campos, evento) {
      if (!evento?.para || !evento.porQue) throw new Error('a transição da Ação pede o evento');
      const pares = Object.entries(campos).filter(([k]) => Object.hasOwn(COLUNA_DA_ACAO_NOVA, k));
      transacao(db, () => {
        if (pares.length) {
          db.prepare(`UPDATE acao SET ${pares.map(([k]) => `${COLUNA_DA_ACAO_NOVA[k]} = ?`).join(', ')} WHERE id = ?`).run(...pares.map(([k, v]) => (k === 'changes' ? JSON.stringify(v) : v)), id);
        }
        db.prepare('INSERT INTO acao_evento (acao_id, em, de, para, por_que, regra) VALUES (?, ?, ?, ?, ?, ?)')
          .run(id, evento.em, evento.de ?? null, evento.para, evento.porQue, evento.regra ?? null);
      });
    },
    /** O relógio do prazo (Dev-flow fora e de volta): só prazoAte e prazoParadoEm, sem evento, porque não é transição. */
    ajustarPrazo(id, { prazoAte, prazoParadoEm }) {
      const pares = Object.entries({ prazo_ate: prazoAte, prazo_parado_em: prazoParadoEm }).filter(([, v]) => v !== undefined);
      if (pares.length) db.prepare(`UPDATE acao SET ${pares.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...pares.map(([, v]) => v), id);
    },
    /** A Ação nova do "tentar de novo" desta, ou null. */
    refeitaPor: (id) => db.prepare('SELECT id FROM acao WHERE refeita_de = ? ORDER BY pedida_em DESC LIMIT 1').get(id)?.id ?? null,
    lerAcao: (id) => acaoNovaDaLinha(db.prepare(`${ACAO_NOVA} WHERE id = ?`).get(id)),
    /** As Ações da raia pedidas desde `desde` (a Ação repetida no mesmo dia pede nota), em qualquer estado. */
    acoesDesde: (projeto, repositorio, desde) => db.prepare(`${ACAO_NOVA} WHERE projeto = ? AND repositorio = ? AND pedida_em >= ? ORDER BY pedida_em, rowid`)
      .all(projeto, repositorio ?? '', desde).map(acaoNovaDaLinha),
    /**
     * As Ações encerradas (validada, cancelada, resolvida) da raia antes do cursor (`ate`, a hora do último evento, e
     * `depois`, o id: no mesmo ms, só as de id menor), a mais recente primeiro, com `encerradaEm`. O histórico da
     * Raia (#127).
     */
    acoesEncerradas: (projeto, repositorio, { ate, depois = '' }, limite) => db.prepare(`SELECT * FROM (SELECT x.*, (SELECT MAX(em) FROM acao_evento WHERE acao_id = x.id) AS encerradaEm
      FROM (${ACAO_NOVA} WHERE projeto = ? AND repositorio = ? AND estado IN ('validada', 'cancelada', 'resolvida')) x)
      WHERE encerradaEm < ? OR (encerradaEm = ? AND id < ?)
      ORDER BY encerradaEm DESC, id DESC LIMIT ?`).all(projeto, repositorio ?? '', ate, ate, depois, limite).map(acaoNovaDaLinha),
    /**
     * As Ações do projeto (todas as raias, sem diferença de maiúsculas), a mais nova primeiro, até `limite`; a
     * encerrada leva `encerradaEm`. A página do Projeto (#127).
     */
    acoesDoProjeto: (nome, limite) => db.prepare(`SELECT x.*, CASE WHEN x.estado IN ('validada', 'cancelada', 'resolvida')
      THEN (SELECT MAX(em) FROM acao_evento WHERE acao_id = x.id) END AS encerradaEm FROM (${ACAO_NOVA}) x ORDER BY pedidaEm DESC`).all()
      .filter((a) => chave(a.projeto) === chave(nome)).slice(0, limite).map(acaoNovaDaLinha),
    /** As Ações ativas (com a Divergência aberta), da mais antiga para a mais nova. */
    acoesEmCurso: () => db.prepare(`${ACAO_NOVA} WHERE estado IN ${ATIVAS} ORDER BY pedida_em, rowid`).all().map(acaoNovaDaLinha),
    /** O histórico da Ação, na ordem em que aconteceu. Só recebe INSERT: nenhuma função apaga linha daqui. */
    historicoDaAcao: (id) => db.prepare('SELECT em, de, para, por_que AS porQue, regra FROM acao_evento WHERE acao_id = ? ORDER BY id').all(id).map(plano),
    /** Abre um alarme (spec-auditoria, 2) e devolve-o; o índice recusa o segundo aberto na mesma regra e alvo. */
    abrirAlarme({ regra, alvo, rotulo, detalhe, abertoEm, avisado }) {
      const { lastInsertRowid } = db.prepare('INSERT INTO alarme (regra, alvo, rotulo, detalhe, aberto_em, avisado) VALUES (?, ?, ?, ?, ?, ?)')
        .run(regra, alvo, rotulo, detalhe, abertoEm, bit(avisado));
      return alarmeDaLinha(db.prepare(`${ALARME} WHERE id = ?`).get(lastInsertRowid));
    },
    fecharAlarme: (id, em) => db.prepare('UPDATE alarme SET fechado_em = ? WHERE id = ? AND fechado_em IS NULL').run(em, id).changes > 0,
    /** Os alarmes abertos, do mais antigo ao mais novo. */
    alarmesAbertos: () => db.prepare(`${ALARME} WHERE fechado_em IS NULL ORDER BY aberto_em, id`).all().map(alarmeDaLinha),
    /** Os fechados desde `desde`, do mais novo ao mais antigo. */
    alarmesFechados: (desde, limite) => db.prepare(`${ALARME} WHERE fechado_em >= ? ORDER BY fechado_em DESC, id DESC LIMIT ?`).all(desde, limite).map(alarmeDaLinha),
    /** Grava uma rodada do Checkup e devolve-a. */
    gravarCheckup({ em, gatilho, situacao = null, achados = [], ms = 0, entrada = 0, saida = 0, cacheLido = 0, cacheGravado = 0, custo = 0, erro = null }) {
      const { lastInsertRowid } = db.prepare(`INSERT INTO checkup (em, gatilho, situacao, achados, ms, entrada, saida, cache_lido, cache_gravado, custo_api_usd, erro)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(em, gatilho, situacao, JSON.stringify(achados), ms, entrada, saida, cacheLido, cacheGravado, custo, erro);
      return checkupDaLinha(db.prepare(`${CHECKUP} WHERE id = ?`).get(lastInsertRowid));
    },
    /** A última rodada (com `semErro`, a última que chegou ao fim), ou null. */
    ultimoCheckup: ({ semErro = false } = {}) => checkupDaLinha(db.prepare(`${CHECKUP}${semErro ? ' WHERE erro IS NULL' : ''} ORDER BY em DESC, id DESC LIMIT 1`).get()),
    /** As rodadas desde `desde`, da mais nova para a mais antiga. */
    checkupsDesde: (desde, limite) => db.prepare(`${CHECKUP} WHERE em >= ? ORDER BY em DESC, id DESC LIMIT ?`).all(desde, limite).map(checkupDaLinha),
    /** Os alarmes que abriram ou fecharam desde `desde` (e os ainda abertos), do mais novo ao mais antigo. */
    alarmesDesde: (desde, limite) => db.prepare(`${ALARME} WHERE aberto_em >= ? OR fechado_em >= ? OR fechado_em IS NULL
      ORDER BY aberto_em DESC, id DESC LIMIT ?`).all(desde, desde, limite).map(alarmeDaLinha),
    /** As mudanças de estado das Ações desde `desde`, com o título e o tipo da Ação, da mais antiga à mais nova (as últimas `limite`). */
    eventosDeAcoesDesde: (desde, limite) => db.prepare(`SELECT * FROM (SELECT e.id, e.acao_id AS acaoId, a.titulo, a.tipo, e.em, e.de, e.para,
      e.por_que AS porQue, e.regra FROM acao_evento e JOIN acao a ON a.id = e.acao_id WHERE e.em >= ? ORDER BY e.id DESC LIMIT ?) ORDER BY id`)
      .all(desde, limite).map(({ id: _id, ...e }) => e),
    /**
     * As Investigações propostas ou encerradas desde `desde`, a última linha de cada Ação, com o título e o tipo dela,
     * na ordem em que foram propostas (as últimas `limite`). A leitura `investigacoes` da Auditoria.
     */
    investigacoesDesde: (desde, limite) => db.prepare(`SELECT * FROM (SELECT i.*, a.titulo, a.tipo FROM (${INVESTIGACAO}) i JOIN acao a ON a.id = i.acaoId
      WHERE i.id IN (SELECT MAX(id) FROM investigacao GROUP BY acao_id) AND (i.em >= ? OR i.saiuEm >= ?) ORDER BY i.id DESC LIMIT ?) ORDER BY id`)
      .all(desde, desde, limite).map(plano),
    /** Grava uma rodada da Auditoria e devolve-a. */
    gravarAuditoria({ em, criadas = [], comentadas = [], resumo = null, ms = 0, entrada = 0, saida = 0, cacheLido = 0, cacheGravado = 0, custo = 0, erro = null }) {
      const { lastInsertRowid } = db.prepare(`INSERT INTO auditoria (em, criadas, comentadas, resumo, ms, entrada, saida, cache_lido, cache_gravado, custo_api_usd, erro)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(em, JSON.stringify(criadas), JSON.stringify(comentadas), resumo, ms, entrada, saida, cacheLido, cacheGravado, custo, erro);
      return auditoriaDaLinha(db.prepare(`${AUDITORIA} WHERE id = ?`).get(lastInsertRowid));
    },
    /** A última rodada da Auditoria, ou null. */
    ultimaAuditoria: () => auditoriaDaLinha(db.prepare(`${AUDITORIA} ORDER BY em DESC, id DESC LIMIT 1`).get()),
    /** true se a sessão estava ligada. */
    desligar: (sessaoId) => db.prepare('DELETE FROM ligacao WHERE sessao_id = ?').run(sessaoId).changes > 0,
    ligacaoDe: (sessaoId) => plano(db.prepare(`${LIGACAO} WHERE sessao_id = ?`).get(sessaoId)),
    ligacoesDaDemanda: (demandaId) => db.prepare(`${LIGACAO} WHERE demanda_id = ? ORDER BY ligada_em, sessao_id`).all(demandaId).map(plano),
    /** "Nova demanda com esta sessão": a demanda e a ligação entram juntas, ou nenhuma. */
    criarDemandaLigada(demanda, ligacao) {
      transacao(db, () => {
        criarDemanda(demanda);
        ligar(ligacao);
      });
    },
    fechar: () => db.close(),
  };
}
