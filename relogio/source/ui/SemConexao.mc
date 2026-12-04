import Toybox.Graphics;
import Toybox.Lang;

// O Clawd da tela de estado quando não dá para buscar as sessões (docs/redesign/plano.md): cinza, dormindo com
// zzz na rede e no Mac (vai voltar sozinho); cinza com os olhos em X na credencial (só volta instalando de novo).
// Desenhado em código, no tamanho do sprite (4 px por célula), para não somar sprites ao pool gráfico (#64).
module SemConexao {

    const U = 4;
    // Os zzz da Parada (gerar-sprites.py), em células do Clawd: [grande? 1 : 0, x, y] por z, um quadro a cada 0,8 s.
    const QUADROS_DO_ZZZ = [
        [[0, 16, -1]],
        [[1, 17, -3]],
        [[1, 19, -3], [0, 15, -1]],
        [[0, 20, -2]]
    ] as Array<Array<Array<Number>>>;
    // Z_GRANDE e Z_PEQUENO de gerar-sprites.py, em pares x, y.
    const Z_GRANDE = [0, 0, 1, 0, 2, 0, 2, 1, 1, 2, 0, 3, 0, 4, 1, 4, 2, 4] as Array<Number>;
    const Z_PEQUENO = [0, 0, 1, 0, 1, 1, 1, 2, 2, 2] as Array<Number>;

    function cara(familia as Number) as Number {
        return familia == Erros.CREDENCIAL ? Clawd.X : Clawd.FECHADOS;
    }

    function dorme(familia as Number) as Boolean {
        return familia != Erros.CREDENCIAL;
    }

    // Os z que aparecem em `ms` (o ciclo de 3,2 s do Clawd que dorme, como Sprites.quadro da Parada).
    function zzz(ms as Number) as Array<Array<Number>> {
        return QUADROS_DO_ZZZ[Clawd.fase(ms, 3200, 0) / 250];
    }

    // O Clawd cinza da família com o meio do corpo em `cx` e os pés em `base`.
    function desenhar(dc as Graphics.Dc, familia as Number, cx as Number, base as Number, ms as Number) as Void {
        Clawd.desenharComCara(dc, cx, base, U, Situacao.ENCERRADA, cara(familia), Cores.PRETO);
        if (!dorme(familia)) {
            return;
        }
        var x0 = cx - Clawd.MEIO_X * U;
        var y0 = base - Clawd.LINHAS * U;
        dc.setColor(Situacao.corTexto(Situacao.ENCERRADA), Graphics.COLOR_TRANSPARENT);
        var zs = zzz(ms);
        for (var i = 0; i < zs.size(); i++) {
            var forma = zs[i][0] == 1 ? Z_GRANDE : Z_PEQUENO;
            for (var j = 0; j < forma.size(); j += 2) {
                dc.fillRectangle(x0 + (zs[i][1] + forma[j]) * U, y0 + (zs[i][2] + forma[j + 1]) * U, U, U);
            }
        }
    }
}
