import Toybox.Lang;

// Dá nome aos erros do pedido e os junta nas três famílias do sem conexão (docs/redesign/plano.md): a rede
// (o caminho até o celular e a internet dele), o Mac (o painel não responde, ou responde mal) e a credencial
// (o token, a Chave do Access ou a instalação, que só voltam instalando de novo). Os códigos negativos são do
// Communications do Connect IQ.
module Erros {

    // Famílias do sem conexão. NENHUMA = não é erro (200).
    enum {
        NENHUMA,
        REDE,
        MAC,
        CREDENCIAL
    }

    // -300 em menos que isso é o celular sem chegar à internet (no teste de viabilidade, ~0,3 s).
    // Um -300 demorado é o painel que não respondeu.
    const SEM_REDE_RAPIDO_MS = 2000;

    const SEM_CELULAR = -104;          // BLE_CONNECTION_UNAVAILABLE
    const SEM_RESPOSTA = -300;         // NETWORK_REQUEST_TIMED_OUT
    const RESPOSTA_GRANDE = -402;      // NETWORK_RESPONSE_TOO_LARGE
    const PRECISA_HTTPS = -1001;       // SECURE_CONNECTION_REQUIRED
    const TOKEN_INVALIDO = 401;
    const CHAVE_RECUSADA = 403;        // o Access da Cloudflare recusou a Chave de aparelho (ADR 0004)
    const NAO_ENCONTRADA = 404;        // vigiar uma sessão que o painel já encerrou

    // A família do erro: decide o Clawd da tela de estado (dorme na rede e no Mac, olhos em X na credencial).
    function familia(codigo as Number, demoraMs as Number) as Number {
        if (codigo == 200) {
            return NENHUMA;
        }
        if (codigo == TOKEN_INVALIDO || codigo == CHAVE_RECUSADA || codigo == PRECISA_HTTPS) {
            return CREDENCIAL;
        }
        if (codigo == SEM_RESPOSTA) {
            return semInternet(demoraMs) ? REDE : MAC;
        }
        // -2 a -104: os erros do Bluetooth, o caminho até o celular.
        if (codigo <= -2 && codigo >= SEM_CELULAR) {
            return REDE;
        }
        // O resto (o Túnel sem o Mac, o painel que respondeu mal) é o Mac, como no display.
        return MAC;
    }

    function semInternet(demoraMs as Number) as Boolean {
        return demoraMs < SEM_REDE_RAPIDO_MS;
    }

    // [título, dica] para mostrar, ou null quando não é erro (200).
    function mensagem(codigo as Number, demoraMs as Number) as Array<String> or Null {
        if (codigo == 200) {
            return null;
        }
        if (codigo == SEM_RESPOSTA) {
            return semInternet(demoraMs)
                ? ["sem internet no celular", "confira o celular"]
                : ["painel não respondeu", "o Mac está ligado?"];
        }
        if (codigo == SEM_CELULAR) {
            return ["sem celular", "conecte o celular"];
        }
        if (codigo == TOKEN_INVALIDO) {
            return ["token inválido", "instale o app de novo"];
        }
        if (codigo == CHAVE_RECUSADA) {
            return ["chave recusada", "instale o app de novo"];
        }
        // 502, 503 e os 52x/530 da Cloudflare: o Túnel não achou o Mac (dormindo, desligado ou sem internet).
        if (codigo == 502 || codigo == 503 || (codigo >= 520 && codigo <= 530)) {
            return ["Mac fora do ar", "o Mac está ligado?"];
        }
        if (codigo == NAO_ENCONTRADA) {
            return ["sessão encerrada", "volte à lista"];
        }
        if (codigo == RESPOSTA_GRANDE) {
            return ["resposta grande", "atualize o painel"];
        }
        if (codigo == PRECISA_HTTPS) {
            return ["precisa de https", "instale o app de novo"];
        }
        return ["erro " + codigo.toString(), "tentando de novo"];
    }
}
