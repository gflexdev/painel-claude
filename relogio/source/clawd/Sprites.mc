import Toybox.Graphics;
import Toybox.Lang;
import Toybox.WatchUi;

// O Clawd de estrelas grande (Visão geral e detalhe): um sprite de 96 x 72 px por Situação, com quatro quadros
// na pose da web (public/clawd-estrelas.css). Os PNG saem de relogio/tools/gerar-sprites.py, com paleta de 4 cores
// e o brilho assado sobre o preto. Os 24 são carregados uma vez, na abertura (issue #64: ~86 KB no pool gráfico e
// ~9 KB de heap), e ficam. Os Clawds pequenos (órbita, lista) são desenhados em código (Clawd.mc).
module Sprites {

    const QUADROS = 4;
    const LARGURA = 96;
    const ALTURA = 72;
    const U = 4;            // px por célula do Clawd
    const MEIO_X = 48;      // meio do corpo, em px do sprite
    const METADE_DO_CORPO = 30;  // do meio do corpo aos pés (15 células de 4 px / 2)
    const PULO_MS = 620;    // pulo com coração do toque
    const CORACAO = 0xFF8A96;
    // EFEITOS.coracao de clawd-estrelas.js: em (9, -5) do Clawd, em pares x, y.
    const FORMA_CORACAO = [0, 0, 1, 0, 3, 0, 4, 0, 0, 1, 1, 1, 2, 1, 3, 1, 4, 1, 1, 2, 2, 2, 3, 2, 2, 3] as Array<Number>;

    var _bitmaps as Array<WatchUi.BitmapResource> or Null = null;

    // O recurso do quadro `q` da Situação (a ordem de Situacao.mc, a mesma de gerar-sprites.py).
    function recurso(situacao as Number, q as Number) as ResourceId {
        return ([
            Rez.Drawables.EsperandoQ0, Rez.Drawables.EsperandoQ1, Rez.Drawables.EsperandoQ2, Rez.Drawables.EsperandoQ3,
            Rez.Drawables.ErroQ0, Rez.Drawables.ErroQ1, Rez.Drawables.ErroQ2, Rez.Drawables.ErroQ3,
            Rez.Drawables.TerminouQ0, Rez.Drawables.TerminouQ1, Rez.Drawables.TerminouQ2, Rez.Drawables.TerminouQ3,
            Rez.Drawables.RodandoQ0, Rez.Drawables.RodandoQ1, Rez.Drawables.RodandoQ2, Rez.Drawables.RodandoQ3,
            Rez.Drawables.ParadaQ0, Rez.Drawables.ParadaQ1, Rez.Drawables.ParadaQ2, Rez.Drawables.ParadaQ3,
            Rez.Drawables.EncerradaQ0, Rez.Drawables.EncerradaQ1, Rez.Drawables.EncerradaQ2, Rez.Drawables.EncerradaQ3
        ] as Array<ResourceId>)[situacao * QUADROS + q];
    }

    // Qual dos quatro quadros mostrar em `ms` (os tempos das animações da web; os quadros em gerar-sprites.py).
    function quadro(situacao as Number, ms as Number) as Number {
        if (situacao == Situacao.ESPERANDO) {
            // Pulinho de 1,5 s (-2, -3, -2) e, no chão, o braço acenando a cada 0,36 s.
            var f = Clawd.fase(ms, 1500, 0);
            if (f >= 680 && f < 760) {
                return 3;
            }
            if (f >= 620 && f < 820) {
                return 2;
            }
            return Clawd.fase(ms, 360, 0) >= 500 ? 1 : 0;
        }
        if (situacao == Situacao.RODANDO) {
            // Passo de 0,44 s (pernas de fora, depois as de dentro) x bracinhos de 0,26 s.
            var pernas = Clawd.fase(ms, 440, 0) >= 500 ? 2 : 0;
            return pernas + (Clawd.fase(ms, 260, 0) >= 500 ? 1 : 0);
        }
        if (situacao == Situacao.TERMINOU) {
            // Pulinho duplo de 2,4 s e os brilhos piscando um de cada vez a cada 1,2 s.
            var f = Clawd.fase(ms, 2400, 0);
            var noAr = (f >= 640 && f < 700) || (f >= 740 && f < 800);
            return (noAr ? 2 : 0) + (Clawd.fase(ms, 1200, 0) >= 500 ? 1 : 0);
        }
        if (situacao == Situacao.ERRO) {
            // Glitch no fim do ciclo de 2,4 s, cada passo com pelo menos um quadro de 8 por segundo.
            return Clawd.degrau(Clawd.fase(ms, 2400, 0), [0, 0, 800, 1, 860, 2, 920, 3, 960, 0] as Array<Number>);
        }
        // Dorme (respira e solta zzz) e encerrada (pontos se soltando): quatro tempos de 0,8 s.
        return Clawd.fase(ms, 3200, 0) / 250;
    }

    // Quanto o Clawd sobe (células) `pulo` ms depois do toque; -1 = sem toque.
    function puloY(pulo as Number) as Number {
        if (pulo < 0 || pulo >= PULO_MS) {
            return 0;
        }
        return Clawd.degrau(pulo * 1000 / PULO_MS, [0, 1, 150, -3, 400, -4, 650, -2, 850, 0] as Array<Number>);
    }

    // Uma vez, na abertura: os 24 ficam na memória enquanto o app está aberto.
    function carregar() as Void {
        if (_bitmaps != null) {
            return;
        }
        var bitmaps = [] as Array<WatchUi.BitmapResource>;
        for (var s = 0; s < Situacao.QUANTAS; s++) {
            for (var q = 0; q < QUADROS; q++) {
                bitmaps.add(WatchUi.loadResource(recurso(s, q)) as WatchUi.BitmapResource);
            }
        }
        _bitmaps = bitmaps;
    }

    // O Clawd da Situação com o meio do corpo em `cx` e os pés em `base`; `pulo` = há quanto tempo foi o toque.
    function desenhar(dc as Graphics.Dc, situacao as Number, cx as Number, base as Number, ms as Number,
            pulo as Number) as Void {
        var bitmaps = _bitmaps;
        if (bitmaps == null) {
            return;
        }
        var x = cx - MEIO_X;
        var y = base - ALTURA + puloY(pulo) * U;
        dc.drawBitmap(x, y, bitmaps[situacao * QUADROS + quadro(situacao, ms)]);
        if (pulo >= 0 && pulo < PULO_MS) {
            desenharCoracao(dc, x, y, pulo);
        }
    }

    // O coração do toque sobe e esmaece sobre a cabeça (ce-coracao).
    function desenharCoracao(dc as Graphics.Dc, x as Number, y as Number, pulo as Number) as Void {
        var f = pulo * 1000 / PULO_MS;
        var sobe = Clawd.degrau(f, [0, 1, 350, -1, 700, -2] as Array<Number>);
        dc.setColor(Cores.misturar(CORACAO, Cores.PRETO, f < 700 ? 255 : 150), Graphics.COLOR_TRANSPARENT);
        // A célula (0, 0) do Clawd fica em (4, 12) do sprite (1 de folga do lado, 3 em cima).
        var x0 = x + U + 9 * U;
        var y0 = y + 3 * U + (-5 + sobe) * U;
        for (var i = 0; i < FORMA_CORACAO.size(); i += 2) {
            dc.fillRectangle(x0 + FORMA_CORACAO[i] * U, y0 + FORMA_CORACAO[i + 1] * U, U, U);
        }
    }
}
