import Toybox.Communications;
import Toybox.Lang;
import Toybox.PersistedContent;

typedef RespostaWeb as Method(code as Number, data as Dictionary or String or PersistedContent.Iterator or Null) as Void;

// Fala com o painel pelo celular: Garmin Connect → internet → Access da Cloudflare → Túnel → painel no Mac (ADR 0004).
// Endereço, token e Chave de aparelho são constantes da build (ADR 0002), nunca properties.
class PainelClient {

    function buscarLista(callback as RespostaWeb) as Void {
        Communications.makeWebRequest(Segredos.URL + "/api/watch", null, {
            :method => Communications.HTTP_REQUEST_METHOD_GET,
            :headers => cabecalhos(false),
            :responseType => Communications.HTTP_RESPONSE_CONTENT_TYPE_JSON
        }, callback);
    }

    // Liga (POST /api/sessions/:id/watch) ou desliga (/unwatch) a vigia de uma sessão. O token do relógio só
    // vale aqui e na lista: o relógio só vigia, não aprova nem responde nada.
    function vigiar(id as String, ligar as Boolean, callback as RespostaWeb) as Void {
        Communications.makeWebRequest(Segredos.URL + "/api/sessions/" + id + (ligar ? "/watch" : "/unwatch"), {}, {
            :method => Communications.HTTP_REQUEST_METHOD_POST,
            :headers => cabecalhos(true),
            :responseType => Communications.HTTP_RESPONSE_CONTENT_TYPE_JSON
        }, callback);
    }

    // Token do painel e, se a build tiver, a Chave de aparelho do Access (CF-Access-Client-Id/Secret).
    private function cabecalhos(json as Boolean) as Dictionary {
        var h = {"Authorization" => "Bearer " + Segredos.TOKEN} as Dictionary;
        if (json) {
            h.put("Content-Type", Communications.REQUEST_CONTENT_TYPE_JSON);
        }
        if (!Segredos.CF_ID.equals("")) {
            h.put("CF-Access-Client-Id", Segredos.CF_ID);
            h.put("CF-Access-Client-Secret", Segredos.CF_SECRET);
        }
        return h;
    }
}
