// Testes do HTTP da placa: o texto do pedido (LAN e Túnel com a Chave do Access), o cabeçalho da resposta, o corpo
// em pedaços (chunked) e a sessão que reaproveita a conexão. Rodam no Mac: pio test -e test
#include <unity.h>

#include <string>

#include "app/http.h"
#include "app/link_screen.h"
#include "test_stub/platform_stub.h"

using namespace painel;

namespace {

http::Endpoint lan() {
  http::Endpoint ep;
  ep.host = "192.168.0.10";
  ep.port = 7777;
  ep.token = "tok";
  return ep;
}

http::Endpoint tunnel() {
  http::Endpoint ep;
  ep.host = "painel.gflex.dev";
  ep.port = 443;
  ep.tls = true;
  ep.token = "tok";
  ep.cfId = "abc.access";
  ep.cfSecret = "segredo";
  return ep;
}

bool has(const std::string& text, const char* part) { return text.find(part) != std::string::npos; }

}  // namespace

void setUp() { testing::fakeNet().reset(); }
void tearDown() {}

void test_pedido_na_lan_sem_chave_do_access() {
  const std::string t = http::requestText(lan(), "GET", "/api/stream", "", "text/event-stream");
  TEST_ASSERT_TRUE(has(t, "GET /api/stream HTTP/1.0\r\nHost: 192.168.0.10:7777\r\n"));
  TEST_ASSERT_TRUE(has(t, "Authorization: Bearer tok\r\n"));
  TEST_ASSERT_FALSE(has(t, "CF-Access"));
}

void test_pedido_pelo_tunel_leva_a_chave_e_o_host_sem_porta() {
  const std::string t = http::requestText(tunnel(), "POST", "/api/permissions/x", "{}", "application/json", true);
  TEST_ASSERT_TRUE(has(t, "POST /api/permissions/x HTTP/1.1\r\nHost: painel.gflex.dev\r\n"));
  TEST_ASSERT_TRUE(has(t, "CF-Access-Client-Id: abc.access\r\n"));
  TEST_ASSERT_TRUE(has(t, "CF-Access-Client-Secret: segredo\r\n"));
  TEST_ASSERT_TRUE(has(t, "Connection: keep-alive\r\n"));
  TEST_ASSERT_TRUE(has(t, "Content-Length: 2\r\n\r\n{}"));
}

void test_chave_com_quebra_de_linha_nao_vira_cabecalho() {
  http::Endpoint ep = tunnel();
  ep.cfSecret = "a\r\nX-Injetado: 1";
  TEST_ASSERT_FALSE(has(http::requestText(ep, "GET", "/", "", "*/*"), "X-Injetado"));
}

void test_cabecalho_da_resposta() {
  const http::Head a = http::parseHead("HTTP/1.1 200 OK\r\nContent-Length: 42\r\nConnection: keep-alive");
  TEST_ASSERT_EQUAL(200, a.status);
  TEST_ASSERT_EQUAL(42, a.contentLength);
  TEST_ASSERT_FALSE(a.chunked);
  TEST_ASSERT_FALSE(a.close);
  const http::Head b = http::parseHead("HTTP/1.1 410 Gone\r\ntransfer-encoding: Chunked\r\nCONNECTION: close");
  TEST_ASSERT_EQUAL(410, b.status);
  TEST_ASSERT_TRUE(b.chunked);
  TEST_ASSERT_TRUE(b.close);
  TEST_ASSERT_TRUE(http::parseHead("HTTP/1.0 200 OK").close);
}

void test_corpo_em_pedacos_chegando_aos_poucos() {
  http::ChunkedDecoder d;
  std::string out;
  const char* parts[] = {"4\r\nWi", "ki\r\n5;ext=1\r\npedia\r", "\n0\r\n", "\r\n"};
  for (const char* p : parts) TEST_ASSERT_TRUE(d.feed(p, std::string(p).size(), out));
  TEST_ASSERT_TRUE(d.done());
  TEST_ASSERT_EQUAL_STRING("Wikipedia", out.c_str());
  http::ChunkedDecoder bad;
  TEST_ASSERT_FALSE(bad.feed("zz\r\n", 4, out));
}

void test_sessao_reaproveita_a_conexao() {
  testing::fakeNet().scripts.push_back({
      "HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok",
      "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n2\r\nhi\r\n0\r\n\r\n",
  });
  http::Session s(tunnel());
  const http::Response a = s.request("GET", "/api/sessions/a");
  const http::Response b = s.request("POST", "/api/sessions/a/seen", "{}");
  TEST_ASSERT_EQUAL(200, a.status);
  TEST_ASSERT_EQUAL_STRING("ok", a.body.c_str());
  TEST_ASSERT_EQUAL(200, b.status);
  TEST_ASSERT_EQUAL_STRING("hi", b.body.c_str());
  TEST_ASSERT_EQUAL(1, testing::fakeNet().opens.size());
  TEST_ASSERT_TRUE(testing::fakeNet().lastTls);
}

void test_sessao_reabre_quando_a_conexao_guardada_morreu() {
  testing::fakeNet().scripts.push_back({"HTTP/1.1 200 OK\r\nContent-Length: 1\r\n\r\na"});
  testing::fakeNet().scripts.push_back({"HTTP/1.1 200 OK\r\nContent-Length: 1\r\n\r\nb"});
  http::Session s(tunnel());
  TEST_ASSERT_EQUAL_STRING("a", s.request("GET", "/x").body.c_str());
  const http::Response b = s.request("GET", "/y");
  TEST_ASSERT_EQUAL(200, b.status);
  TEST_ASSERT_EQUAL_STRING("b", b.body.c_str());
  TEST_ASSERT_EQUAL(2, testing::fakeNet().opens.size());
}

void test_sessao_fecha_quando_o_servidor_pede() {
  testing::fakeNet().scripts.push_back({"HTTP/1.1 200 OK\r\nContent-Length: 1\r\nConnection: close\r\n\r\na"});
  testing::fakeNet().scripts.push_back({"HTTP/1.1 200 OK\r\nContent-Length: 1\r\n\r\nb"});
  http::Session s(tunnel());
  s.request("GET", "/x");
  TEST_ASSERT_EQUAL_STRING("b", s.request("GET", "/y").body.c_str());
  TEST_ASSERT_EQUAL(2, testing::fakeNet().opens.size());
}

void test_tela_de_estado_separa_token_de_chave_do_access() {
  LinkState st;
  st.where = "painel.gflex.dev:443";
  st.link = Link::Unauthorized;
  TEST_ASSERT_TRUE(has(describeLink(st).title, "Token recusado"));
  st.link = Link::Denied;
  const LinkScreen denied = describeLink(st);
  TEST_ASSERT_TRUE(has(denied.title, "Access"));
  TEST_ASSERT_TRUE(denied.tone == LinkScreen::Tone::Bad);
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_pedido_na_lan_sem_chave_do_access);
  RUN_TEST(test_pedido_pelo_tunel_leva_a_chave_e_o_host_sem_porta);
  RUN_TEST(test_chave_com_quebra_de_linha_nao_vira_cabecalho);
  RUN_TEST(test_cabecalho_da_resposta);
  RUN_TEST(test_corpo_em_pedacos_chegando_aos_poucos);
  RUN_TEST(test_sessao_reaproveita_a_conexao);
  RUN_TEST(test_sessao_reabre_quando_a_conexao_guardada_morreu);
  RUN_TEST(test_sessao_fecha_quando_o_servidor_pede);
  RUN_TEST(test_tela_de_estado_separa_token_de_chave_do_access);
  return UNITY_END();
}
