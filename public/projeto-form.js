// O formulário de projeto (spec do PR 6, quadros NovoProjeto, EditarProjeto e GavetaEditar): Novo, Editar, Apagar e
// "Ligar a um projeto" da gaveta, e o Novo e o Editar cliente (#233, quadro Cad-Estados), todos na janela #projeto-janela. Cada máquina da escolha tem um cartão com a pasta:
// as sugestões vêm de GET /api/cadastro/pastas e o estado da pasta (e os repositórios dentro dela) de
// GET /api/cadastro/repositorios. Quem salva valida é o servidor (src/cadastro.js); a recusa aparece no alerta.
import { confirmar } from './confirmacao.js';
import { fecharAoTocarFora } from './fechar-fora.js';
import { el } from './format.js';
import { comApelido, estadoDaPasta, recusaDoApagarCliente, rotaDoClienteNaApi } from './projetos.js';

const ESPERA_SUGESTAO_MS = 250;
const rotaNaApi = (nome, resto = '') => `/api/projetos/${encodeURIComponent(nome)}${resto}`;
/** "no Mac", "na vps-dev". */
const naMaquina = (m) => `${m.id === 'mac' ? 'no' : 'na'} ${m.nome}`;
let sequencia = 0;

function campoDeTexto(rotulo, valor, { maximo, mono = false } = {}) {
  const campo = el('label', 'launch-field', rotulo);
  const input = el('input', `launch-input${mono ? ' projeto-mono' : ''}`);
  input.value = valor ?? '';
  input.autocomplete = 'off';
  if (maximo) input.maxLength = maximo;
  campo.append(input);
  return { campo, input };
}

function opcao(valor, texto) {
  const no = el('option', '', texto);
  no.value = valor;
  return no;
}

/** O Cliente do projeto: um dos cadastrados (GET /api/clientes) ou nenhum. Até a lista chegar, só o de agora. */
function campoDoCliente(api, atual) {
  const campo = el('label', 'launch-field', 'Cliente');
  const select = el('select', 'launch-input');
  select.append(opcao('', 'Sem cliente'), ...(atual ? [opcao(atual, atual)] : []));
  select.value = atual ?? '';
  campo.append(select);
  api.get('/api/clientes').then(({ clientes }) => {
    const escolhido = select.value;
    select.replaceChildren(opcao('', 'Sem cliente'), ...clientes.map((c) => opcao(c.nome, c.nome)));
    select.value = clientes.some((c) => c.nome === escolhido) ? escolhido : '';
  }).catch(() => {});
  return { campo, valor: () => select.value || null };
}

function botao(texto, classe, aoClicar) {
  const no = el('button', classe, texto);
  no.type = 'button';
  if (aoClicar) no.addEventListener('click', aoClicar);
  return no;
}

function cabeca(titulo, sub) {
  const topo = el('header', 'picker-head');
  const textos = el('div');
  const h2 = el('h2', '', titulo);
  h2.id = 'projeto-janela-titulo';
  textos.append(h2);
  if (sub) textos.append(sub instanceof Node ? sub : el('p', 'picker-sub', sub));
  topo.append(textos);
  return topo;
}

/**
 * @param {{ api: object, dialog: HTMLDialogElement, confirmacao: HTMLDialogElement }} opcoes confirmacao: a janela do
 *   "Apagar projeto?" (confirmacao.js)
 */
export function createProjetoForm({ api, dialog, confirmacao }) {
  let ocupado = false;
  fecharAoTocarFora(dialog, { podeFechar: () => !ocupado });

  /** Mostra o cartão e devolve uma Promise com o que a janela deixou (null se fechou sem salvar). */
  function mostrar(card, foco) {
    dialog.setAttribute('aria-labelledby', 'projeto-janela-titulo');
    dialog.replaceChildren(card);
    if (!dialog.open) dialog.showModal();
    foco?.focus();
    return new Promise((resolve) => {
      dialog.addEventListener('close', () => resolve(dialog.resultado ?? null), { once: true });
      dialog.resultado = null;
    });
  }

  const fechar = (resultado) => {
    dialog.resultado = resultado;
    dialog.close();
  };

  /**
   * O cartão de uma máquina: o campo da pasta (com as sugestões), o estado lido e os repositórios de dentro.
   * @param {object} contexto repositorios (Set dos marcados), novo (marca de cara os repositórios achados), dono (o nome
   *   do projeto em edição: a pasta dele não vem como "já é de")
   */
  function cartaoDaMaquina(m, caminho, contexto) {
    const cartao = el('div', 'projeto-maquina');
    const estado = el('span', 'projeto-maquina-estado');
    const topo = el('div', 'projeto-maquina-topo');
    topo.append(el('span', 'projeto-maquina-nome', m.nome), estado);
    const ancora = el('div', 'projeto-ancora');
    const campo = el('input', 'launch-input projeto-mono');
    campo.value = caminho ?? '';
    campo.autocomplete = 'off';
    campo.spellcheck = false;
    campo.placeholder = 'pasta nesta máquina, se houver';
    campo.setAttribute('aria-label', `Pasta ${naMaquina(m)}`);
    const lista = el('ul', 'projeto-sugestoes');
    lista.id = `projeto-sugestoes-${sequencia += 1}`;
    lista.setAttribute('role', 'listbox');
    lista.hidden = true;
    campo.setAttribute('role', 'combobox');
    campo.setAttribute('aria-autocomplete', 'list');
    campo.setAttribute('aria-controls', lista.id);
    campo.setAttribute('aria-expanded', 'false');
    // O mousedown na barra de rolagem da lista não tira o foco do campo (senão a lista fecha).
    lista.addEventListener('mousedown', (event) => event.preventDefault());
    ancora.append(campo, lista);
    const detalhe = el('div', 'projeto-maquina-detalhe');
    cartao.append(topo, ancora, detalhe);

    if (m.fora) {
      campo.readOnly = true;
      estado.textContent = 'fora dos Ajustes';
      estado.dataset.estado = 'vazia';
      detalhe.append(el('span', 'projeto-ajuda', 'A máquina saiu dos Ajustes; a pasta fica gravada como está.'));
      // lido: false e sem caixas, para o envio manter os repositórios gravados.
      return { cartao, maquina: m.id, valor: () => campo.value, lido: () => false, caixas: () => [] };
    }

    let leitura = 0;
    let espera = null;
    let marcado = -1;
    let itens = [];
    let lidoComSucesso = false;
    let marcas = [];

    function pintarEstado(lido) {
      lidoComSucesso = !lido || !(lido.lendo || lido.invalido || lido.erro);
      marcas = [];
      const { estado: tipo, texto, ajuda, proprio, tentar } = estadoDaPasta(lido);
      estado.textContent = texto;
      estado.dataset.estado = tipo;
      cartao.dataset.estado = tipo;
      detalhe.replaceChildren();
      if (proprio) detalhe.append(el('span', 'projeto-repo-unico', 'A própria pasta é um repositório'));
      if (lido?.repositorios?.length) {
        const caixas = el('fieldset', 'projeto-caixas');
        caixas.append(el('legend', '', 'Repositórios que fazem parte do projeto'));
        lido.repositorios.forEach((nome) => {
          if (contexto.novo && !contexto.vistos.has(nome)) contexto.repositorios.add(nome);
          contexto.vistos.add(nome);
          const caixa = el('label', 'projeto-caixa');
          const marca = el('input');
          marca.type = 'checkbox';
          marca.checked = contexto.repositorios.has(nome);
          marca.addEventListener('change', () => (marca.checked ? contexto.repositorios.add(nome) : contexto.repositorios.delete(nome)));
          marcas.push({ nome, marca });
          caixa.append(marca, el('span', '', nome));
          caixas.append(caixa);
        });
        detalhe.append(caixas);
      }
      if (ajuda) detalhe.append(el('span', 'projeto-ajuda', ajuda));
      if (tentar) detalhe.append(botao('↻ tentar de novo', 'projeto-chip-botao', conferir));
    }

    async function conferir() {
      const vez = leitura += 1;
      const caminhoAgora = campo.value.trim();
      if (!caminhoAgora) return pintarEstado(null);
      pintarEstado({ lendo: true });
      let lido;
      try {
        lido = await api.get(`/api/cadastro/repositorios?maquina=${encodeURIComponent(m.id)}&caminho=${encodeURIComponent(caminhoAgora)}`);
      } catch (error) {
        lido = error.status === 400 ? { invalido: error.message } : { erro: `não consegui falar com a ${m.nome} agora` };
      }
      if (vez === leitura) pintarEstado(lido);
      return undefined;
    }

    function fecharLista() {
      // A busca que ainda ia sair (digitou e fechou antes dos 250 ms) não reabre a lista.
      clearTimeout(espera);
      lista.hidden = true;
      campo.setAttribute('aria-expanded', 'false');
      campo.removeAttribute('aria-activedescendant');
      marcado = -1;
    }

    function escolher(item) {
      campo.value = item.caminho;
      fecharLista();
      conferir();
    }

    function marcar(indice) {
      const livres = itens.filter((i) => !i.travado);
      if (!livres.length) return;
      marcado = (indice + livres.length) % livres.length;
      lista.querySelectorAll('li').forEach((li) => li.setAttribute('aria-selected', String(li.id === livres[marcado].id)));
      campo.setAttribute('aria-activedescendant', livres[marcado].id);
      document.getElementById(livres[marcado].id)?.scrollIntoView({ block: 'nearest' });
    }

    async function sugerir() {
      espera = null;
      const vez = leitura;
      let resposta;
      try {
        resposta = await api.get(`/api/cadastro/pastas?maquina=${encodeURIComponent(m.id)}&q=${encodeURIComponent(campo.value.trim())}`);
      } catch {
        return fecharLista();
      }
      if (vez !== leitura || document.activeElement !== campo) return undefined;
      itens = resposta.sugestoes.map((s, i) => ({
        ...s, id: `${lista.id}-${i}`, travado: Boolean(s.projeto) && s.projeto.toLowerCase() !== String(contexto.dono).toLowerCase(),
      }));
      lista.replaceChildren(...itens.map((item) => {
        const li = el('li', 'projeto-sugestao');
        li.id = item.id;
        li.setAttribute('role', 'option');
        li.setAttribute('aria-selected', 'false');
        li.append(el('span', 'projeto-sugestao-caminho', item.caminho));
        if (item.travado) {
          li.setAttribute('aria-disabled', 'true');
          li.append(el('small', '', `já é de ${item.projeto}`));
        } else {
          // mousedown: o campo não perde o foco antes do clique.
          li.addEventListener('mousedown', (event) => { event.preventDefault(); escolher(item); });
        }
        return li;
      }));
      lista.hidden = !itens.length;
      campo.setAttribute('aria-expanded', String(!lista.hidden));
      marcado = -1;
      return undefined;
    }

    campo.addEventListener('input', () => {
      leitura += 1;
      clearTimeout(espera);
      espera = setTimeout(sugerir, ESPERA_SUGESTAO_MS);
    });
    campo.addEventListener('focus', () => { if (!campo.value.trim()) sugerir(); });
    campo.addEventListener('keydown', (event) => {
      // Enter na pasta nunca salva o formulário: escolhe a sugestão marcada ou só confere a pasta digitada.
      if (event.key === 'Enter') {
        event.preventDefault();
        if (!lista.hidden && marcado >= 0) escolher(itens.filter((i) => !i.travado)[marcado]);
        else { fecharLista(); conferir(); }
        return;
      }
      if (lista.hidden) return;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        // Sem nada marcado, a seta para cima vai à última (marcado -1 - 1 cairia na penúltima).
        marcar(event.key === 'ArrowDown' ? marcado + 1 : (marcado < 0 ? -1 : marcado - 1));
      } else if (event.key === 'Escape') {
        // Fecha só a lista: a janela fica.
        event.preventDefault();
        fecharLista();
      }
    });
    campo.addEventListener('blur', fecharLista);
    campo.addEventListener('change', conferir);
    conferir();
    return {
      cartao,
      maquina: m.id,
      valor: () => campo.value.trim(),
      lido: () => lidoComSucesso,
      caixas: () => marcas.map(({ nome, marca }) => ({ nome, marcada: marca.checked })),
    };
  }

  function campoDosApelidos(iniciais) {
    let apelidos = [...iniciais];
    const campo = el('div', 'launch-field');
    const rotulo = el('span', '', 'Apelidos ');
    rotulo.append(el('span', 'projeto-dica', '· outros nomes do projeto no log-job e nas pastas'));
    const caixa = el('div', 'projeto-tags');
    const input = el('input', 'projeto-tag-input projeto-mono');
    input.placeholder = '+ apelido';
    input.setAttribute('aria-label', 'Novo apelido');
    const pintar = () => caixa.replaceChildren(...apelidos.map((apelido) => {
      const tag = el('span', 'projeto-tag projeto-mono', apelido);
      const tirar = botao('×', '', () => { apelidos = apelidos.filter((a) => a !== apelido); pintar(); input.focus(); });
      tirar.setAttribute('aria-label', `Tirar ${apelido}`);
      tag.append(tirar);
      return tag;
    }), input);
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ',') return;
      event.preventDefault();
      apelidos = comApelido(apelidos, input.value);
      input.value = '';
      pintar();
      input.focus();
    });
    pintar();
    campo.append(rotulo, caixa);
    // O que ficou digitado sem Enter também entra.
    return { campo, valor: () => comApelido(apelidos, input.value) };
  }

  /**
   * Novo (projeto null; `inicial` pré-preenche, da gaveta) ou Editar (projeto: { nome, cliente, pastas, repositorios,
   * apelidos }). `demandas` é quantas o projeto tem (o texto do Apagar). Resolve com { projeto } (salvo), { apagado }
   * ou null.
   */
  function abrir({ projeto = null, inicial = null, demandas = null } = {}) {
    const base = projeto ?? { nome: '', cliente: null, pastas: {}, repositorios: [], apelidos: [], ...inicial };
    const contexto = { repositorios: new Set(base.repositorios), vistos: new Set(), novo: !projeto, dono: projeto?.nome ?? null };
    const forma = el('form', 'launch-form projeto-form');
    const nome = campoDeTexto('Nome', base.nome, { maximo: 200 });
    nome.input.required = true;
    const cliente = campoDoCliente(api, base.cliente);
    const maquinas = el('fieldset', 'projeto-maquinas');
    const legenda = el('legend', '', 'Pasta em cada máquina ');
    legenda.append(el('span', 'projeto-dica', '· ao menos uma'));
    maquinas.append(legenda, el('p', 'projeto-dica', 'lendo as máquinas…'));
    const apelidos = campoDosApelidos(base.apelidos);
    const alerta = el('p', 'projeto-form-alerta');
    alerta.setAttribute('role', 'alert');
    alerta.hidden = true;
    const salvar = el('button', 'launch-submit', 'Salvar');
    salvar.type = 'submit';
    const cancelar = botao('Cancelar', 'launch-cancelar', () => fechar(null));
    const botoes = el('div', 'launch-botoes');
    if (projeto) botoes.append(botao('Apagar projeto', 'projeto-apagar', () => pedirApagar(projeto, demandas)));
    botoes.append(cancelar, salvar);
    forma.append(nome.campo, cliente.campo, maquinas, apelidos.campo, alerta, botoes);
    let cartoes = [];

    (async () => {
      let lidas;
      try {
        lidas = (await api.get('/api/cadastro/maquinas')).maquinas;
      } catch (error) {
        maquinas.lastChild.textContent = `Não consegui ler as máquinas (${error.message}).`;
        return;
      }
      // A pasta gravada de uma máquina que saiu dos Ajustes aparece, só para ler: o servidor a mantém. No Novo (o servidor
      // recusa máquina de fora dos Ajustes) só ficam as máquinas da escolha.
      const fora = !projeto ? [] : Object.keys(base.pastas).filter((id) => !lidas.some((m) => m.id === id)).map((id) => ({ id, nome: id, fora: true }));
      cartoes = [...lidas, ...fora].map((m) => cartaoDaMaquina(m, base.pastas[m.id], contexto));
      maquinas.replaceChildren(legenda, ...cartoes.map((c) => c.cartao));
    })();

    // Só o que está marcado na tela; os gravados que a tela não mostra ficam se alguma máquina não foi lida (fora dos
    // Ajustes, sem resposta, ainda lendo, inválida). Ordem: os gravados primeiro, depois os novos.
    function repositoriosDaTela() {
      const caixas = cartoes.flatMap((c) => c.caixas());
      const mostrados = new Set(caixas.map((c) => c.nome));
      const marcados = new Set(caixas.filter((c) => c.marcada).map((c) => c.nome));
      const preservar = cartoes.some((c) => !c.lido());
      const gravados = new Set(base.repositorios);
      return [
        ...base.repositorios.filter((n) => marcados.has(n) || (preservar && !mostrados.has(n))),
        ...[...marcados].filter((n) => !gravados.has(n)),
      ];
    }

    const sync = () => {
      salvar.disabled = ocupado;
      cancelar.disabled = ocupado;
      forma.inert = ocupado;
    };
    forma.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (ocupado) return;
      ocupado = true;
      alerta.hidden = true;
      sync();
      const corpo = {
        nome: nome.input.value,
        cliente: cliente.valor(),
        apelidos: apelidos.valor(),
      };
      // Sem os cartões (máquinas ainda não lidas, ou a leitura falhou) o Editar não manda pastas nem repositórios: o
      // servidor mantém o que está gravado.
      if (cartoes.length || !projeto) {
        corpo.pastas = Object.fromEntries(cartoes.map((c) => [c.maquina, c.valor()]));
        corpo.repositorios = repositoriosDaTela();
      }
      try {
        const salvo = await api.post(projeto ? rotaNaApi(projeto.nome) : '/api/projetos', corpo);
        ocupado = false;
        fechar({ projeto: salvo.projeto });
      } catch (error) {
        ocupado = false;
        alerta.textContent = `Não salvou: ${error.message}.`;
        alerta.hidden = false;
      }
      sync();
    });

    const card = el('div', 'picker-card');
    card.append(cabeca(projeto ? 'Editar projeto' : 'Novo projeto', projeto
      ? 'Mudar o nome leva junto as pastas e as demandas do projeto.'
      : 'Diga onde o projeto mora em cada máquina. A Nova demanda abre só nas pastas cadastradas aqui.'), forma);
    sync();
    return mostrar(card, nome.input);
  }

  function pedirApagar(projeto, demandas) {
    const quantas = demandas ? `As ${demandas} demandas guardam o nome` : 'As demandas guardam o nome';
    confirmar(confirmacao, {
      titulo: `Apagar ${projeto.nome}?`,
      texto: `O projeto sai do painel e os nomes dele voltam para a gaveta Sem projeto. ${quantas}: cadastrando de novo como ${projeto.nome}, elas voltam. Nada muda nas pastas das máquinas.`,
      manter: 'Manter o projeto',
      botao: 'Apagar projeto',
      agir: async () => {
        await api.post(rotaNaApi(projeto.nome, '/apagar'));
        fechar({ apagado: projeto.nome });
      },
    });
  }

  /**
   * Novo cliente (cliente null; `nome` pré-preenche, da gaveta) ou Editar cliente (cliente: { nome }, com o Apagar).
   * `projetos` é quantos o Cliente tem: com algum, o Apagar diz por que não dá. `erro`: por que a gaveta não criou o
   * Cliente, mostrado ao abrir. Resolve com { cliente } (salvo), { apagado } ou null.
   */
  function abrirCliente({ cliente = null, nome: inicial = '', projetos = 0, erro = '' } = {}) {
    const forma = el('form', 'launch-form projeto-form');
    const nome = campoDeTexto('Nome', cliente?.nome ?? inicial, { maximo: 60 });
    nome.input.required = true;
    const alerta = el('p', 'projeto-form-alerta');
    alerta.setAttribute('role', 'alert');
    alerta.hidden = true;
    const avisar = (texto) => { alerta.textContent = texto; alerta.hidden = false; };
    if (erro) avisar(`Não criei o Cliente: ${erro}. Corrija o nome e crie de novo.`);
    const salvar = el('button', 'launch-submit', cliente ? 'Salvar' : 'Criar cliente');
    salvar.type = 'submit';
    const botoes = el('div', 'launch-botoes');
    if (cliente) {
      botoes.append(botao('Apagar cliente', 'projeto-apagar', () => {
        const recusa = recusaDoApagarCliente(cliente.nome, projetos);
        if (recusa) return avisar(recusa);
        return confirmar(confirmacao, {
          titulo: `Apagar o Cliente ${cliente.nome}?`,
          texto: 'O Cliente sai do painel, com a Ficha dele, e o painel não a traz de volta. Nenhum projeto muda: ele não tem nenhum.',
          manter: 'Manter o Cliente',
          botao: 'Apagar o Cliente',
          agir: async () => {
            await api.post(rotaDoClienteNaApi(cliente.nome, '/apagar'));
            fechar({ apagado: cliente.nome });
          },
        });
      }));
    }
    botoes.append(botao('Cancelar', 'launch-cancelar', () => fechar(null)), salvar);
    forma.append(nome.campo, alerta, botoes);
    forma.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (ocupado) return;
      ocupado = true;
      salvar.disabled = true;
      alerta.hidden = true;
      try {
        const salvo = await api.post(cliente ? rotaDoClienteNaApi(cliente.nome) : '/api/clientes', { nome: nome.input.value });
        ocupado = false;
        fechar({ cliente: salvo.cliente });
      } catch (error) {
        ocupado = false;
        salvar.disabled = false;
        avisar(`Não salvou: ${error.message}.`);
      }
    });
    const card = el('div', 'picker-card');
    card.append(cabeca(cliente ? 'Editar cliente' : 'Novo cliente', cliente
      ? 'Mudar o nome leva junto os projetos do Cliente.'
      : 'O Cliente junta os projetos de quem paga pelo trabalho e tem a Ficha que vale para todos eles.'), forma);
    return mostrar(card, nome.input);
  }

  /**
   * "Ligar a…" da gaveta: o nome vira apelido do projeto escolhido. projetos: [{ nome, cliente }]. Resolve com
   * { projeto } (salvo) ou null.
   */
  function ligar({ nome, projetos }) {
    const forma = el('form', 'launch-form projeto-form');
    const sub = el('p', 'picker-sub');
    sub.append(el('code', '', nome), ' vira apelido do projeto escolhido. Os registros do log-job com esse nome passam a aparecer na página dele.');
    const opcoes = el('fieldset', 'ligar-opcoes');
    opcoes.append(el('legend', 'projeto-rotulo', 'Projeto'), ...projetos.map((p, i) => {
      const opcao = el('label', 'ligar-opcao projeto-ligar-opcao');
      const radio = el('input');
      radio.type = 'radio';
      radio.name = 'projeto-ligar';
      radio.value = p.nome;
      radio.checked = i === 0;
      opcao.append(radio, el('span', 'ligar-opcao-titulo', p.nome), el('small', 'projeto-dica', p.cliente ?? 'sem cliente'));
      return opcao;
    }));
    if (!projetos.length) opcoes.append(el('p', 'projeto-dica', 'Nenhum projeto cadastrado ainda.'));
    const alerta = el('p', 'projeto-form-alerta');
    alerta.setAttribute('role', 'alert');
    alerta.hidden = true;
    const ok = el('button', 'launch-submit', 'Ligar');
    ok.type = 'submit';
    ok.disabled = !projetos.length;
    const botoes = el('div', 'launch-botoes');
    botoes.append(botao('Cancelar', 'launch-cancelar', () => fechar(null)), ok);
    forma.append(opcoes, alerta, botoes);
    forma.addEventListener('submit', async (event) => {
      event.preventDefault();
      const escolhido = forma.querySelector('input[name="projeto-ligar"]:checked')?.value;
      if (!escolhido || ocupado) return;
      ocupado = true;
      ok.disabled = true;
      try {
        const { projeto } = await api.get(rotaNaApi(escolhido));
        const salvo = await api.post(rotaNaApi(escolhido), { apelidos: comApelido(projeto.apelidos, nome) });
        ocupado = false;
        fechar({ projeto: salvo.projeto });
      } catch (error) {
        ocupado = false;
        ok.disabled = false;
        alerta.textContent = `Não ligou: ${error.message}.`;
        alerta.hidden = false;
      }
    });
    const card = el('div', 'picker-card');
    card.append(cabeca('Ligar a um projeto', sub), forma);
    return mostrar(card, forma.querySelector('input[type="radio"]'));
  }

  return { abrir, abrirCliente, ligar };
}
