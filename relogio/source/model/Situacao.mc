import Toybox.Lang;

// A Situação de uma Sessão, a mesma do painel web (public/aparencia.js): o nome, a cor e a ordem de urgência
// saem daqui, e nenhuma tela decide isso sozinha. O valor de cada uma é a própria urgência (0 = a mais urgente).
module Situacao {

    // Na ordem de urgência (ORDEM_DE_URGENCIA de aparencia.js).
    enum {
        ESPERANDO,
        ERRO,
        TERMINOU,
        RODANDO,
        PARADA,
        ENCERRADA
    }

    const QUANTAS = 6;

    // status de GET /api/watch → Situação. O relógio só recebe as em movimento (waiting, error, done = terminou
    // ainda não visto, working); o resto cai em parada, como na web.
    function de(status as String) as Number {
        if (status.equals("waiting")) {
            return ESPERANDO;
        }
        if (status.equals("error")) {
            return ERRO;
        }
        if (status.equals("done")) {
            return TERMINOU;
        }
        if (status.equals("working")) {
            return RODANDO;
        }
        if (status.equals("ended")) {
            return ENCERRADA;
        }
        return PARADA;
    }

    // 0 = a mais urgente.
    function urgencia(situacao as Number) as Number {
        return situacao;
    }

    // Anel e cor da Situação.
    function cor(situacao as Number) as Number {
        return ([Cores.ESPERANDO, Cores.ERRO, Cores.TERMINOU, Cores.RODANDO, Cores.PARADA, Cores.ENCERRADA]
            as Array<Number>)[situacao];
    }

    // Corpo do Clawd: a mesma cor, menos na encerrada (um cinza mais claro).
    function corCorpo(situacao as Number) as Number {
        return situacao == ENCERRADA ? Cores.ENCERRADA_CORPO : cor(situacao);
    }

    // Letra pequena sobre o preto.
    function corTexto(situacao as Number) as Number {
        return Cores.suave(cor(situacao));
    }

    // Fundo escuro tingido (pílula do detalhe, linha de quem espera você).
    function fundo(situacao as Number) as Number {
        return Cores.tingida(cor(situacao));
    }
}
