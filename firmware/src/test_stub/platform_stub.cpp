// Plataforma de mentira para os testes no Mac (pio test -e test): conexões roteirizadas, sem rede.
#include "test_stub/platform_stub.h"

#include <chrono>
#include <cstdarg>
#include <cstdio>

namespace painel::testing {

FakeNet& fakeNet() {
  static FakeNet net;
  return net;
}

}  // namespace painel::testing

namespace painel::platform {
namespace {

class FakeConn final : public Conn {
 public:
  bool open(const std::string& host, uint16_t port, int, std::string& error) override {
    auto& net = testing::fakeNet();
    net.opens.push_back(host + ":" + std::to_string(port));
    if (net.scripts.empty()) {
      error = "sem roteiro";
      return false;
    }
    script_ = std::move(net.scripts.front());
    net.scripts.pop_front();
    return true;
  }
  bool writeAll(const char* data, size_t len) override {
    testing::fakeNet().sent.emplace_back(data, len);
    return true;
  }
  int read(char* buf, size_t len, int) override {
    if (script_.empty()) return -1;  // o servidor fechou
    std::string& next = script_.front();
    const size_t n = next.size() < len ? next.size() : len;
    next.copy(buf, n);
    next.erase(0, n);
    if (next.empty()) script_.pop_front();
    return static_cast<int>(n);
  }
  void close() override { ++testing::fakeNet().closes; }

 private:
  std::deque<std::string> script_;
};

}  // namespace

std::unique_ptr<Conn> makeConn(bool tls) {
  testing::fakeNet().lastTls = tls;
  return std::make_unique<FakeConn>();
}

int64_t monoMs() {
  using namespace std::chrono;
  return duration_cast<milliseconds>(steady_clock::now().time_since_epoch()).count();
}

void sleepMs(int) {}
void prepareThread(const char*, size_t) {}
void log(const char* fmt, ...) {
  va_list args;
  va_start(args, fmt);
  std::vfprintf(stderr, fmt, args);
  va_end(args);
}
void setBacklight(uint8_t) {}

}  // namespace painel::platform
