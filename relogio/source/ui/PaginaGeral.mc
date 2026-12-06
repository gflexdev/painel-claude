import Toybox.Graphics;
import Toybox.Lang;
import Toybox.Math;
import Toybox.System;

// Visão geral (Relogio.dc.html, a primeira figura): o Mapa em órbita, com um astro por Sessão em movimento (até 8)
// numa órbita tracejada, e o Clawd grande no meio, na Situação da mais urgente (o sprite de Sprites.mc). Em cima, a
// hora; embaixo, quantas esperam, rodam, terminaram e deram erro. A Sessão vigiada leva o ◉ embaixo, à direita do
// astro. Tocar num astro abre a sessão; tocar no Clawd do meio faz ele pular com um coração.
module PaginaGeral {

    // Medidas do canvas (390 px).
    const ORBITA_RX = 120;
    const ORBITA_RY = 100;
    const PONTOS_ORBITA = 56;
    const ASTRO = 17;          // raio do astro de 34 px
    const MEIO_Y = 189;        // meio do corpo do Clawd grande
    const MEIO_RAIO = 52;      // onde o toque conta como no Clawd do meio
    const HORA_Y = 46;
    const CONTADORES_Y = 338;
    const CONTADORES_MAX = 250;
    const MAX_ORBES = 8;

    // Onde ficou cada astro da órbita no último desenho: [x, y, raio, índice da sessão].
    var _alvos as Array<Array<Number>> = [] as Array<Array<Number>>;
    var _nucleo as Array<Number> = [0, 0, 0] as Array<Number>;

    // A Situação do Clawd do meio: a da Sessão mais urgente; sem nenhuma em movimento, tudo parado.
    function situacaoDoMeio(painel as Painel) as Number {
        var urgente = painel.maisUrgente();
        return urgente == null ? Situacao.PARADA : Situacao.de(urgente.status);
    }

    function desenhar(dc as Graphics.Dc, painel as Painel, ms as Number, pulo as Number) as Void {
        var cx = dc.getWidth() / 2;
        var cy = dc.getHeight() / 2;
        var rx = Tela.d(dc, ORBITA_RX);
        var ry = Tela.d(dc, ORBITA_RY);

        // A órbita tracejada.
        dc.setColor(Cores.ORBITA, Graphics.COLOR_TRANSPARENT);
        for (var i = 0; i < PONTOS_ORBITA; i++) {
            var a = 360.0 * i / PONTOS_ORBITA;
            dc.fillRectangle(Tela.px(cx, rx, a), Tela.py(cy, ry, a), 2, 2);
        }

        var meio = Tela.d(dc, MEIO_Y);
        Sprites.desenhar(dc, situacaoDoMeio(painel), cx, meio + Sprites.METADE_DO_CORPO, ms, pulo);
        _nucleo = [cx, meio, Tela.d(dc, MEIO_RAIO)] as Array<Number>;

        var sessoes = painel.sessoes;
        var n = sessoes.size() < MAX_ORBES ? sessoes.size() : MAX_ORBES;
        _alvos = [] as Array<Array<Number>>;
        for (var i = 0; i < n; i++) {
            var a = -90.0 + 360.0 * i / n;
            var x = Tela.px(cx, rx, a);
            var y = Tela.py(cy, ry, a);
            desenharAstro(dc, sessoes[i], x, y, ms);
            _alvos.add([x, y, Tela.d(dc, ASTRO) + 8, i]);
        }

        desenharRelogio(dc, cx);
        desenharContadores(dc, painel, cx);
    }

    // O astro de uma Sessão: a bolha escura, o anel da Situação e o Clawd pequeno.
    function desenharAstro(dc as Graphics.Dc, sessao as Sessao, x as Number, y as Number, ms as Number) as Void {
        var situacao = Situacao.de(sessao.status);
        var r = Tela.d(dc, ASTRO);
        Tela.anel(dc, x, y, r, situacao, ms);
        dc.setColor(Cores.CAIXA, Graphics.COLOR_TRANSPARENT);
        dc.fillCircle(x, y, r);
        // Clawd de 1 px por célula (22 x 15): o meio do corpo no meio do astro.
        Clawd.desenhar(dc, x, y + 8, 1, situacao, Cores.CAIXA);
        if (situacao == Situacao.ESPERANDO) {
            var selo = Tela.d(dc, 7);
            var sx = x + r - 2;
            var sy = y - r + 2;
            dc.setColor(Cores.ESPERANDO, Graphics.COLOR_TRANSPARENT);
            dc.fillCircle(sx, sy, selo);
            Tela.texto(dc, sx, sy, Tela.MONO_PEQ, Cores.SELO_TINTA, "!", Tela.JUSTO_CENTRO);
        }
        if (sessao.watched) {
            // Embaixo, à direita (o "!" de quem espera fica em cima), com uma borda preta para soltar do astro.
            var marca = Tela.d(dc, 6);
            var mx = x + r - 2;
            var my = y + r - 2;
            dc.setColor(Cores.PRETO, Graphics.COLOR_TRANSPARENT);
            dc.fillCircle(mx, my, marca + 2);
            Tela.marcaVigia(dc, mx, my, marca, Cores.PRETO);
        }
    }

    // Hora do relógio no topo (o mostrador mostra a hora do Mac; aqui é a mesma).
    function desenharRelogio(dc as Graphics.Dc, cx as Number) as Void {
        var agora = System.getClockTime();
        Tela.texto(dc, cx, Tela.d(dc, HORA_Y), Tela.MONO_FORTE, Cores.TINTA, Palavras.hora(agora.hour, agora.min),
            Tela.JUSTO_CENTRO);
    }

    // "1 espera  4 rodam  1 ver": só as que têm alguém, cada uma na cor da Situação. Sem nenhuma, "tudo parado".
    function desenharContadores(dc as Graphics.Dc, painel as Painel, cx as Number) as Void {
        var numeros = [painel.esperando, painel.rodando, painel.ver, painel.erros] as Array<Number>;
        var situacoes = [Situacao.ESPERANDO, Situacao.RODANDO, Situacao.TERMINOU, Situacao.ERRO] as Array<Number>;
        var y = Tela.d(dc, CONTADORES_Y);
        var textos = [] as Array<String>;
        var cores = [] as Array<Number>;
        for (var i = 0; i < numeros.size(); i++) {
            if (numeros[i] > 0) {
                textos.add(numeros[i].toString() + " " + Palavras.contador(numeros[i], situacoes[i]));
                cores.add(Situacao.corTexto(situacoes[i]));
            }
        }
        if (textos.size() == 0) {
            Tela.centro(dc, y, Tela.MONO_PEQ, Situacao.corTexto(Situacao.PARADA), "tudo parado", Tela.d(dc, 240));
            return;
        }
        // Sem caber com as palavras (a tela é redonda e estreita embaixo), ficam só os números, nas cores.
        var vao = Tela.d(dc, 12);
        if (larguraDe(dc, textos, vao) > Tela.d(dc, CONTADORES_MAX)) {
            for (var i = 0; i < textos.size(); i++) {
                var espaco = textos[i].find(" ");
                textos[i] = espaco == null ? textos[i] : textos[i].substring(0, espaco) as String;
            }
            vao = Tela.d(dc, 18);
        }
        var x = cx - larguraDe(dc, textos, vao) / 2;
        var esquerda = Graphics.TEXT_JUSTIFY_LEFT | Graphics.TEXT_JUSTIFY_VCENTER;
        for (var i = 0; i < textos.size(); i++) {
            Tela.texto(dc, x, y, Tela.MONO_PEQ, cores[i], textos[i], esquerda);
            x += Tela.largura(dc, textos[i], Tela.MONO_PEQ) + vao;
        }
    }

    function larguraDe(dc as Graphics.Dc, textos as Array<String>, vao as Number) as Number {
        var total = -vao;
        for (var i = 0; i < textos.size(); i++) {
            total += Tela.largura(dc, textos[i], Tela.MONO_PEQ) + vao;
        }
        return total;
    }

    // Índice da sessão tocada, -2 se foi no Clawd do meio, -1 se em nada.
    function tocado(x as Number, y as Number) as Number {
        for (var i = 0; i < _alvos.size(); i++) {
            var alvo = _alvos[i];
            if (perto(x, y, alvo[0], alvo[1], alvo[2])) {
                return alvo[3];
            }
        }
        return perto(x, y, _nucleo[0], _nucleo[1], _nucleo[2]) ? -2 : -1;
    }

    function perto(x as Number, y as Number, ax as Number, ay as Number, r as Number) as Boolean {
        var dx = x - ax;
        var dy = y - ay;
        return dx * dx + dy * dy <= r * r;
    }
}
