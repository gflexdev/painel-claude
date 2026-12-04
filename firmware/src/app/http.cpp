#include "app/http.h"

#include <algorithm>
#include <cctype>
#include <cstdlib>

namespace painel::http {
namespace {

constexpr int kConnectTimeoutMs = 5000;
/** Pelo Túnel, o handshake TLS sozinho leva uns 2 s. */
constexpr int kTlsConnectTimeoutMs = 12000;
constexpr int kReadTimeoutMs = 10000;
constexpr size_t kMaxHead = 8 * 1024;
constexpr size_t kMaxBody = 256 * 1024;
/** Conexão parada há mais que isso não é reaproveitada: a Cloudflare ou o Wi-Fi já podem tê-la largado. */
constexpr int64_t kSessionIdleMs = 50000;

int connectTimeout(const Endpoint& ep) { return ep.tls ? kTlsConnectTimeoutMs : kConnectTimeoutMs; }

std::string lower(std::string text) {
  for (char& c : text) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
  return text;
}

/** Lê até a linha vazia. `head` sem a linha vazia, `rest` = o que já veio do corpo. got = chegou algum byte. */
bool readRawHead(platform::Conn& conn, int timeoutMs, std::string& head, std::string& rest, std::string& error,
                 bool& got) {
  std::string buffer;
  char buf[512];
  const int64_t deadline = platform::monoMs() + timeoutMs;
  size_t end = std::string::npos;
  got = false;
  while ((end = buffer.find("\r\n\r\n")) == std::string::npos) {
    if (buffer.size() > kMaxHead) {
      error = "cabeçalho grande demais";
      return false;
    }
    const int64_t left = deadline - platform::monoMs();
    if (left <= 0) {
      error = "Mac não respondeu a tempo";
      return false;
    }
    const int n = conn.read(buf, sizeof buf, static_cast<int>(left));
    if (n < 0) {
      error = "conexão fechada antes da resposta";
      return false;
    }
    if (n > 0) got = true;
    buffer.append(buf, n);
  }
  head = buffer.substr(0, end);
  rest = buffer.substr(end + 4);
  return true;
}

}  // namespace

Head parseHead(const std::string& head) {
  Head out;
  // "HTTP/1.1 200 OK"
  const size_t space = head.find(' ');
  out.status = space == std::string::npos ? 0 : std::atoi(head.c_str() + space + 1);
  const bool http10 = head.compare(0, 8, "HTTP/1.0") == 0;
  out.close = http10;
  size_t at = head.find("\r\n");
  while (at != std::string::npos) {
    const size_t next = head.find("\r\n", at + 2);
    const std::string line = head.substr(at + 2, next == std::string::npos ? std::string::npos : next - at - 2);
    at = next;
    const size_t colon = line.find(':');
    if (colon == std::string::npos) continue;
    const std::string name = lower(line.substr(0, colon));
    std::string value = lower(line.substr(colon + 1));
    while (!value.empty() && value.front() == ' ') value.erase(0, 1);
    if (name == "content-length") out.contentLength = std::strtol(value.c_str(), nullptr, 10);
    else if (name == "transfer-encoding") out.chunked = value.find("chunked") != std::string::npos;
    else if (name == "connection") out.close = value.find("close") != std::string::npos ? true
                                              : value.find("keep-alive") != std::string::npos ? false
                                                                                              : out.close;
  }
  return out;
}

bool ChunkedDecoder::feed(const char* data, size_t len, std::string& out) {
  for (size_t i = 0; i < len && state_ != State::Done; ++i) {
    const char c = data[i];
    switch (state_) {
      case State::Size:
      case State::Trailer:
        if (c != '\n') {
          if (line_.size() > 64) return false;
          line_ += c;
          break;
        }
        if (!line_.empty() && line_.back() == '\r') line_.pop_back();
        if (state_ == State::Trailer) {
          if (line_.empty()) state_ = State::Done;  // linha vazia depois do último pedaço
        } else {
          char* stop = nullptr;
          left_ = std::strtoul(line_.c_str(), &stop, 16);  // "1a;ext=x" lê só o tamanho
          if (stop == line_.c_str()) return false;
          state_ = left_ == 0 ? State::Trailer : State::Data;
        }
        line_.clear();
        break;
      case State::Data: {
        const size_t take = std::min(left_, len - i);
        out.append(data + i, take);
        left_ -= take;
        i += take - 1;
        if (left_ == 0) state_ = State::DataEnd;
        break;
      }
      case State::DataEnd:
        if (c == '\n') state_ = State::Size;
        else if (c != '\r') return false;
        break;
      case State::Done:
        break;
    }
  }
  return true;
}

bool safeHeaderValue(const std::string& value) {
  if (value.empty()) return false;
  for (char c : value) {
    if (static_cast<unsigned char>(c) <= 0x20 || c == 0x7F) return false;
  }
  return true;
}

std::string requestText(const Endpoint& ep, const char* method, const std::string& path, const std::string& body,
                        const char* accept, bool keepAlive) {
  std::string text;
  text.reserve(384 + body.size());
  text += method;
  text += ' ';
  text += path;
  text += keepAlive ? " HTTP/1.1\r\nHost: " : " HTTP/1.0\r\nHost: ";
  text += ep.host;
  // Porta padrão do esquema fica de fora (a Cloudflare espera "Host: painel.exemplo.com").
  if (ep.port != (ep.tls ? 443 : 80)) text += ":" + std::to_string(ep.port);
  text += "\r\nAuthorization: Bearer ";
  text += ep.token;
  if (!ep.cfId.empty() && safeHeaderValue(ep.cfId) && safeHeaderValue(ep.cfSecret)) {
    text += "\r\nCF-Access-Client-Id: " + ep.cfId;
    text += "\r\nCF-Access-Client-Secret: " + ep.cfSecret;
  }
  text += "\r\nAccept: ";
  text += accept;
  if (keepAlive) text += "\r\nConnection: keep-alive";
  text += "\r\nUser-Agent: painel-bancada/1\r\n";
  if (std::string(method) == "POST") {
    text += "Content-Type: application/json\r\nContent-Length: " + std::to_string(body.size()) + "\r\n";
  }
  text += "\r\n";
  text += body;
  return text;
}

int readHead(platform::Conn& conn, int timeoutMs, std::string& rest, std::string& error) {
  std::string head;
  bool got = false;
  if (!readRawHead(conn, timeoutMs, head, rest, error, got)) return 0;
  const int status = parseHead(head).status;
  if (status <= 0) error = "resposta HTTP inválida";
  return status;
}

Response request(const Endpoint& ep, const char* method, const std::string& path, const std::string& body) {
  Response res;
  if (!safeHeaderValue(ep.host) || !safeHeaderValue(ep.token)) {
    res.error = "host ou token inválido";
    return res;
  }
  auto conn = platform::makeConn(ep.tls);
  if (!conn->open(ep.host, ep.port, connectTimeout(ep), res.error)) return res;
  const std::string text = requestText(ep, method, path, body, "application/json");
  if (!conn->writeAll(text.data(), text.size())) {
    res.error = "falha ao enviar";
    conn->close();
    return res;
  }
  res.status = readHead(*conn, kReadTimeoutMs, res.body, res.error);
  if (res.status == 0) {
    conn->close();
    return res;
  }
  char buf[1024];
  const int64_t deadline = platform::monoMs() + kReadTimeoutMs;
  while (res.body.size() < kMaxBody) {
    const int64_t left = deadline - platform::monoMs();
    if (left <= 0) break;
    const int n = conn->read(buf, sizeof buf, static_cast<int>(left));
    if (n < 0) {  // fim normal: HTTP/1.0 fecha a conexão
      conn->close();
      return res;
    }
    res.body.append(buf, n);
  }
  conn->close();
  res.status = 0;  // estourou o tamanho ou o tempo: resposta incompleta não vale como sucesso
  res.error = res.body.size() >= kMaxBody ? "resposta grande demais" : "resposta incompleta (tempo esgotado)";
  return res;
}

void Session::close() {
  if (conn_) conn_->close();
  conn_.reset();
}

Response Session::request(const char* method, const std::string& path, const std::string& body) {
  bool stale = false;
  Response res = once(method, path, body, stale);
  if (stale) res = once(method, path, body, stale);  // a conexão guardada tinha morrido: uma vez de novo, nova
  return res;
}

Response Session::once(const char* method, const std::string& path, const std::string& body, bool& stale) {
  Response res;
  stale = false;
  if (!safeHeaderValue(ep_.host) || !safeHeaderValue(ep_.token)) {
    res.error = "host ou token inválido";
    return res;
  }
  const bool reused = conn_ != nullptr && platform::monoMs() - lastUsed_ < kSessionIdleMs;
  if (!reused) {
    close();
    conn_ = platform::makeConn(ep_.tls);
    if (!conn_->open(ep_.host, ep_.port, connectTimeout(ep_), res.error)) {
      close();
      return res;
    }
  }
  const std::string text = requestText(ep_, method, path, body, "application/json", true);
  if (!conn_->writeAll(text.data(), text.size())) {
    close();
    stale = reused;
    res.error = "falha ao enviar";
    return res;
  }
  std::string rawHead;
  std::string rest;
  bool got = false;
  if (!readRawHead(*conn_, kReadTimeoutMs, rawHead, rest, res.error, got)) {
    close();
    stale = reused && !got;
    return res;
  }
  const Head head = parseHead(rawHead);
  if (head.status <= 0) {
    close();
    res.error = "resposta HTTP inválida";
    return res;
  }

  ChunkedDecoder chunks;
  auto take = [&](const char* data, size_t len) {
    if (!head.chunked) {
      res.body.append(data, len);
      return true;
    }
    return chunks.feed(data, len, res.body);
  };
  auto complete = [&] {
    if (head.chunked) return chunks.done();
    return head.contentLength >= 0 && res.body.size() >= static_cast<size_t>(head.contentLength);
  };
  bool ok = take(rest.data(), rest.size());
  char buf[1024];
  const int64_t deadline = platform::monoMs() + kReadTimeoutMs;
  while (ok && !complete() && res.body.size() < kMaxBody) {
    const int64_t left = deadline - platform::monoMs();
    if (left <= 0) break;
    const int n = conn_->read(buf, sizeof buf, static_cast<int>(left));
    if (n < 0) {
      // Sem tamanho nem chunked, o fim do corpo é a conexão fechar.
      if (!head.chunked && head.contentLength < 0) {
        close();
        res.status = head.status;
        lastUsed_ = platform::monoMs();
        return res;
      }
      break;
    }
    ok = take(buf, static_cast<size_t>(n));
  }
  if (!ok || !complete()) {
    close();
    res.body.clear();
    res.error = ok ? "resposta incompleta (tempo esgotado)" : "resposta em pedaços quebrada";
    return res;
  }
  if (head.contentLength >= 0 && !head.chunked) res.body.resize(static_cast<size_t>(head.contentLength));
  res.status = head.status;
  lastUsed_ = platform::monoMs();
  if (head.close) close();
  return res;
}

void SseParser::feed(const char* data, size_t len) {
  for (size_t i = 0; i < len; ++i) {
    const char c = data[i];
    if (c == '\n') {
      if (!pending_.empty() && pending_.back() == '\r') pending_.pop_back();
      line(pending_);
      pending_.clear();
    } else if (pending_.size() < max_) {
      pending_ += c;
    } else {
      overflow_ = true;
    }
  }
}

void SseParser::line(const std::string& text) {
  if (text.empty()) {  // fim do evento
    if (!overflow_ && !data_.empty()) onEvent_(event_.empty() ? "message" : event_, data_);
    event_.clear();
    data_.clear();
    overflow_ = false;
    return;
  }
  if (text[0] == ':') return;  // comentário (ping)
  const size_t colon = text.find(':');
  const std::string field = text.substr(0, colon);
  std::string value = colon == std::string::npos ? "" : text.substr(colon + 1);
  if (!value.empty() && value[0] == ' ') value.erase(0, 1);
  if (field == "event") {
    event_ = value;
  } else if (field == "data") {
    if (data_.size() + value.size() > max_) {
      overflow_ = true;
      return;
    }
    if (!data_.empty()) data_ += '\n';
    data_ += value;
  }
}

}  // namespace painel::http
