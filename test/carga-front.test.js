import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  alturaDaBarra, bytes, confirmarEncerrar, confirmarLimpar, confirmarReiniciar, ha, linhaFechada, medidorDe, memNota, notaCurta,
  notaDaCarga, ordemFixa, pontos, resumoCurto, rotuloDeLimpar, selo, subtitulo, textoAcoesDesligadas, textoDoMedidor,
  textoSemLeitura, tituloDaLista, vezes,
} from '../public/carga-format.js';

const medidas = {
  cpu: { ratio: 3.78, cores: 8, load: [30.2, 17.2, 9.5], nivel: 'critica' },
  mem: { freePct: 32, pressure: 'aviso', totalBytes: 17179869184, swap: null, nivel: 'alta' },
  disco: { freeBytes: 13e9, totalBytes: 494e9, nivel: 'critica' },
  containers: null,
};

test('números em pt-BR: bytes, vezes e há quanto tempo', () => {
  assert.equal(bytes(13e9), '13 GB');
  assert.equal(bytes(7.4e9), '7,4 GB');
  assert.equal(bytes(37e6), '37 MB');
  assert.equal(bytes(null), '?');
  assert.equal(vezes(3.78), '3,8×');
  assert.equal(vezes(0.35), '0,4×');
  assert.equal(ha(10_000, 14_000), 'há 4 s');
  assert.equal(ha(0, 1), 'nunca');
  assert.equal(ha(1_000, 181_000), 'há 3 min');
});

test('medidor: texto do que puxou a pior Máquina e altura de cada barra', () => {
  assert.equal(textoDoMedidor({ nivel: 'critica', puxou: 'cpu', medidas }), '3,8×');
  assert.equal(textoDoMedidor({ nivel: 'alta', puxou: 'disco', medidas }), 'disco 13 GB');
  assert.equal(textoDoMedidor({ nivel: 'alta', puxou: 'mem', medidas }), 'memória');
  // Na VPS, sem pressão do macOS: quanto sobra, com a palavra (quadro Textos).
  assert.equal(textoDoMedidor({ nivel: 'alta', puxou: 'mem', medidas: { mem: { freePct: 9 } } }), 'mem. 9% livre');
  assert.equal(textoDoMedidor({ nivel: 'sem-leitura', puxou: null, medidas: null }), '?');
  assert.equal(alturaDaBarra({ nivel: 'critica' }), 16);
  assert.equal(alturaDaBarra({ nivel: 'sem-leitura' }), 16);
  assert.equal(alturaDaBarra({ nivel: 'alta' }), 11);
  assert.equal(alturaDaBarra({ nivel: 'normal', medidas: { cpu: { ratio: 0 } } }), 4);
  assert.equal(alturaDaBarra({ nivel: 'normal', medidas: { cpu: { ratio: 1.4 } } }), 8);
});

test('subtítulo e nota da memória', () => {
  assert.equal(subtitulo({ tipo: 'mac', medidas }), '8 núcleos', 'sistema e chip ainda não lidos: a linha só some');
  assert.equal(subtitulo({ tipo: 'linux', medidas: { ...medidas, cpu: { ...medidas.cpu, cores: 2 }, containers: 10 } }), '2 núcleos, 10 containers');
  assert.equal(memNota(medidas.mem, 'mac'), '5,1 GB de 16 GB, pressão aviso');
  assert.equal(memNota({ freePct: 50, pressure: null, totalBytes: 4e9, swap: null }), '2 GB de 4 GB');
  assert.equal(memNota({ freePct: 50, pressure: null, totalBytes: 4e9, swap: { usedBytes: 0, totalBytes: 4.3e9 } }), '2 GB de 4 GB', 'swap sem uso não aparece');
  assert.equal(memNota({ freePct: 50, pressure: null, totalBytes: 8.6e9, swap: { usedBytes: 2.1e9, totalBytes: 4.3e9 } }), '4,3 GB de 8,6 GB, swap 2,1 GB');
});

test('ordem fixa: o que já estava fica no lugar, as vagas vão para quem mais pesa', () => {
  const chave = (x) => x.id;
  const primeira = ordemFixa([{ id: 'a' }, { id: 'b' }, { id: 'c' }], chave, [], 2);
  assert.deepEqual(primeira.ordem, ['a', 'b']);
  const segunda = ordemFixa([{ id: 'c' }, { id: 'b' }, { id: 'd' }], chave, primeira.ordem, 2);
  assert.deepEqual(segunda.ordem, ['b', 'c'], 'b continua no topo; a saiu e c entrou no fim');
});

test('gráfico da última hora: pontos dentro do quadro e a linha do limite de alta', () => {
  const now = 3_600_000;
  const { linha, limite } = pontos([[0, 1, 50], [1_800_000, 2, 40], [now, 4, 30]], 1, { now });
  const xs = linha.split(' ').map((p) => Number(p.split(',')[0]));
  assert.deepEqual(xs, [0, 80, 160]);
  assert.ok(limite > 0 && limite < 28);
  assert.deepEqual(pontos([[0, 1, 50]], 1, { now }), { linha: '', limite: null }, 'um ponto só não vira linha');
});

const mac = { id: 'mac', nome: 'Mac', tipo: 'mac', nivel: 'normal', puxou: 'cpu', medidas: { ...medidas, cpu: { ...medidas.cpu, ratio: 0.6, nivel: 'normal' } } };
const semLeitura = { id: 'vps-openclaw', nome: 'vps-openclaw', tipo: 'linux', nivel: 'sem-leitura', puxou: null, medidas: null };

test('medidor: sem leitura pesa como alta, não passa por tranquila', () => {
  const m = medidorDe({ maquinas: [mac, semLeitura], pior: { id: 'vps-openclaw', nivel: 'sem-leitura' } });
  assert.equal(m.nivel, 'sem-leitura');
  assert.equal(m.quieto, false, 'aparece o nome e o "?" ao lado das barras');
  assert.deepEqual([m.nome, m.texto], ['vps-openclaw', '?']);
  assert.equal(m.rotulo, 'Carga das máquinas: vps-openclaw sem leitura');
  assert.equal(m.titulo, 'Mac: normal\nvps-openclaw: sem leitura');
  assert.deepEqual(m.barras.map((b) => [b.nivel, b.altura]), [['normal', 6], ['sem-leitura', 16]]);
});

test('medidor: tudo normal fica quieto, só as barras (o leitor de tela diz com vírgula)', () => {
  const m = medidorDe({ maquinas: [mac], pior: { id: 'mac', nivel: 'normal' } });
  assert.equal(m.quieto, true);
  assert.equal(m.rotulo, 'Carga das máquinas, tudo normal');
  assert.equal(medidorDe({ maquinas: [] }), null, 'sem Máquina não há medidor');
});

test('medidor: mostra a pior que o servidor escolheu (a alta de verdade ganha da sem leitura)', () => {
  const vps = { id: 'vps-dev', nome: 'vps-dev', tipo: 'linux', nivel: 'alta', puxou: 'disco', medidas };
  const m = medidorDe({ maquinas: [mac, semLeitura, vps], pior: { id: 'vps-dev', nivel: 'alta' } });
  assert.deepEqual([m.nivel, m.nome, m.texto], ['alta', 'vps-dev', 'disco 13 GB']);
});

// ---------- fidelidade ao quadro Web-Maquinas / Cel-Maquinas (vírgulas, selo, notas curtas, confirmações do Textos) ----------
const vpsDev = {
  id: 'vps-dev', nome: 'vps-dev', tipo: 'linux', nivel: 'alta', puxou: 'mem', lidoEm: 0, sistema: 'Ubuntu 24.04', chip: 'AMD EPYC 7763',
  medidas: {
    cpu: { ratio: 0.9, cores: 4, load: [3.6, 3.1, 2.8], nivel: 'normal' },
    mem: { freePct: 9, pressure: null, totalBytes: 16e9, swap: { usedBytes: 2e9, totalBytes: 4e9 }, nivel: 'alta' },
    disco: { freeBytes: 48e9, totalBytes: 160e9, nivel: 'normal' },
    containers: 8,
  },
};
const macM3 = {
  id: 'mac', nome: 'Mac', tipo: 'mac', nivel: 'normal', puxou: 'cpu', lidoEm: 0, sistema: 'macOS 15.2', chip: 'Apple M3 Pro',
  medidas: {
    cpu: { ratio: 0.6, cores: 12, load: [7.1, 6.4, 5.9], nivel: 'normal' },
    mem: { freePct: 41, pressure: 'normal', totalBytes: 2 ** 34, swap: null, nivel: 'normal' },
    disco: { freeBytes: 212e9, totalBytes: 994e9, nivel: 'normal' },
    containers: null,
  },
};
const openclaw = { id: 'vps-openclaw', nome: 'vps-openclaw', tipo: 'linux', nivel: 'sem-leitura', erro: 'o SSH não respondeu', lidoEm: 1, medidas: null };

test('bytes sem ",0": 2 GB, não 2,0 GB', () => {
  assert.equal(bytes(2e9), '2 GB');
  assert.equal(bytes(1.44e9), '1,4 GB');
  assert.equal(bytes(980e6), '980 MB');
});

test('textos da Máquina aberta com vírgulas, como o canvas', () => {
  assert.equal(subtitulo(vpsDev), 'Ubuntu 24.04, AMD EPYC 7763, 4 núcleos, 8 containers');
  assert.equal(subtitulo({ ...vpsDev, chip: null, medidas: { ...vpsDev.medidas, containers: 1 } }), 'Ubuntu 24.04, 4 núcleos, 1 container');
  assert.equal(subtitulo(macM3), 'macOS 15.2, Apple M3 Pro, 12 núcleos');
  assert.equal(subtitulo({ ...openclaw, sistema: 'Debian 12', chip: null }), 'Debian 12', 'sem leitura agora, o sistema da última conexão fica');
  assert.equal(notaDaCarga(vpsDev.medidas.cpu), 'carga 3,6, 3,1, 2,8');
  assert.equal(memNota(vpsDev.medidas.mem), '1,4 GB de 16 GB, swap 2 GB');
  assert.equal(memNota(macM3.medidas.mem, 'mac'), '6,6 GB de 16 GB, pressão normal', 'Mac em GB da Apple (potência de 2)');
  assert.equal(memNota({ freePct: null, pressure: null, totalBytes: 8e9, swap: null }), '8 GB no total');
});

test('selo: o nível e a medida que puxou', () => {
  assert.equal(selo(vpsDev), 'Alta: memória');
  assert.equal(selo({ ...vpsDev, nivel: 'critica', puxou: 'cpu' }), 'Crítica: processador');
  assert.equal(selo(macM3), 'Normal');
  assert.equal(selo(openclaw), 'Sem leitura');
});

test('sem leitura: o motivo e há quanto tempo', () => {
  assert.equal(textoSemLeitura(openclaw, 120_000), 'Sem leitura: o SSH não respondeu há 2 min.');
  assert.equal(textoSemLeitura({ ...openclaw, lidoEm: null, erro: 'lendo pela primeira vez' }, 5), 'Sem leitura: lendo pela primeira vez.');
});

test('nota curta das medidas no celular: unidade e o nível quando não é normal', () => {
  assert.equal(notaCurta({ unidade: '', nivel: 'normal' }), 'normal');
  assert.equal(notaCurta({ unidade: 'livre', nivel: 'alta' }), 'livre, alta');
  assert.equal(notaCurta({ unidade: 'livres', nivel: 'normal' }), 'livres');
  assert.equal(notaCurta({ unidade: 'livres', nivel: 'critica' }), 'livres, crítica');
});

test('linha fechada: subtítulo e os três números (web)', () => {
  const mac = linhaFechada(macM3, 4000);
  assert.equal(mac.sub, 'macOS 15.2, Apple M3 Pro, 12 núcleos');
  assert.deepEqual(mac.numeros.map((n) => n.texto), ['proc. 0,6×', 'mem. normal', 'disco 212 GB']);
  assert.equal(linhaFechada(vpsDev, 0).sub, 'Ubuntu 24.04, AMD EPYC 7763, 4 núcleos', 'fechada, sem os containers: cabe na coluna');
  assert.deepEqual(linhaFechada(vpsDev, 0).numeros.map((n) => [n.texto, n.nivel]), [['proc. 0,9×', 'normal'], ['mem. 9% livre', 'alta'], ['disco 48 GB', 'normal']]);
  const semLer = linhaFechada(openclaw, 120_000);
  assert.equal(semLer.sub, 'Sem leitura: o SSH não respondeu há 2 min.');
  assert.deepEqual(semLer.numeros, []);
});

test('resumo curto das fechadas no celular', () => {
  assert.equal(resumoCurto(macM3, 0), 'Normal: proc. 0,6×, disco 212 GB');
  assert.equal(resumoCurto(vpsDev, 0), 'Alta: proc. 0,9×, mem. 9% livre, disco 48 GB');
  assert.equal(resumoCurto(openclaw, 120_000), 'Sem leitura há 2 min');
  assert.equal(resumoCurto({ ...openclaw, lidoEm: null, erro: 'lendo pela primeira vez' }, 5), 'Sem leitura: lendo pela primeira vez.');
});

test('título da lista do que pesa', () => {
  assert.equal(tituloDaLista({ ...vpsDev, pesa: { totalContainers: 8 } }), 'Containers, 8');
  assert.equal(tituloDaLista({ ...vpsDev, pesa: { totalContainers: 0 } }), 'Processos');
  assert.equal(tituloDaLista({ ...macM3, pesa: { totalContainers: 0 } }), 'O que mais pesa');
});

test('limpar: o botão diz o verbo e a confirmação repete', () => {
  const docker = { id: 'docker', titulo: 'Docker: imagens e cache de build sem uso', bytes: 6.2e9, nota: 'volumes, containers e as imagens que eles usam' };
  assert.equal(rotuloDeLimpar(docker), 'Limpar o Docker');
  assert.equal(rotuloDeLimpar({ id: 'journal', titulo: 'Logs antigos do sistema' }), 'Apagar os logs antigos');
  assert.equal(rotuloDeLimpar({ id: 'outro', titulo: 'Outra coisa' }), 'Outra coisa');
  assert.deepEqual(confirmarLimpar(docker, vpsDev), {
    titulo: 'Limpar o Docker na vps-dev?',
    texto: 'Libera 6,2 GB de imagens e cache sem uso. Os volumes, os containers e as imagens deles ficam.',
    manter: 'Manter',
    botao: 'Limpar o Docker',
  });
  assert.equal(confirmarLimpar({ id: 'npm', titulo: 'Cache do npm', bytes: 2.3e9 }, macM3).titulo, 'Limpar o cache do npm no Mac?');
  assert.equal(confirmarLimpar({ id: 'novo', titulo: 'Novo', bytes: 1e9, nota: 'o resto' }, vpsDev).texto, 'Libera 1 GB. Fica o resto.');
});

test('encerrar e reiniciar: textos do quadro Textos', () => {
  assert.deepEqual(confirmarEncerrar({ nome: 'Google Chrome', n: 22, cpu: 31 }, { tipo: 'mac', nome: 'Mac' }), {
    titulo: 'Encerrar o Google Chrome no Mac?',
    texto: 'São 22 processos, 31% de um núcleo agora. Ele recebe o pedido para fechar; nada é forçado.',
    manter: 'Manter aberto',
    botao: 'Encerrar',
  });
  assert.equal(confirmarEncerrar({ nome: 'Slack', n: 1, cpu: 4 }, { tipo: 'mac', nome: 'Mac' }).texto, 'Usa 4% de um núcleo agora. Ele recebe o pedido para fechar; nada é forçado.');
  assert.deepEqual(confirmarReiniciar({ name: 'jaguar-api' }, vpsDev), {
    titulo: 'Reiniciar o jaguar-api na vps-dev?',
    texto: 'O Docker pede para ele parar, força depois de 10 s e sobe de novo.',
    manter: 'Manter',
    botao: 'Reiniciar',
  });
});

test('ações desligadas: quanto daria e onde ligar', () => {
  assert.deepEqual(textoAcoesDesligadas([{ bytes: 6.2e9 }, { bytes: 1.1e9 }]), ['Daria para liberar 7,3 GB. Ligue ', 'Agir nas máquinas', ' nos Ajustes, no próprio Mac.']);
});

test('as Sobras de Demandas da Máquina contam na linha fechada (#246): "1 Sobra", "2 Sobras"', () => {
  const sobra = { sessaoId: 's1', demandaId: 'd1', titulo: 'Pix', worktree: '/w', limpeza: 'ficou', motivo: 'mudança sem commit', em: 0 };
  assert.equal(resumoCurto({ ...macM3, sobras: [sobra] }, 0), 'Normal: proc. 0,6×, disco 212 GB, 1 Sobra');
  assert.equal(linhaFechada({ ...macM3, sobras: [sobra, sobra] }, 0).sobras, '2 Sobras');
  assert.equal(linhaFechada({ ...macM3, sobras: [sobra, sobra] }, 0).numeros.length, 3, 'os três números seguem alinhados');
  assert.equal(linhaFechada({ ...openclaw, sobras: [sobra] }, 120_000).sobras, '1 Sobra', 'também sem leitura');
  assert.equal(linhaFechada(macM3, 0).sobras, null);
  assert.equal(resumoCurto({ ...openclaw, sobras: [sobra] }, 120_000), 'Sem leitura há 2\u00a0min, 1 Sobra');
  assert.equal(resumoCurto({ ...macM3, sobras: [] }, 0), 'Normal: proc. 0,6×, disco 212 GB');
});
