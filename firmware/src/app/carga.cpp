#include "app/carga.h"

#include <ArduinoJson.h>

#include <algorithm>
#include <cstdio>
#include <cstring>

namespace painel {
namespace {

bool igual(const char* a, const char* b) { return a && !std::strcmp(a, b); }

NivelCarga nivelDe(const char* s) {
  if (igual(s, "normal")) return NivelCarga::Normal;
  if (igual(s, "alta")) return NivelCarga::Alta;
  if (igual(s, "critica")) return NivelCarga::Critica;
  return NivelCarga::SemLeitura;  // desconhecido nunca vale normal
}

Medida medidaDe(const char* s) {
  if (igual(s, "cpu")) return Medida::Processador;
  if (igual(s, "mem")) return Medida::Memoria;
  if (igual(s, "disco")) return Medida::Disco;
  return Medida::Nenhuma;
}

int8_t pressaoDe(const char* s) {
  if (igual(s, "normal")) return 0;
  if (igual(s, "aviso")) return 1;
  if (igual(s, "critico")) return 2;
  return -1;
}

bool numero(JsonVariantConst v) { return v.is<int64_t>() || v.is<double>(); }

std::string str(JsonVariantConst v, size_t max) {
  if (!v.is<const char*>()) return {};
  std::string s = v.as<const char*>();
  if (s.size() > max) {
    size_t cut = max;
    while (cut > 0 && (static_cast<unsigned char>(s[cut]) & 0xC0) == 0x80) --cut;  // não corta UTF-8 no meio
    s = s.substr(0, cut) + "…";
  }
  return s;
}

/** Só os campos que o display mostra: o resto do resumo (cargas, swap, totais, modelo…) nem entra na memória. */
const JsonDocument& filtro() {
  static const JsonDocument f = [] {
    JsonDocument d;
    d["success"] = true;
    d["error"] = true;
    d["data"]["pior"]["id"] = true;
    JsonObject m = d["data"]["maquinas"][0].to<JsonObject>();
    for (const char* campo : {"id", "nome", "tipo", "nivel", "lidoEm", "erro", "puxou"}) m[campo] = true;
    m["medidas"]["cpu"]["ratio"] = true;
    m["medidas"]["mem"]["freePct"] = true;
    m["medidas"]["mem"]["pressure"] = true;
    m["medidas"]["disco"]["freeBytes"] = true;
    return d;
  }();
  return f;
}

Maquina lerMaquina(JsonObjectConst o) {
  Maquina m;
  m.id = str(o["id"], 40);
  m.nome = str(o["nome"], 40);
  m.vps = igual(o["tipo"].as<const char*>(), "linux");
  m.nivel = nivelDe(o["nivel"].as<const char*>());
  m.puxou = medidaDe(o["puxou"].as<const char*>());
  const char* erro = o["erro"].as<const char*>();
  m.falhou = erro && *erro && !igual(erro, "lendo pela primeira vez");
  m.lidoEm = numero(o["lidoEm"]) ? o["lidoEm"].as<int64_t>() : 0;
  JsonObjectConst med = o["medidas"];
  if (med.isNull()) return m;
  if (numero(med["cpu"]["ratio"])) m.proc = med["cpu"]["ratio"].as<float>();
  if (numero(med["mem"]["freePct"])) m.memLivrePct = static_cast<int8_t>(std::clamp<int64_t>(med["mem"]["freePct"].as<int64_t>(), 0, 100));
  m.pressao = pressaoDe(med["mem"]["pressure"].as<const char*>());
  if (numero(med["disco"]["freeBytes"])) m.discoLivre = med["disco"]["freeBytes"].as<int64_t>();
  return m;
}

/** Número com vírgula: uma casa abaixo de 10, nenhuma a partir dele ("0,6", "3,8", "212"). */
std::string decimal(double v) {
  char buf[24];
  if (v < 10) {
    std::snprintf(buf, sizeof buf, "%.1f", v);
    if (char* ponto = std::strchr(buf, '.')) *ponto = ',';
  } else {
    std::snprintf(buf, sizeof buf, "%.0f", v);
  }
  return buf;
}

/** 212_000_000_000 → "212 GB"; 4_200_000_000 → "4,2 GB" (como bytes() de carga-format.js). */
std::string bytes(int64_t v) {
  struct Unidade { const char* nome; double tamanho; };
  constexpr Unidade kUnidades[] = {{"TB", 1e12}, {"GB", 1e9}, {"MB", 1e6}, {"kB", 1e3}};
  for (const Unidade& u : kUnidades) {
    if (static_cast<double>(v) >= u.tamanho) return decimal(static_cast<double>(v) / u.tamanho) + " " + u.nome;
  }
  return std::to_string(v) + " B";
}

std::string vezes(float ratio) { return decimal(ratio) + "×"; }

/** "há 4 s", "há 2 min", "há 3 h" (ha() de carga-format.js). */
std::string ha(int64_t at, int64_t now) {
  const int64_t s = std::max<int64_t>(0, (now - at + 500) / 1000);
  if (s < 60) return "há " + std::to_string(s) + " s";
  const int64_t min = (s + 30) / 60;
  if (min < 60) return "há " + std::to_string(min) + " min";
  return "há " + std::to_string((min + 30) / 60) + " h";
}

std::string linhaDaMemoria(const Maquina& m) {
  if (m.pressao >= 0) {
    constexpr const char* kPressao[] = {"normal", "aviso", "crítica"};
    return std::string("pressão de memória: ") + kPressao[m.pressao];
  }
  return m.memLivrePct >= 0 ? "memória " + std::to_string(m.memLivrePct) + "% livre" : "memória";
}

}  // namespace

bool parseCarga(const char* json, size_t len, Carga& out, std::string& error) {
  JsonDocument doc;
  DeserializationError err = deserializeJson(doc, json, len, DeserializationOption::Filter(filtro()));
  if (err) {
    error = std::string("JSON da Carga: ") + err.c_str();
    return false;
  }
  if (!(doc["success"] | false)) {
    error = str(doc["error"], 80);
    if (error.empty()) error = "resposta sem sucesso";
    return false;
  }
  Carga c;
  JsonObjectConst pior = doc["data"]["pior"];
  const std::string piorId = pior.isNull() ? "" : str(pior["id"], 40);
  bool piorNaLista = false;
  for (JsonObjectConst o : doc["data"]["maquinas"].as<JsonArrayConst>()) {
    const bool guarda = c.maquinas.size() < kMaxMaquinas;
    const bool ehPior = !pior.isNull() && !c.pior && str(o["id"], 40) == piorId;
    if (!guarda && !ehPior) continue;  // a pior passa da oitava: ainda vale para o chip
    Maquina m = lerMaquina(o);
    if (ehPior) c.pior = m;
    if (guarda) {
      piorNaLista = piorNaLista || ehPior;
      c.maquinas.push_back(std::move(m));
    }
  }
  // A pior depois da oitava toma o lugar da oitava: a página mostra as 7 primeiras e ela, o chip nunca nomeia uma
  // Máquina que a página não lista.
  if (c.pior && !piorNaLista) c.maquinas.back() = *c.pior;
  out = std::move(c);
  return true;
}

const Maquina* piorDe(const Carga& carga) { return carga.pior ? &*carga.pior : nullptr; }

bool cargaQuieta(const Carga& carga) {
  const Maquina* pior = piorDe(carga);
  return !pior || pior->nivel == NivelCarga::Normal;
}

const char* palavraDoNivel(NivelCarga nivel) {
  switch (nivel) {
    case NivelCarga::Normal: return "normal";
    case NivelCarga::Alta: return "alta";
    case NivelCarga::Critica: return "crítica";
    case NivelCarga::SemLeitura: break;
  }
  return "sem leitura";
}

int alturaDaBarra(const Maquina& m) {
  if (m.nivel == NivelCarga::Alta || m.nivel == NivelCarga::Critica) return 100;
  if (m.nivel == NivelCarga::SemLeitura) return 75;
  const float ratio = std::clamp(m.proc, 0.0f, kProcAlta);  // a normal cresce até onde o processador vira alta
  return 25 + static_cast<int>(ratio / kProcAlta * 25 + 0.5f);
}

std::string linhaDaMaquina(const Maquina& m, int64_t now) {
  if (m.nivel == NivelCarga::SemLeitura) {
    const char* quem = m.vps ? "SSH sem resposta" : "sem resposta";
    if (m.lidoEm > 0) return std::string(quem) + " " + ha(m.lidoEm, now);
    return m.falhou ? quem : "lendo pela primeira vez";
  }
  if (m.nivel == NivelCarga::Normal) {
    std::string out = m.proc >= 0 ? "proc. " + vezes(m.proc) : "";
    if (m.discoLivre >= 0) out += (out.empty() ? "" : "  ") + std::string("disco ") + bytes(m.discoLivre);
    return out;
  }
  switch (m.puxou) {
    case Medida::Memoria: return linhaDaMemoria(m);
    case Medida::Disco: return m.discoLivre >= 0 ? "disco " + bytes(m.discoLivre) + " livres" : "disco";
    case Medida::Processador:
    case Medida::Nenhuma: break;
  }
  return m.proc >= 0 ? "proc. " + vezes(m.proc) : "";
}

std::string textoLido(const Carga& carga, int64_t now) {
  int64_t mais = 0;
  for (const Maquina& m : carga.maquinas) mais = std::max(mais, m.lidoEm);
  return mais > 0 ? "lido " + ha(mais, now) : "ainda sem leitura";
}

}  // namespace painel
