import Toybox.Graphics;
import Toybox.Lang;

// O Clawd de estrelas pequeno (órbita da Visão geral, lista), desenhado em código: a silhueta de
// public/clawd-estrelas.js (grade 22 x 15) com o corpo em 50% da cor da Situação, uns pontos de poeira, o brilho
// em volta e a cara da pose. Parado: quem anda é o Clawd grande (Sprites.mc) e o anel em volta do pequeno.
module Clawd {

    const COLUNAS = 22;
    const LINHAS = 15;
    const MEIO_X = 11;

    // Caras (OLHOS de clawd-estrelas.js).
    enum {
        ABERTOS,
        FELIZES,
        X,
        FECHADOS
    }

    // PECAS de clawd-estrelas.js, em quádruplas x, y, largura, altura.
    const PECAS = [3, 2, 16, 9, 0, 5, 3, 3, 19, 5, 3, 3, 4, 11, 2, 4, 16, 11, 2, 4, 7, 11, 2, 4, 13, 11, 2, 4]
        as Array<Number>;
    const OLHOS_ABERTOS = [6, 4, 2, 2, 14, 4, 2, 2] as Array<Number>;
    const OLHOS_FECHADOS = [6, 5, 2, 1, 14, 5, 2, 1] as Array<Number>;
    const OLHOS_FELIZES = [5, 5, 1, 1, 6, 4, 2, 1, 8, 5, 1, 1, 13, 5, 1, 1, 14, 4, 2, 1, 16, 5, 1, 1] as Array<Number>;
    const OLHOS_X = [5, 4, 1, 1, 7, 4, 1, 1, 6, 5, 1, 1, 5, 6, 1, 1, 7, 6, 1, 1, 14, 4, 1, 1, 16, 4, 1, 1, 15, 5, 1, 1,
        14, 6, 1, 1, 16, 6, 1, 1] as Array<Number>;
    // Onde cai a poeira (células do corpo), uma estrela a cada poucas, como o padrão de 2,2 da web.
    const POEIRA = [4, 3, 9, 2, 13, 3, 17, 2, 3, 6, 8, 7, 11, 5, 16, 8, 5, 9, 10, 9, 14, 6, 18, 10, 1, 6, 20, 5, 5, 13,
        16, 12] as Array<Number>;

    // A cara de cada Situação (caraDaPose de clawd-estrelas.js).
    function caraDe(situacao as Number) as Number {
        if (situacao == Situacao.TERMINOU) {
            return FELIZES;
        }
        if (situacao == Situacao.ERRO) {
            return X;
        }
        if (situacao == Situacao.PARADA || situacao == Situacao.ENCERRADA) {
            return FECHADOS;
        }
        return ABERTOS;
    }

    // Fase de 0 a 999 dentro de um período, com atraso (negativo = adiantado, como animation-delay).
    function fase(ms as Number, periodo as Number, atraso as Number) as Number {
        var t = (ms - atraso) % periodo;
        if (t < 0) {
            t += periodo;
        }
        return t * 1000 / periodo;
    }

    // Keyframes em degraus: pares (a partir de ‰, valor).
    function degrau(f as Number, chaves as Array<Number>) as Number {
        var valor = 0;
        for (var i = 0; i < chaves.size(); i += 2) {
            if (f >= chaves[i]) {
                valor = chaves[i + 1];
            }
        }
        return valor;
    }

    // O Clawd com o meio do corpo em `cx` e os pés em `base`, `u` px por célula, sobre `fundo`.
    function desenhar(dc as Graphics.Dc, cx as Number, base as Number, u as Number, situacao as Number,
            fundo as Number) as Void {
        desenharComCara(dc, cx, base, u, situacao, caraDe(situacao), fundo);
    }

    // Igual, com outra cara que a da Situação (o sem conexão: cinza com os olhos em X).
    function desenharComCara(dc as Graphics.Dc, cx as Number, base as Number, u as Number, situacao as Number,
            cara as Number, fundo as Number) as Void {
        var x = cx - MEIO_X * u;
        var y = base - LINHAS * u;
        var apagada = situacao == Situacao.ENCERRADA;
        var cor = Situacao.corCorpo(situacao);
        var corpo = Cores.misturar(cor, fundo, apagada ? 96 : 128);
        if (!apagada) {
            // O brilho em volta (o drop-shadow da web), meia célula para fora.
            var b = u > 1 ? u / 2 : 1;
            dc.setColor(Cores.misturar(cor, fundo, 70), Graphics.COLOR_TRANSPARENT);
            for (var i = 0; i < PECAS.size(); i += 4) {
                dc.fillRectangle(x + PECAS[i] * u - b, y + PECAS[i + 1] * u - b, PECAS[i + 2] * u + b * 2,
                    PECAS[i + 3] * u + b * 2);
            }
        }
        retangulos(dc, x, y, u, PECAS, corpo);
        if (u > 1) {
            var ponto = u / 2;
            dc.setColor(Cores.misturar(0xFFFFFF, corpo, apagada ? 110 : 220), Graphics.COLOR_TRANSPARENT);
            for (var i = 0; i < POEIRA.size(); i += 2) {
                dc.fillRectangle(x + POEIRA[i] * u + ponto / 2, y + POEIRA[i + 1] * u + ponto / 2, ponto, ponto);
            }
        }
        // Os olhos são furos: mostram o fundo.
        retangulos(dc, x, y, u, olhos(cara), fundo);
    }

    function olhos(cara as Number) as Array<Number> {
        if (cara == FELIZES) {
            return OLHOS_FELIZES;
        }
        if (cara == X) {
            return OLHOS_X;
        }
        return cara == FECHADOS ? OLHOS_FECHADOS : OLHOS_ABERTOS;
    }

    function retangulos(dc as Graphics.Dc, x as Number, y as Number, u as Number, r as Array<Number>,
            cor as Number) as Void {
        dc.setColor(cor, Graphics.COLOR_TRANSPARENT);
        for (var i = 0; i < r.size(); i += 4) {
            dc.fillRectangle(x + r[i] * u, y + r[i + 1] * u, r[i + 2] * u, r[i + 3] * u);
        }
    }

    // Ícone 4×4 da atividade (firmware/src/app/bot.cpp), em pares x, y.
    function pontosDoAcessorio(nome as String) as Array<Number> {
        if (nome.equals("read")) { return [0, 0, 1, 0, 2, 0, 0, 1, 2, 1, 0, 2, 1, 2, 2, 2, 3, 3] as Array<Number>; }
        if (nome.equals("write")) { return [3, 0, 2, 1, 1, 2, 0, 3] as Array<Number>; }
        if (nome.equals("bash")) { return [0, 0, 1, 1, 0, 2, 2, 3, 3, 3] as Array<Number>; }
        if (nome.equals("web")) { return [1, 0, 2, 0, 0, 1, 1, 1, 2, 1, 3, 1, 0, 2, 1, 2, 2, 2, 3, 2, 1, 3, 2, 3] as Array<Number>; }
        if (nome.equals("delegate")) { return [1, 0, 2, 0, 0, 1, 1, 1, 2, 1, 3, 1, 1, 2, 2, 2, 0, 3, 3, 3] as Array<Number>; }
        if (nome.equals("plan")) { return [0, 0, 2, 0, 3, 0, 0, 2, 2, 2, 3, 2] as Array<Number>; }
        if (nome.equals("ask")) { return [1, 0, 2, 0, 3, 1, 2, 2, 2, 3] as Array<Number>; }
        if (nome.equals("mcp")) { return [0, 0, 3, 0, 0, 1, 1, 1, 2, 1, 3, 1, 1, 2, 2, 2, 1, 3] as Array<Number>; }
        if (nome.equals("think")) { return [0, 2, 2, 2] as Array<Number>; }
        if (nome.equals("compact")) { return [0, 0, 3, 0, 1, 1, 2, 1, 1, 2, 2, 2, 0, 3, 3, 3] as Array<Number>; }
        if (nome.equals("done")) { return [0, 0, 1, 0, 0, 1, 1, 1, 2, 1, 0, 2, 0, 3] as Array<Number>; }
        return [] as Array<Number>;
    }

    // O ícone da atividade com o canto de cima em (x, y), `u` px por ponto.
    function desenharAcessorio(dc as Graphics.Dc, x as Number, y as Number, u as Number, nome as String,
            cor as Number) as Void {
        var pontos = pontosDoAcessorio(nome);
        dc.setColor(cor, Graphics.COLOR_TRANSPARENT);
        for (var i = 0; i < pontos.size(); i += 2) {
            dc.fillRectangle(x + pontos[i] * u, y + pontos[i + 1] * u, u, u);
        }
    }
}
