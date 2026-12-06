#include "app/situacao.h"

#include <algorithm>

namespace painel {

Situacao situacaoDe(const Session& s) {
  if (s.hasPermission) return Situacao::Esperando;
  if (s.status == "idle") return s.unseen ? Situacao::Terminou : Situacao::Parada;
  if (s.status == "working") return Situacao::Rodando;
  if (s.status == "waiting") return Situacao::Esperando;
  if (s.status == "error") return Situacao::Erro;
  if (s.status == "ended") return Situacao::Encerrada;
  return Situacao::Parada;
}

Situacao situacaoPintada(const Session& s) { return s.stale ? Situacao::Encerrada : situacaoDe(s); }

bool emMovimento(const Session& s) {
  if (s.archived) return false;
  return urgencia(situacaoDe(s)) <= urgencia(Situacao::Rodando);
}

void ordenarPorUrgencia(std::vector<const Session*>& sessoes) {
  std::stable_sort(sessoes.begin(), sessoes.end(), [](const Session* a, const Session* b) {
    return urgencia(situacaoDe(*a)) < urgencia(situacaoDe(*b));
  });
}

const Session* maisUrgente(const std::vector<const Session*>& sessoes) {
  const Session* melhor = nullptr;
  for (const Session* s : sessoes) {
    if (!melhor || urgencia(situacaoDe(*s)) < urgencia(situacaoDe(*melhor))) melhor = s;
  }
  return melhor;
}

}  // namespace painel
