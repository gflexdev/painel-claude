import Toybox.Lang;
import Toybox.Test;

// A Situação no relógio tem de bater com a do painel web (public/aparencia.js): o mesmo nome, a mesma cor e a
// mesma ordem de urgência.

(:test)
function situacaoPeloStatusDoRelogio(logger as Logger) as Boolean {
    Test.assertEqual(Situacao.de("waiting"), Situacao.ESPERANDO);
    Test.assertEqual(Situacao.de("working"), Situacao.RODANDO);
    Test.assertEqual(Situacao.de("done"), Situacao.TERMINOU);
    Test.assertEqual(Situacao.de("error"), Situacao.ERRO);
    Test.assertEqual(Situacao.de("ended"), Situacao.ENCERRADA);
    Test.assertEqual(Situacao.de("idle"), Situacao.PARADA);
    Test.assertEqual(Situacao.de("qualquer"), Situacao.PARADA);
    return true;
}

(:test)
function corDaSituacaoComoNoPainel(logger as Logger) as Boolean {
    Test.assertEqual(Situacao.cor(Situacao.ESPERANDO), 0xFF6B7A);
    Test.assertEqual(Situacao.cor(Situacao.RODANDO), 0xFFC24D);
    Test.assertEqual(Situacao.cor(Situacao.TERMINOU), 0x7FB2FF);
    Test.assertEqual(Situacao.cor(Situacao.ERRO), 0xE070FF);
    Test.assertEqual(Situacao.cor(Situacao.PARADA), 0x5BD6A0);
    Test.assertEqual(Situacao.cor(Situacao.ENCERRADA), 0x5E6280);
    // O corpo da encerrada é um cinza mais claro; o resto é a própria cor.
    Test.assertEqual(Situacao.corCorpo(Situacao.ENCERRADA), 0x7A7E9E);
    Test.assertEqual(Situacao.corCorpo(Situacao.ERRO), 0xE070FF);
    // Letra pequena (corTexto de aparencia.js).
    Test.assertEqual(Situacao.corTexto(Situacao.ESPERANDO), 0xFF8A96);
    Test.assertEqual(Situacao.corTexto(Situacao.RODANDO), 0xFFC24D);
    Test.assertEqual(Situacao.corTexto(Situacao.TERMINOU), 0x9FC2FF);
    Test.assertEqual(Situacao.corTexto(Situacao.ERRO), 0xE9A0FF);
    Test.assertEqual(Situacao.corTexto(Situacao.PARADA), 0x7FE0B5);
    Test.assertEqual(Situacao.corTexto(Situacao.ENCERRADA), 0x9C9FBF);
    return true;
}

(:test)
function ordemDeUrgenciaComoNoPainel(logger as Logger) as Boolean {
    // ORDEM_DE_URGENCIA de aparencia.js: esperando, erro, terminou, rodando, parada, encerrada.
    Test.assertEqual(Situacao.urgencia(Situacao.ESPERANDO), 0);
    Test.assertEqual(Situacao.urgencia(Situacao.ERRO), 1);
    Test.assertEqual(Situacao.urgencia(Situacao.TERMINOU), 2);
    Test.assertEqual(Situacao.urgencia(Situacao.RODANDO), 3);
    Test.assertEqual(Situacao.urgencia(Situacao.PARADA), 4);
    Test.assertEqual(Situacao.urgencia(Situacao.ENCERRADA), 5);
    return true;
}

(:test)
module Fila {
    function painel(status as Array<String>) as Painel {
        var sessoes = [] as Array<Sessao>;
        for (var i = 0; i < status.size(); i++) {
            sessoes.add(new Sessao("s" + i.toString(), "Sessão " + i.toString(), "", status[i], 0));
        }
        return new Painel(sessoes);
    }
}

(:test)
function maisUrgentePelaOrdemDaSituacao(logger as Logger) as Boolean {
    // Mesmo fora da ordem, vale a urgência: erro passa na frente de terminou e de rodando.
    Test.assertEqual(Fila.painel(["working", "done", "error", "working"]).maisUrgente().id, "s2");
    Test.assertEqual(Fila.painel(["working", "done", "error", "waiting"]).maisUrgente().id, "s3");
    // Empate: a que veio antes (a ordem da grade).
    Test.assertEqual(Fila.painel(["working", "done", "done"]).maisUrgente().id, "s1");
    Test.assert(Fila.painel([] as Array<String>).maisUrgente() == null);
    return true;
}

(:test)
function clawdDaVisaoGeralEODaMaisUrgente(logger as Logger) as Boolean {
    Test.assertEqual(PaginaGeral.situacaoDoMeio(Fila.painel(["working", "done", "error"])), Situacao.ERRO);
    Test.assertEqual(PaginaGeral.situacaoDoMeio(Fila.painel(["working", "waiting"])), Situacao.ESPERANDO);
    // Nada em movimento: tudo parado.
    Test.assertEqual(PaginaGeral.situacaoDoMeio(Fila.painel([] as Array<String>)), Situacao.PARADA);
    return true;
}
