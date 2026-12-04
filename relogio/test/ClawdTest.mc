import Toybox.Lang;
import Toybox.Test;

// O Clawd pequeno, em código: a cara sai da Situação, como caraDaPose de public/clawd-estrelas.js.

(:test)
function caraPelaSituacao(logger as Logger) as Boolean {
    Test.assertEqual(Clawd.caraDe(Situacao.ESPERANDO), Clawd.ABERTOS);
    Test.assertEqual(Clawd.caraDe(Situacao.RODANDO), Clawd.ABERTOS);
    Test.assertEqual(Clawd.caraDe(Situacao.TERMINOU), Clawd.FELIZES);
    Test.assertEqual(Clawd.caraDe(Situacao.ERRO), Clawd.X);
    Test.assertEqual(Clawd.caraDe(Situacao.PARADA), Clawd.FECHADOS);
    Test.assertEqual(Clawd.caraDe(Situacao.ENCERRADA), Clawd.FECHADOS);
    return true;
}

(:test)
function faseEDegrauDasAnimacoes(logger as Logger) as Boolean {
    Test.assertEqual(Clawd.fase(1100, 1000, 0), 100);
    Test.assertEqual(Clawd.fase(0, 1000, 250), 750);
    Test.assertEqual(Clawd.degrau(640, [0, 0, 620, -2, 680, -3] as Array<Number>), -2);
    return true;
}

(:test)
function acessorioDaAtividade4x4(logger as Logger) as Boolean {
    Test.assertEqual(Clawd.pontosDoAcessorio("write").size(), 8);
    Test.assertEqual(Clawd.pontosDoAcessorio("nada").size(), 0);
    return true;
}
