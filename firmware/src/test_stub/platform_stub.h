// Rede de mentira dos testes: cada open() pega o próximo roteiro (pedaços que read() devolve; acabou = fechou).
#pragma once

#include <deque>
#include <string>
#include <vector>

#include "app/platform.h"

namespace painel::testing {

struct FakeNet {
  std::deque<std::deque<std::string>> scripts;
  std::vector<std::string> opens;
  std::vector<std::string> sent;
  int closes = 0;
  bool lastTls = false;
  void reset() { *this = FakeNet{}; }
};

FakeNet& fakeNet();

}  // namespace painel::testing
