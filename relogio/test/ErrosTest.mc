import Toybox.Lang;
import Toybox.Test;

(:test)
function duzentosNaoEErro(logger as Logger) as Boolean {
    Test.assert(Erros.mensagem(200, 500) == null);
    return true;
}

(:test)
function tempoEsgotadoRapidoESemInternet(logger as Logger) as Boolean {
    // Um -300 que volta em menos de 2 s é o celular sem chegar à internet (no teste de viabilidade, ~0,3 s).
    Test.assertEqual(Erros.mensagem(-300, 299)[0], "sem internet no celular");
    Test.assertEqual(Erros.mensagem(-300, 1999)[0], "sem internet no celular");
    Test.assertEqual(Erros.mensagem(-300, 30000)[0], "painel não respondeu");
    return true;
}

(:test)
function errosDoTunelEDoAccess(logger as Logger) as Boolean {
    // 403: o Access da Cloudflare recusou a Chave de aparelho. 502/503/530: o Túnel não achou o Mac.
    Test.assertEqual(Erros.mensagem(403, 300)[0], "chave recusada");
    Test.assertEqual(Erros.mensagem(530, 300)[0], "Mac fora do ar");
    Test.assertEqual(Erros.mensagem(502, 300)[0], "Mac fora do ar");
    Test.assertEqual(Erros.mensagem(503, 300)[0], "Mac fora do ar");
    return true;
}

(:test)
function errosComNome(logger as Logger) as Boolean {
    Test.assertEqual(Erros.mensagem(-104, 10)[0], "sem celular");
    Test.assertEqual(Erros.mensagem(401, 400)[0], "token inválido");
    Test.assertEqual(Erros.mensagem(-402, 400)[0], "resposta grande");
    Test.assertEqual(Erros.mensagem(-1001, 10)[0], "precisa de https");
    Test.assertEqual(Erros.mensagem(404, 400)[0], "sessão encerrada");
    Test.assertEqual(Erros.mensagem(500, 400)[0], "erro 500");
    Test.assertEqual(Erros.mensagem(-2, 400)[0], "erro -2");
    return true;
}

(:test)
function todoErroTemDica(logger as Logger) as Boolean {
    var codigos = [-300, -104, 401, 403, 530, -402, -1001, 500] as Array<Number>;
    for (var i = 0; i < codigos.size(); i++) {
        var mensagem = Erros.mensagem(codigos[i], 100);
        Test.assertEqual(mensagem.size(), 2);
        Test.assert(mensagem[1].length() > 0);
        Test.assert(mensagem[0].length() <= 24);
    }
    return true;
}
