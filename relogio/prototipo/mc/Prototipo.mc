import Toybox.Graphics;
import Toybox.Lang;
import Toybox.System;
import Toybox.WatchUi;

// PROTÓTIPO DESCARTÁVEL (issue #64, branch prototype/relogio-sprites): mede se seis sprites de quatro quadros
// cabem na memória do Forerunner 165 junto com o app de hoje. Não vai para o redesign/clawdboard.
//
// - Sem rede: a cada 10 s o Controle "recebe" uma resposta de mentira com 8 sessões (o máximo da lista), pelo
//   mesmo caminho da resposta de verdade (Controle.aoResponder → Leitura.ler).
// - Com sprites (variantes g-* e p-*), carrega os 24 bitmaps de uma vez no início e o Clawd do meio da Visão geral
//   vira o sprite da situação mais urgente, trocando de quadro a cada 250 ms.
// - A cada 40 quadros (e em cada ponto marcado) imprime no console: MEM <variante> <onde> usada= pico= total= livre=
module Prototipo {

    const QUADRO_SPRITE_MS = 250;

    var pico as Number = 0;
    var _quadros as Number = 0;
    var _variante as String or Null = null;
    var _sprites as Array<WatchUi.BitmapResource> or Null = null;

    function variante() as String {
        if (_variante == null) {
            _variante = WatchUi.loadResource(Rez.Strings.ProtoVariante) as String;
        }
        return _variante as String;
    }

    // Lê a memória do app agora e guarda o pico. "quadro" só imprime a cada 40 chamadas.
    function amostrar(onde as String) as Void {
        var st = System.getSystemStats();
        if (st.usedMemory > pico) {
            pico = st.usedMemory;
        }
        var ehQuadro = onde.equals("quadro");
        if (ehQuadro) {
            _quadros += 1;
        }
        if (!ehQuadro || _quadros % 40 == 0) {
            System.println("MEM " + variante() + " " + onde + " usada=" + st.usedMemory + " pico=" + pico + " total="
                + st.totalMemory + " livre=" + st.freeMemory);
        }
    }

    // Sonda o pool gráfico (2 MB no fr165, fora do heap do app): enche de BufferedBitmaps de 64 x 64 (8 KB a 16 bits)
    // até o pool começar a despejar, e diz quantos ficaram vivos. A diferença entre as variantes é o que os sprites
    // ocupam no pool. Os sprites carregados ficam presos (BitmapResource), então não são despejados.
    function sondarPool() as Void {
        var refs = [] as Array<Graphics.BufferedBitmapReference>;
        var falhou = "";
        try {
            for (var i = 0; i < 400; i++) {
                refs.add(Graphics.createBufferedBitmap({ :width => 64, :height => 64 }));
            }
        } catch (e) {
            falhou = " excecao=" + e.getErrorMessage();
        }
        var vivos = 0;
        for (var i = 0; i < refs.size(); i++) {
            if (refs[i].get() != null) {
                vivos += 1;
            }
        }
        System.println("POOL " + variante() + " criados=" + refs.size() + " vivos=" + vivos + " (64x64, ~8 KB cada)" + falhou);
    }

    // A resposta de GET /api/watch no pior caso da lista: 8 sessões com nomes compridos, pedido e uso.
    function respostaFalsa() as Dictionary {
        var situacoes = ["waiting", "working", "working", "done", "error", "working", "working", "waiting"];
        var atividades = ["bash", "write", "read", "web", "delegate", "plan", "mcp", "ask"];
        var sessoes = [];
        for (var i = 0; i < 8; i++) {
            var item = {
                "id" => "4f9c2a1e-7b3d-4c55-9e0a-00000000000" + i,
                "name" => "Sessão de exemplo com um nome bem comprido " + i,
                "project" => "projeto-de-exemplo-" + i,
                "status" => situacoes[i],
                "age" => 95 * i,
                "machine" => "MacBook-Pro",
                "activity" => atividades[i],
                "watched" => i == 1,
                "context" => 30 + i * 8,
                "model" => "opus",
                "turns" => 9 + i,
                "open" => 3600 + i * 60
            };
            if (situacoes[i].equals("waiting")) {
                item.put("ask", { "kind" => "permission", "tool" => "Bash", "count" => 1 });
            }
            sessoes.add(item);
        }
        return {
            "success" => true,
            "data" => {
                "sessions" => sessoes,
                "total" => 8,
                "counts" => { "waiting" => 2, "working" => 4, "done" => 1, "error" => 1 },
                "usage" => {
                    "fiveHour" => { "percent" => 38, "resetsIn" => 7200 },
                    "sevenDay" => { "percent" => 55, "resetsIn" => 300000 },
                    "scoped" => [{ "label" => "Opus", "percent" => 20 }]
                }
            }
        };
    }

    (:comSprites)
    function carregar() as Void {
        amostrar("antes-dos-sprites");
        var ids = [
            Rez.Drawables.S0Q0, Rez.Drawables.S0Q1, Rez.Drawables.S0Q2, Rez.Drawables.S0Q3,
            Rez.Drawables.S1Q0, Rez.Drawables.S1Q1, Rez.Drawables.S1Q2, Rez.Drawables.S1Q3,
            Rez.Drawables.S2Q0, Rez.Drawables.S2Q1, Rez.Drawables.S2Q2, Rez.Drawables.S2Q3,
            Rez.Drawables.S3Q0, Rez.Drawables.S3Q1, Rez.Drawables.S3Q2, Rez.Drawables.S3Q3,
            Rez.Drawables.S4Q0, Rez.Drawables.S4Q1, Rez.Drawables.S4Q2, Rez.Drawables.S4Q3,
            Rez.Drawables.S5Q0, Rez.Drawables.S5Q1, Rez.Drawables.S5Q2, Rez.Drawables.S5Q3
        ];
        var sprites = [] as Array<WatchUi.BitmapResource>;
        for (var i = 0; i < ids.size(); i++) {
            sprites.add(WatchUi.loadResource(ids[i]) as WatchUi.BitmapResource);
        }
        _sprites = sprites;
        var b = sprites[0];
        System.println("SPRITES " + variante() + " " + sprites.size() + " de " + b.getWidth() + "x" + b.getHeight());
        amostrar("depois-dos-sprites");
        sondarPool();
    }

    (:semSprites)
    function carregar() as Void {
        amostrar("sem-sprites");
        sondarPool();
    }

    // Desenha o sprite da situação centrado em (cx, cy); false se esta variante não tem sprites.
    (:comSprites)
    function desenhar(dc as Graphics.Dc, status as String, cx as Number, cy as Number, ms as Number) as Boolean {
        var sprites = _sprites;
        if (sprites == null) {
            return false;
        }
        var s = indice(status);
        var bmp = sprites[s * 4 + (ms / QUADRO_SPRITE_MS) % 4];
        dc.drawBitmap(cx - bmp.getWidth() / 2, cy - bmp.getHeight() / 2, bmp);
        return true;
    }

    (:semSprites)
    function desenhar(dc as Graphics.Dc, status as String, cx as Number, cy as Number, ms as Number) as Boolean {
        return false;
    }

    // Ordem dos sprites (gerar-sprites.py): esperando, rodando, terminou, erro, parada, encerrada.
    function indice(status as String) as Number {
        if (status.equals("waiting")) {
            return 0;
        }
        if (status.equals("working")) {
            return 1;
        }
        if (status.equals("done")) {
            return 2;
        }
        if (status.equals("error")) {
            return 3;
        }
        if (status.equals("idle")) {
            return 4;
        }
        return 5;
    }
}
