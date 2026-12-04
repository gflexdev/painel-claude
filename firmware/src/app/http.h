// HTTP/1.0 mínimo sobre platform::Conn. HTTP/1.0 de propósito: o Node responde sem chunked e fecha
// a conexão no fim, e o SSE chega como texto corrido.
#pragma once

#include <cstdint>
#include <functional>
#include <memory>
#include <string>

#include "app/platform.h"

namespace painel::http {

struct Endpoint {
  std::string host;
  uint16_t port = 7777;
  std::string token;
  bool tls = false;          // HTTPS: o Endereço do painel pelo Túnel (ADR 0003); sem TLS, o Mac na LAN
  std::string cfId;          // Chave de aparelho do Access (CF-Access-Client-Id); vazio = não manda
  std::string cfSecret;      // CF-Access-Client-Secret
};

struct Response {
  int status = 0;     // 0 = não chegou resposta
  std::string body;
  std::string error;  // falha de rede (vazio se veio resposta)
};

/** Host e token vão em cabeçalho: não podem ter espaço, CR, LF ou controle (evita injetar cabeçalhos). */
bool safeHeaderValue(const std::string& value);

/** Faz uma requisição completa (abre, envia, lê até fechar). */
Response request(const Endpoint& ep, const char* method, const std::string& path, const std::string& body = "");

/**
 * Monta o texto da requisição (exposto para o stream reutilizar). `keepAlive` pede HTTP/1.1 com a conexão aberta
 * (as chamadas avulsas pela Session); sem ele, HTTP/1.0, que fecha no fim (o SSE).
 */
std::string requestText(const Endpoint& ep, const char* method, const std::string& path, const std::string& body,
                        const char* accept, bool keepAlive = false);

/** O que importa do cabeçalho da resposta para saber onde o corpo acaba. */
struct Head {
  int status = 0;
  long contentLength = -1;  // -1 = não veio
  bool chunked = false;
  bool close = false;       // o servidor vai fechar a conexão no fim
};

/** Lê status e cabeçalhos (texto até a linha vazia, sem ela). */
Head parseHead(const std::string& head);

/** Corpo em Transfer-Encoding: chunked, em pedaços. feed devolve false se o formato veio quebrado. */
class ChunkedDecoder {
 public:
  bool feed(const char* data, size_t len, std::string& out);
  bool done() const { return state_ == State::Done; }

 private:
  enum class State { Size, Data, DataEnd, Trailer, Done } state_ = State::Size;
  std::string line_;
  size_t left_ = 0;
};

/**
 * Chamadas avulsas por uma conexão que fica aberta (HTTP/1.1 keep-alive): pelo Túnel, cada conexão nova custa ~2 s
 * de handshake TLS. Se a conexão guardada morreu sem avisar, abre outra e tenta uma vez de novo. Uma thread só.
 */
class Session {
 public:
  explicit Session(const Endpoint& ep) : ep_(ep) {}
  Response request(const char* method, const std::string& path, const std::string& body = "");
  void close();

 private:
  /** stale = falhou numa conexão reaproveitada antes de chegar qualquer byte da resposta (vale tentar de novo). */
  Response once(const char* method, const std::string& path, const std::string& body, bool& stale);

  Endpoint ep_;
  std::unique_ptr<platform::Conn> conn_;
  int64_t lastUsed_ = 0;
};

/** Lê a linha de status e os cabeçalhos. Devolve o status (0 se falhar) e o que já veio do corpo em `rest`. */
int readHead(platform::Conn& conn, int timeoutMs, std::string& rest, std::string& error);

/** Parser de Server-Sent Events: alimente com pedaços; chama onEvent(nome, dados) a cada linha vazia. */
class SseParser {
 public:
  using Handler = std::function<void(const std::string& event, const std::string& data)>;
  explicit SseParser(Handler onEvent, size_t maxEvent = 256 * 1024) : onEvent_(std::move(onEvent)), max_(maxEvent) {}
  void feed(const char* data, size_t len);

 private:
  void line(const std::string& text);
  Handler onEvent_;
  size_t max_;
  std::string pending_;
  std::string event_;
  std::string data_;
  bool overflow_ = false;
};

}  // namespace painel::http
