#include "app/clawd.h"

#include <algorithm>
#include <initializer_list>
#include <utility>

namespace painel::clawd {
namespace {

struct Part {
  int x, y, w, h;
};

// PECAS de public/clawd-estrelas.js, em células. Pernas "a" são as de fora e "b" as de dentro.
constexpr Part kTronco{3, 2, 16, 9};
constexpr Part kBracoE{0, 5, 3, 3};
constexpr Part kBracoD{19, 5, 3, 3};
constexpr Part kPernaA1{4, 11, 2, 4};
constexpr Part kPernaA2{16, 11, 2, 4};
constexpr Part kPernaB1{7, 11, 2, 4};
constexpr Part kPernaB2{13, 11, 2, 4};
/** Onde começa a numeração das células de cada peça (na ordem de Peca). */
constexpr int kBase[] = {0, 144, 153, 162, 170, 178, 186};

// OLHOS: os furos de cada cara.
constexpr Part kAbertos[] = {{6, 4, 2, 2}, {14, 4, 2, 2}};
constexpr Part kFechados[] = {{6, 5, 2, 1}, {14, 5, 2, 1}};
constexpr Part kFelizes[] = {{5, 5, 1, 1}, {6, 4, 2, 1}, {8, 5, 1, 1}, {13, 5, 1, 1}, {14, 4, 2, 1}, {16, 5, 1, 1}};
constexpr Part kOlhosX[] = {{5, 4, 1, 1}, {7, 4, 1, 1}, {6, 5, 1, 1}, {5, 6, 1, 1}, {7, 6, 1, 1},
                            {14, 4, 1, 1}, {16, 4, 1, 1}, {15, 5, 1, 1}, {14, 6, 1, 1}, {16, 6, 1, 1}};

// EFEITOS, em desenho de pixel, com onde começam.
const char* const kZ1[] = {"###", ".#.", "###"};
const char* const kZ2[] = {"##", "##"};
const char* const kBrilhinho[] = {".#.", "###", ".#."};
const char* const kCoracao[] = {"##.##", "#####", ".###.", "..#.."};

enum class Cara { Abertos, Fechados, Felizes, X };

/** Fase de 0 a 999 dentro de um período, com atraso (negativo = adiantado, como animation-delay). */
int phase(int64_t ms, int periodMs, int delayMs = 0) {
  int64_t t = (ms - delayMs) % periodMs;
  if (t < 0) t += periodMs;
  return static_cast<int>(t * 1000 / periodMs);
}

/** Keyframes em degraus: cada par é (a partir de ‰, valor). */
int step(int ph, std::initializer_list<std::pair<int, int>> keys) {
  int value = 0;
  for (const auto& [from, v] : keys) {
    if (ph >= from) value = v;
  }
  return value;
}

uint32_t mix(uint32_t h) {
  h ^= h >> 16;
  h *= 0x7feb352du;
  h ^= h >> 15;
  h *= 0x846ca68bu;
  h ^= h >> 16;
  return h;
}

struct Pose_ {
  int tudoX = 0, tudoY = 0;    // o Clawd inteiro
  int cimaX = 0, cimaY = 0;    // tronco, braços e olhos
  int pernasX = 0, pernasAY = 0, pernasBY = 0;
  int bracoEY = 0, bracoDY = 0;
  Cara cara = Cara::Abertos;
  uint8_t brilhoE = 0, brilhoD = 0;
  int z1 = -1, z2 = -1;        // quarto da subida de cada z (-1 = sem)
  bool coracao = false;
  int coracaoY = 0;
  uint8_t coracaoOpa = 0;
  int piscaMs = 0;             // período dos pixels que piscam (0 = não piscam)
};

Pose_ poseOf(Pose pose, int64_t ms, int64_t pokeAge) {
  Pose_ p;
  switch (pose) {
    case Pose::Acena:  // pulinho e o braço direito acenando
      p.tudoY = step(phase(ms, 1500), {{0, 0}, {620, -2}, {680, -3}, {760, -2}, {820, 0}});
      p.bracoDY = step(phase(ms, 360), {{0, -1}, {500, -3}});
      p.piscaMs = 1300;
      break;
    case Pose::Anda:  // passos no lugar, bracinhos digitando, a poeira cintilando
      p.pernasAY = step(phase(ms, 440), {{0, 0}, {500, -1}});
      p.pernasBY = step(phase(ms, 440, -220), {{0, 0}, {500, -1}});
      p.bracoEY = step(phase(ms, 260), {{0, 0}, {500, -1}});
      p.bracoDY = step(phase(ms, 260, -130), {{0, 0}, {500, -1}});
      p.piscaMs = 900;
      break;
    case Pose::Comemora:  // olhos felizes, braços para cima, pulinho duplo e brilhos
      p.cara = Cara::Felizes;
      p.bracoEY = p.bracoDY = -2;
      p.tudoY = step(phase(ms, 2400), {{0, 0}, {640, -2}, {700, 0}, {740, -2}, {800, 0}});
      p.brilhoE = phase(ms, 1200) < 500 ? 255 : 64;
      p.brilhoD = phase(ms, 1200, -600) < 500 ? 255 : 64;
      p.piscaMs = 1100;
      break;
    case Pose::Treme:  // olhos em x e o corpo escorregando num glitch curto
      p.cara = Cara::X;
      p.bracoEY = p.bracoDY = 1;
      p.cimaX = step(phase(ms, 2400), {{0, 0}, {880, -1}, {910, 1}, {940, 0}});
      p.pernasX = step(phase(ms, 2400), {{0, 0}, {890, 1}, {920, -1}});
      p.piscaMs = 1500;
      break;
    case Pose::Dorme:  // olhos fechados, respira devagar e solta zzz
      p.cara = Cara::Fechados;
      p.cimaY = step(phase(ms, 3200), {{0, 0}, {500, 1}});
      p.z1 = phase(ms, 3200) / 250;
      p.z2 = phase(ms, 3200, -1600) / 250;
      p.piscaMs = 2600;
      break;
    case Pose::Apagada:  // olhos fechados e quieta
      p.cara = Cara::Fechados;
      break;
  }
  if (pokeAge >= 0 && pokeAge < kPokeMs) {
    const int ph = static_cast<int>(pokeAge * 1000 / kPokeMs);
    p.tudoY = step(ph, {{0, 0}, {150, -3}, {400, -4}, {650, -2}, {850, 0}});
    if (ph < 150) p.cimaY = 1;  // agacha antes de pular
    p.tudoX = p.cimaX = p.pernasX = 0;
    p.coracao = true;
    p.coracaoY = step(ph, {{0, 1}, {350, -1}, {700, -2}});
    p.coracaoOpa = ph < 700 ? 255 : 150;
    p.z1 = p.z2 = -1;
  }
  return p;
}

Rect rect(int x, int y, int w, int h, Tinta tinta, uint8_t opa, Peca peca = Peca::Nenhuma) {
  return {static_cast<int8_t>(x), static_cast<int8_t>(y), static_cast<uint8_t>(w), static_cast<uint8_t>(h), tinta, opa, peca};
}

void addPart(Quadro& out, const Part& part, int dx, int dy, Tinta tinta, Peca peca = Peca::Nenhuma) {
  out.push(rect(part.x + dx, part.y + dy, part.w, part.h, tinta, 255, peca));
}

void addShape(Quadro& out, const char* const* rows, int n, int x0, int y0, Tinta tinta, uint8_t opa) {
  for (int y = 0; y < n; ++y) {
    for (int x = 0; rows[y][x]; ++x) {
      if (rows[y][x] == '#') out.push(rect(x0 + x, y0 + y, 1, 1, tinta, opa));
    }
  }
}

/** zzz (ce-zz): aparece, sobe na diagonal e apaga, em quatro degraus. */
void addZ(Quadro& out, const char* const* rows, int n, int x0, int y0, int quarter) {
  if (quarter < 0) return;
  static constexpr int kDx[] = {0, 0, 1, 2};
  static constexpr int kDy[] = {0, -1, -2, -3};
  static constexpr uint8_t kOpa[] = {110, 255, 180, 80};
  addShape(out, rows, n, x0 + kDx[quarter], y0 + kDy[quarter], Tinta::Z, kOpa[quarter]);
}

std::pair<const Part*, int> faceOf(Cara cara) {
  switch (cara) {
    case Cara::Fechados: return {kFechados, 2};
    case Cara::Felizes: return {kFelizes, 6};
    case Cara::X: return {kOlhosX, 10};
    case Cara::Abertos: break;
  }
  return {kAbertos, 2};
}

/** Os poucos pixels do tronco que piscam: cada um acende meio período num lugar e depois muda de lugar. */
void addPiscando(Quadro& out, const Pose_& p, int64_t ms, uint32_t semente, int cx, int cy) {
  if (p.piscaMs <= 0) return;
  const auto [olhos, nOlhos] = faceOf(p.cara);
  for (int k = 0; k < kPiscando; ++k) {
    const int periodo = p.piscaMs + k * p.piscaMs * 37 / 100;
    const int64_t t = ms + mix(semente * 31u + static_cast<uint32_t>(k) * 977u) % static_cast<uint32_t>(periodo);
    const int64_t ciclo = t / periodo;
    const int64_t fase = t % periodo;
    if (fase >= periodo / 2) continue;
    const uint32_t h = mix(semente ^ mix(static_cast<uint32_t>(ciclo) * 2654435761u + static_cast<uint32_t>(k)));
    const int x = kTronco.x + static_cast<int>(h % kTronco.w);
    const int y = kTronco.y + static_cast<int>((h / kTronco.w) % kTronco.h);
    const bool furo = std::any_of(olhos, olhos + nOlhos, [&](const Part& o) {
      return x >= o.x && x < o.x + o.w && y >= o.y && y < o.y + o.h;
    });
    if (furo) continue;
    const uint8_t opa = fase < periodo / 4 ? 255 : 150;
    out.push(rect(x + cx, y + cy, 1, 1, Tinta::Poeira, opa));
  }
}

}  // namespace

void frame(Quadro& out, Pose pose, int64_t ms, uint32_t semente, int64_t pokeAgeMs) {
  const Pose_ p = poseOf(pose, ms, pokeAgeMs);
  out.clear();

  const int px = p.tudoX + p.pernasX;
  addPart(out, kPernaA1, px, p.tudoY + p.pernasAY, Tinta::Corpo, Peca::PernaA1);
  addPart(out, kPernaA2, px, p.tudoY + p.pernasAY, Tinta::Corpo, Peca::PernaA2);
  addPart(out, kPernaB1, px, p.tudoY + p.pernasBY, Tinta::Corpo, Peca::PernaB1);
  addPart(out, kPernaB2, px, p.tudoY + p.pernasBY, Tinta::Corpo, Peca::PernaB2);
  const int cx = p.tudoX + p.cimaX;
  const int cy = p.tudoY + p.cimaY;
  addPart(out, kBracoE, cx, cy + p.bracoEY, Tinta::Corpo, Peca::BracoE);
  addPart(out, kBracoD, cx, cy + p.bracoDY, Tinta::Corpo, Peca::BracoD);
  addPart(out, kTronco, cx, cy, Tinta::Corpo, Peca::Tronco);
  const auto [olhos, nOlhos] = faceOf(p.cara);
  for (int i = 0; i < nOlhos; ++i) addPart(out, olhos[i], cx, cy, Tinta::Furo);
  addPiscando(out, p, ms, semente, cx, cy);

  if (p.brilhoE) addShape(out, kBrilhinho, 3, -1, -1, Tinta::Brilho, p.brilhoE);
  if (p.brilhoD) addShape(out, kBrilhinho, 3, 20, -2, Tinta::Brilho, p.brilhoD);
  addZ(out, kZ1, 3, 19, -2, p.z1);
  addZ(out, kZ2, 2, 22, -5, p.z2);
  if (p.coracao) addShape(out, kCoracao, 4, 9, -5 + p.coracaoY, Tinta::Coracao, p.coracaoOpa);
}

Quadro frame(Pose pose, int64_t ms, uint32_t semente, int64_t pokeAgeMs) {
  Quadro out;
  frame(out, pose, ms, semente, pokeAgeMs);
  return out;
}

uint32_t keyOf(const Quadro& rects) {
  // FNV-1a sobre os retângulos: barato (uns 30) e muda só quando algum pixel muda.
  uint32_t h = 2166136261u;
  for (const Rect& r : rects) {
    for (uint32_t v : {static_cast<uint32_t>(r.x + 64), static_cast<uint32_t>(r.y + 64), static_cast<uint32_t>(r.w),
                       static_cast<uint32_t>(r.h), static_cast<uint32_t>(r.tinta), static_cast<uint32_t>(r.opa)}) {
      h ^= v;
      h *= 16777619u;
    }
  }
  return h;
}

int celula(const Rect& corpo, int i, int j) {
  const int base = corpo.peca == Peca::Nenhuma ? 0 : kBase[static_cast<int>(corpo.peca)];
  return base + j * corpo.w + i;
}

std::vector<Situacao> coresDoConjunto(const int contagem[kSituacoes], uint32_t semente) {
  int total = 0;
  for (int i = 0; i < kSituacoes; ++i) total += std::max(0, contagem[i]);
  if (total == 0) return std::vector<Situacao>(kCelulasDoCorpo, Situacao::Parada);

  // Maior resto: cada Situação leva a parte inteira e as células que sobram vão para os maiores restos.
  int quota[kSituacoes];
  int resto[kSituacoes];
  int dadas = 0;
  for (int i = 0; i < kSituacoes; ++i) {
    const int n = std::max(0, contagem[i]) * kCelulasDoCorpo;
    quota[i] = n / total;
    resto[i] = n % total;
    dadas += quota[i];
  }
  int ordem[kSituacoes] = {0, 1, 2, 3, 4, 5};
  std::stable_sort(ordem, ordem + kSituacoes, [&](int a, int b) {
    if (resto[a] != resto[b]) return resto[a] > resto[b];
    return contagem[a] > contagem[b];
  });
  for (int k = 0; dadas < kCelulasDoCorpo; k = (k + 1) % kSituacoes) {
    if (contagem[ordem[k]] <= 0) continue;
    ++quota[ordem[k]];
    ++dadas;
  }

  std::vector<Situacao> out;
  out.reserve(kCelulasDoCorpo);
  for (int i = 0; i < kSituacoes; ++i) out.insert(out.end(), quota[i], static_cast<Situacao>(i));
  // Mistura (Fisher-Yates) com um xorshift fixo pela semente: a mesma conta dá sempre o mesmo Clawd.
  uint32_t x = mix(semente ^ 0x9e3779b9u) | 1u;
  for (size_t i = out.size() - 1; i > 0; --i) {
    x ^= x << 13;
    x ^= x >> 17;
    x ^= x << 5;
    std::swap(out[i], out[x % (i + 1)]);
  }
  return out;
}

}  // namespace painel::clawd
