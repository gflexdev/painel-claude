import Toybox.Lang;
import Toybox.Test;

// O sprite do Clawd sai da Situação: um por Situação, quatro quadros cada, na pose de public/clawd-estrelas.css.

(:test)
function spriteDeCadaSituacao(logger as Logger) as Boolean {
    Test.assertEqual(Sprites.recurso(Situacao.ESPERANDO, 0), Rez.Drawables.EsperandoQ0);
    Test.assertEqual(Sprites.recurso(Situacao.ERRO, 1), Rez.Drawables.ErroQ1);
    Test.assertEqual(Sprites.recurso(Situacao.TERMINOU, 2), Rez.Drawables.TerminouQ2);
    Test.assertEqual(Sprites.recurso(Situacao.RODANDO, 3), Rez.Drawables.RodandoQ3);
    Test.assertEqual(Sprites.recurso(Situacao.PARADA, 0), Rez.Drawables.ParadaQ0);
    Test.assertEqual(Sprites.recurso(Situacao.ENCERRADA, 3), Rez.Drawables.EncerradaQ3);
    return true;
}

(:test)
function esperandoAcenaEPula(logger as Logger) as Boolean {
    // Pulinho de 1,5 s (no chão até 62%) e aceno de 0,36 s.
    Test.assertEqual(Sprites.quadro(Situacao.ESPERANDO, 0), 0);
    Test.assertEqual(Sprites.quadro(Situacao.ESPERANDO, 200), 1);
    Test.assertEqual(Sprites.quadro(Situacao.ESPERANDO, 960), 2);
    Test.assertEqual(Sprites.quadro(Situacao.ESPERANDO, 1050), 3);
    Test.assertEqual(Sprites.quadro(Situacao.ESPERANDO, 1500), 0);
    return true;
}

(:test)
function rodandoAndaEDigita(logger as Logger) as Boolean {
    // Passo de 0,44 s (pernas de fora, depois as de dentro) e bracinhos de 0,26 s.
    Test.assertEqual(Sprites.quadro(Situacao.RODANDO, 0), 0);
    Test.assertEqual(Sprites.quadro(Situacao.RODANDO, 140), 1);
    Test.assertEqual(Sprites.quadro(Situacao.RODANDO, 230), 3);
    Test.assertEqual(Sprites.quadro(Situacao.RODANDO, 270), 2);
    return true;
}

(:test)
function terminouComemoraErroTremeParadaDorme(logger as Logger) as Boolean {
    Test.assertEqual(Sprites.quadro(Situacao.TERMINOU, 0), 0);
    Test.assertEqual(Sprites.quadro(Situacao.TERMINOU, 600), 1);
    Test.assertEqual(Sprites.quadro(Situacao.TERMINOU, 1560), 2);
    // O glitch do erro é curto, no fim do ciclo de 2,4 s.
    Test.assertEqual(Sprites.quadro(Situacao.ERRO, 0), 0);
    Test.assertEqual(Sprites.quadro(Situacao.ERRO, 1500), 0);
    Test.assertEqual(Sprites.quadro(Situacao.ERRO, 1950), 1);
    Test.assertEqual(Sprites.quadro(Situacao.ERRO, 2100), 2);
    Test.assertEqual(Sprites.quadro(Situacao.ERRO, 2250), 3);
    // Dorme: respira e solta zzz num ciclo de 3,2 s.
    Test.assertEqual(Sprites.quadro(Situacao.PARADA, 0), 0);
    Test.assertEqual(Sprites.quadro(Situacao.PARADA, 900), 1);
    Test.assertEqual(Sprites.quadro(Situacao.PARADA, 2500), 3);
    Test.assertEqual(Sprites.quadro(Situacao.ENCERRADA, 1700), 2);
    return true;
}

(:test)
function spritePulaNoToque(logger as Logger) as Boolean {
    Test.assertEqual(Sprites.puloY(-1), 0);
    Test.assertEqual(Sprites.puloY(300), -4);
    Test.assertEqual(Sprites.puloY(700), 0);
    return true;
}
