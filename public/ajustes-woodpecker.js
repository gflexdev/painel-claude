// public/ajustes-woodpecker.js
// Bloco "Woodpecker" dos Ajustes (spec da Mesa com Ações, 3.7): o endereço e o token que deixam a Mesa ler os passos
// e o log do Pipeline. O token só vai: o servidor nunca o devolve (GET /api/ajustes/woodpecker dá { host, configurado }),
// e o campo é de senha e volta vazio. Só muda no painel aberto no Mac; fora dele, o bloco só diz o estado.
import { el } from './format.js';
import { confirmar } from './confirmacao.js';

/** O que o bloco diz do estado guardado. */
export function textoDoWoodpecker({ host, configurado }) {
  return configurado ? `Token guardado para ${host}.` : 'Sem token: a Mesa mostra só o status e o link de cada Pipeline.';
}

/** O bloco dentro de #woodpecker-ajustes. carregar() a cada vez que a janela abre. */
export function createAjustesWoodpecker({ api }) {
  const raiz = document.getElementById('woodpecker-ajustes');
  const feedback = el('p', 'act-note');
  feedback.setAttribute('role', 'status');
  // Fora das partes que pintar() troca: o anúncio do "Salvo." não se perde no redesenho.
  raiz.after(feedback);
  let confirmaNo = null;
  let dados = null;
  /** Com token guardado, o formulário só aparece no "Trocar". */
  let trocando = false;
  let seq = 0;

  const botao = (texto, classe, agir) => {
    const b = el('button', classe, texto);
    b.type = 'button';
    b.addEventListener('click', () => agir(b));
    return b;
  };

  function formulario() {
    const form = el('form', 'escolha-grade woodpecker-form');
    const rotulo = (texto, campo) => {
      const label = el('label', 'escolha-rotulo', texto);
      label.append(campo);
      return label;
    };
    const host = el('input', 'escolha-campo escolha-codigo');
    Object.assign(host, { type: 'url', name: 'host', value: dados.host ?? '', placeholder: 'https://', required: true, autocomplete: 'off' });
    host.spellcheck = false;
    const token = el('input', 'escolha-campo escolha-codigo');
    // O token nunca volta do servidor: o campo começa vazio e não é guardado pelo navegador.
    Object.assign(token, { type: 'password', name: 'token', value: '', required: true, autocomplete: 'new-password' });
    const salvar = el('button', 'escolha-salvar', 'Salvar');
    salvar.type = 'submit';
    const rodape = el('div', 'escolha-rodape');
    rodape.append(el('span', 'escolha-texto', 'Gerado no Woodpecker, em "Conta" e "Token pessoal".'), salvar);
    if (dados.configurado) rodape.prepend(botao('Manter o atual', 'escolha-mais', () => { trocando = false; pintar(); raiz.querySelector('.escolha-mais')?.focus(); }));
    form.append(rotulo('Endereço', host), rotulo('Token', token), rodape);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      gravar({ host: host.value.trim(), token: token.value.trim() }, salvar);
    });
    return form;
  }

  function pintar() {
    const estado = el('p', 'escolha-texto', textoDoWoodpecker(dados));
    const partes = [estado];
    if (dados.canChange && (!dados.configurado || trocando)) partes.push(formulario());
    else if (dados.canChange) {
      const acoes = el('div', 'escolha-rodape');
      // O token não volta: tirar passa pela confirmação da casa, que diz isso.
      acoes.append(botao('Tirar o token', 'escolha-mais', confirmarTirar), botao('Trocar', 'escolha-salvar', () => { trocando = true; pintar(); raiz.querySelector('input')?.focus(); }));
      partes.push(acoes);
    } else partes.push(el('span', 'escolha-texto', 'Só muda no painel aberto no Mac.'));
    raiz.replaceChildren(...partes);
  }

  /** Depois de salvar ou tirar, o botão focado sumiu no redesenho: o foco vai ao primeiro do bloco. */
  function aplicar(lidos, aviso) {
    dados = lidos;
    trocando = false;
    pintar();
    feedback.textContent = aviso;
    raiz.querySelector('button')?.focus();
  }

  function confirmarTirar() {
    if (!confirmaNo) {
      confirmaNo = el('dialog', 'carga-confirm');
      confirmaNo.id = 'woodpecker-confirm';
      document.body.append(confirmaNo);
      // Tirado, o botão que abriu sumiu: ao fechar, o foco volta ao bloco.
      confirmaNo.addEventListener('close', () => { if (!raiz.contains(document.activeElement)) raiz.querySelector('button')?.focus(); });
    }
    confirmar(confirmaNo, {
      titulo: 'Tirar o token do Woodpecker?',
      texto: 'A Mesa volta a mostrar só o status e o link de cada Pipeline. O token não volta: para pôr de novo, gere outro no Woodpecker.',
      manter: 'Manter', botao: 'Tirar o token',
      agir: async () => {
        const minha = ++seq;
        const lidos = await api.post('/api/ajustes/woodpecker', { tirar: true });
        if (minha === seq) aplicar(lidos, 'Token tirado.');
      },
    });
  }

  async function gravar(corpo, b) {
    const minha = ++seq;
    b.disabled = true;
    feedback.textContent = 'salvando…';
    try {
      const lidos = await api.post('/api/ajustes/woodpecker', corpo);
      if (minha !== seq) return;
      aplicar(lidos, 'Salvo.');
    } catch (error) {
      if (minha !== seq) return;
      b.disabled = false;
      feedback.textContent = `Não salvou: ${error.message}. Confira o endereço e o token e salve de novo.`;
    }
  }

  return {
    async carregar() {
      const minha = ++seq;
      trocando = false;
      feedback.textContent = '';
      try {
        const lidos = await api.get('/api/ajustes/woodpecker');
        if (minha !== seq) return;
        dados = lidos;
        pintar();
      } catch (error) {
        if (minha !== seq) return;
        raiz.replaceChildren();
        feedback.textContent = `Não deu para ler o Woodpecker: ${error.message}. Feche e abra os Ajustes para tentar de novo.`;
      }
    },
  };
}
