import Toybox.Lang;
import Toybox.Test;

// O Clawd cinza do sem conexão: dorme na rede e no Mac, olhos em X na credencial (docs/redesign/plano.md).
(:test)
function redeEMacDormem(logger as Logger) as Boolean {
    Test.assertEqual(SemConexao.cara(Erros.REDE), Clawd.FECHADOS);
    Test.assertEqual(SemConexao.cara(Erros.MAC), Clawd.FECHADOS);
    Test.assert(SemConexao.dorme(Erros.REDE));
    Test.assert(SemConexao.dorme(Erros.MAC));
    return true;
}

(:test)
function credencialFicaComOlhosEmX(logger as Logger) as Boolean {
    Test.assertEqual(SemConexao.cara(Erros.CREDENCIAL), Clawd.X);
    Test.assert(!SemConexao.dorme(Erros.CREDENCIAL));
    return true;
}

(:test)
function oZzzSobeEmQuatroTempos(logger as Logger) as Boolean {
    // Os zzz da Parada (gerar-sprites.py): um z pequeno, um grande, os dois, e o pequeno indo embora.
    Test.assertEqual(SemConexao.zzz(0).size(), 1);
    Test.assertEqual(SemConexao.zzz(800).size(), 1);
    Test.assertEqual(SemConexao.zzz(1600).size(), 2);
    Test.assertEqual(SemConexao.zzz(2400).size(), 1);
    Test.assertEqual(SemConexao.zzz(3200).size(), 1);
    return true;
}
