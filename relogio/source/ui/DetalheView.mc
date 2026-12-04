import Toybox.Graphics;
import Toybox.Lang;
import Toybox.WatchUi;

// Detalhe de uma sessão (Relogio.dc.html, a última figura): o Clawd dela no astro, com o contexto no anel em volta,
// o nome, a Situação e os números. Quem espera você ganha a borda vermelha pulsando e o cartão do pedido, sem
// botões: o relógio não aprova nada.
// START liga ou desliga a vigia (a linha de baixo diz como está); UP/DOWN passa para a sessão vizinha; BACK (ou
// deslizar para baixo) volta.
class DetalheView extends WatchUi.View {

    // Medidas do canvas (390 px).
    const ASTRO_Y = 104;
    const ASTRO_RAIO = 48;

    private var _controle as Controle;

    function initialize(controle as Controle) {
        View.initialize();
        _controle = controle;
    }

    function onUpdate(dc as Graphics.Dc) as Void {
        dc.setColor(Cores.PRETO, Cores.PRETO);
        dc.clear();
        var s = _controle.sessaoEmDetalhe();
        if (s == null) {
            Tela.centro(dc, dc.getHeight() / 2, Tela.DISP_PEQ, Cores.TINTA_APAGADA, "a sessão saiu da lista", Tela.s(dc, 320));
            return;
        }
        var ms = _controle.agora();
        var cx = dc.getWidth() / 2;
        var cy = dc.getHeight() / 2;
        var situacao = Situacao.de(s.status);
        var cor = Situacao.cor(situacao);
        var esperando = situacao == Situacao.ESPERANDO;
        var pct = Palavras.contextoPct(s.context);

        if (esperando) {
            // Borda vermelha que pulsa em volta da tela.
            Tela.arco(dc, cx, cy, dc.getWidth(), Tela.s(dc, 7), 0, 360,
                Cores.misturar(Cores.ESPERANDO, Cores.PRETO, Tela.pulso(ms, 120)), false);
        }
        Tela.setaVoltar(dc, Cores.TINTA_APAGADA);

        // O astro: a bolha, o contexto no anel e o Clawd de 2 px por célula (48 x 35 no canvas). Em código: o
        // sprite de paleta não pode ser reduzido (drawBitmap2 com escala só aceita cor nativa).
        var ay = Tela.d(dc, ASTRO_Y);
        var r = Tela.d(dc, ASTRO_RAIO);
        var diametro = (r + Tela.d(dc, 9)) * 2;
        Tela.arco(dc, cx, ay, diametro, 3, 0, 360, Cores.TRILHA, false);
        Tela.arco(dc, cx, ay, diametro, 3, -90, -90 + pct * 3.6, cor, true);
        dc.setColor(Cores.CAIXA, Graphics.COLOR_TRANSPARENT);
        dc.fillCircle(cx, ay, r);
        Clawd.desenhar(dc, cx, ay + 15, 2, situacao, Cores.CAIXA);

        var nome = s.name.equals("") ? s.id.substring(0, 8) as String : s.name;
        Tela.centro(dc, Tela.d(dc, 186), Tela.DISP_MED, Cores.TINTA, nome, Tela.d(dc, 290));
        Tela.centro(dc, Tela.d(dc, 214), Tela.MONO_PEQ, Situacao.corTexto(situacao),
            Palavras.tileMaiusculo(s) + " · " + Palavras.maiusculas(Palavras.decorrido(s.age)), Tela.d(dc, 300));
        Tela.centro(dc, Tela.d(dc, 236), Tela.MONO_PEQ, Cores.TINTA_APAGADA, Palavras.subtitulo(s), Tela.d(dc, 290));

        if (esperando) {
            desenharPedido(dc, s, situacao);
        } else {
            desenharNumeros(dc, s, situacao, pct);
        }
        desenharVigia(dc, s);
    }

    // Embaixo de tudo: a marca de vigiada e o que o START faz, ou o erro da última tentativa.
    private function desenharVigia(dc as Graphics.Dc, s as Sessao) as Void {
        var cx = dc.getWidth() / 2;
        var y = Tela.d(dc, 355);
        var maximo = Tela.d(dc, 204);
        var erro = _controle.erroVigiaAgora();
        if (erro != null) {
            Tela.centro(dc, y, Tela.MONO_PEQ, Cores.ESPERANDO, erro, maximo);
            return;
        }
        var pendente = _controle.vigiaPendente != null && _controle.vigiaPendente.equals(s.id);
        var rotulo = Palavras.rotuloVigia(s, pendente);
        if (!s.watched || pendente) {
            Tela.centro(dc, y, Tela.MONO_PEQ, Cores.TINTA_APAGADA, rotulo, maximo);
            return;
        }
        var r = Tela.s(dc, 7);
        var vao = Tela.s(dc, 7);
        var texto = Tela.cortar(dc, rotulo, Tela.MONO_PEQ, maximo - r * 2 - vao);
        var x = cx - (r * 2 + vao + Tela.largura(dc, texto, Tela.MONO_PEQ)) / 2;
        Tela.marcaVigia(dc, x + r, y, r, Cores.PRETO);
        Tela.texto(dc, x + r * 2 + vao, y, Tela.MONO_PEQ, Cores.PERGUNTA, texto,
            Graphics.TEXT_JUSTIFY_LEFT | Graphics.TEXT_JUSTIFY_VCENTER);
    }

    // Contexto (o mesmo do anel), pedidos e há quanto tempo está aberta. O que está fazendo já vai na linha da
    // Situação, embaixo do nome.
    private function desenharNumeros(dc as Graphics.Dc, s as Sessao, situacao as Number, pct as Number) as Void {
        var cx = dc.getWidth() / 2;
        var contexto = pct > 0 ? pct.toString() + "%" : Palavras.tokens(s.context);
        var valores = [contexto, s.turns >= 0 ? s.turns.toString() : "—",
            s.open >= 0 ? Palavras.decorrido(s.open) : "—"] as Array<String>;
        var rotulos = ["contexto", "pedidos", "aberta"] as Array<String>;
        var celula = Tela.d(dc, 86);
        for (var i = 0; i < 3; i++) {
            var x = cx + (i - 1) * celula;
            Tela.texto(dc, x, Tela.d(dc, 276), Tela.MONO_FORTE, i == 0 ? Situacao.corTexto(situacao) : Cores.TINTA,
                valores[i], Tela.JUSTO_CENTRO);
            Tela.texto(dc, x, Tela.d(dc, 298), Tela.MONO_PEQ, Cores.TINTA_APAGADA, rotulos[i], Tela.JUSTO_CENTRO);
        }
    }

    // O cartão do pedido, sem Permitir/Negar: a decisão fica para o Mac ou o celular.
    private function desenharPedido(dc as Graphics.Dc, s as Sessao, situacao as Number) as Void {
        var cx = dc.getWidth() / 2;
        var w = Tela.d(dc, 280);
        var h = Tela.d(dc, 84);
        var y = Tela.d(dc, 248);
        var raio = Tela.d(dc, 14);
        dc.setColor(Cores.CAIXA_BORDA, Graphics.COLOR_TRANSPARENT);
        dc.fillRoundedRectangle(cx - w / 2 - 1, y - 1, w + 2, h + 2, raio + 1);
        dc.setColor(Situacao.fundo(situacao), Graphics.COLOR_TRANSPARENT);
        dc.fillRoundedRectangle(cx - w / 2, y, w, h, raio);
        var corTitulo = s.askKind.equals("question") ? Cores.PERGUNTA : Situacao.corTexto(situacao);
        Tela.centro(dc, y + Tela.d(dc, 18), Tela.MONO_PEQ, corTitulo, Palavras.tituloPedido(s), w - Tela.d(dc, 24));
        Tela.texto(dc, cx, y + Tela.d(dc, 54), Tela.DISP_PEQ, Cores.TINTA_SUAVE,
            Tela.quebrar(dc, "responda no Mac ou no celular", Tela.DISP_PEQ, w - Tela.d(dc, 30), 2), Tela.JUSTO_CENTRO);

        var fila = _controle.filaEsperando(s.id);
        var rodape = fila[1] > 1 ? fila[0].toString() + " de " + fila[1].toString() + " esperando você" : "BACK volta";
        Tela.centro(dc, Tela.d(dc, 343), Tela.MONO_PEQ, Cores.TINTA_APAGADA, rodape, Tela.d(dc, 220));
    }
}

class DetalheDelegate extends WatchUi.BehaviorDelegate {

    private var _controle as Controle;

    function initialize(controle as Controle) {
        BehaviorDelegate.initialize();
        _controle = controle;
    }

    function onBack() as Boolean {
        _controle.fecharDetalhe();
        return true;
    }

    function onNextPage() as Boolean {
        return _controle.moverDetalhe(1);
    }

    function onPreviousPage() as Boolean {
        return _controle.moverDetalhe(-1);
    }

    // Como na lista: devolvendo false, o START chega em onKey e o toque em onTap. Só o START vigia; um toque na
    // tela não faz nada, para não ligar a vigia sem querer.
    function onSelect() as Boolean {
        return false;
    }

    function onKey(evento as WatchUi.KeyEvent) as Boolean {
        if (evento.getKey() != WatchUi.KEY_ENTER) {
            return false;
        }
        _controle.alternarVigia();
        return true;
    }

    function onTap(evento as WatchUi.ClickEvent) as Boolean {
        return true;
    }

    function onSwipe(evento as WatchUi.SwipeEvent) as Boolean {
        var direcao = evento.getDirection();
        if (direcao == WatchUi.SWIPE_DOWN) {
            _controle.fecharDetalhe();
            return true;
        }
        if (direcao == WatchUi.SWIPE_UP || direcao == WatchUi.SWIPE_LEFT) {
            return _controle.moverDetalhe(1);
        }
        return _controle.moverDetalhe(-1);
    }
}
