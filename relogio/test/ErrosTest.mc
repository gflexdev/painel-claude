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

// As três famílias do sem conexão (docs/redesign/plano.md): a rede do relógio, o Mac e a credencial.
// Cada erro cai na sua família e continua com a mensagem de hoje.
function confereFamilia(codigo as Number, demoraMs as Number, familia as Number, titulo as String) as Void {
    Test.assertEqual(Erros.familia(codigo, demoraMs), familia);
    Test.assertEqual(Erros.mensagem(codigo, demoraMs)[0], titulo);
}

(:test)
function familiaDaRede(logger as Logger) as Boolean {
    confereFamilia(-104, 10, Erros.REDE, "sem celular");
    confereFamilia(-300, 299, Erros.REDE, "sem internet no celular");
    // Os outros códigos do Bluetooth (-2 a -103) também são o caminho até o celular.
    confereFamilia(-2, 400, Erros.REDE, "erro -2");
    confereFamilia(-101, 400, Erros.REDE, "erro -101");
    return true;
}

(:test)
function familiaDoMac(logger as Logger) as Boolean {
    confereFamilia(-300, 30000, Erros.MAC, "painel não respondeu");
    confereFamilia(530, 300, Erros.MAC, "Mac fora do ar");
    confereFamilia(502, 300, Erros.MAC, "Mac fora do ar");
    confereFamilia(503, 300, Erros.MAC, "Mac fora do ar");
    // O resto (o painel respondeu, mas mal) fica com o Mac, como no display.
    confereFamilia(500, 400, Erros.MAC, "erro 500");
    confereFamilia(-402, 400, Erros.MAC, "resposta grande");
    confereFamilia(404, 400, Erros.MAC, "sessão encerrada");
    return true;
}

(:test)
function familiaDaCredencial(logger as Logger) as Boolean {
    confereFamilia(401, 400, Erros.CREDENCIAL, "token inválido");
    confereFamilia(403, 300, Erros.CREDENCIAL, "chave recusada");
    // Instalado com uma URL sem https: também só se resolve instalando de novo.
    confereFamilia(-1001, 10, Erros.CREDENCIAL, "precisa de https");
    return true;
}

(:test)
function duzentosNaoTemFamilia(logger as Logger) as Boolean {
    Test.assertEqual(Erros.familia(200, 500), Erros.NENHUMA);
    return true;
}
