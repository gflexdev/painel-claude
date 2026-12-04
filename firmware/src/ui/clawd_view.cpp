#include "ui/clawd_view.h"

#include <algorithm>
#include <utility>

#include "app/platform.h"
#include "ui/theme.h"

namespace painel::ui {
namespace {

/** As poses andam em degraus de 130 ms ou mais e o arco gira de 10 em 10 graus: 20 verificações por segundo bastam. */
constexpr uint32_t kFrameMs = 50;
constexpr int kHaloMax = 12;   // até onde o halo de quem espera você se espalha, em px
constexpr int kGiraMs = 2400;  // uma volta do arco de quem roda
constexpr int kHaloMs = 1600;
constexpr uint32_t kZ = 0x9FB6E0;
constexpr uint32_t kCoracao = 0xFF8A96;
constexpr uint32_t kBordaBolha = 0xE9E6FF;

std::vector<ClawdView*>& registry() {
  static std::vector<ClawdView*> views;
  return views;
}

lv_timer_t* gTimer = nullptr;

int phase(int64_t ms, int periodMs) { return static_cast<int>(((ms % periodMs) + periodMs) % periodMs * 1000 / periodMs); }

void fill(lv_layer_t* layer, int x, int y, int w, int h, uint32_t c, lv_opa_t opa, int radius = 0) {
  if (w <= 0 || h <= 0 || opa == 0) return;
  lv_draw_fill_dsc_t d;
  lv_draw_fill_dsc_init(&d);
  d.color = hex(c);
  d.opa = opa;
  d.radius = radius;
  const lv_area_t area{x, y, x + w - 1, y + h - 1};
  lv_draw_fill(layer, &d, &area);
}

void arc(lv_layer_t* layer, const lv_area_t& a, int radius, int width, int start, int span, uint32_t c, lv_opa_t opa) {
  if (span <= 0 || opa == 0) return;
  lv_draw_arc_dsc_t d;
  lv_draw_arc_dsc_init(&d);
  d.center.x = (a.x1 + a.x2 + 1) / 2;
  d.center.y = (a.y1 + a.y2 + 1) / 2;
  d.radius = static_cast<uint16_t>(radius);
  d.width = width;
  d.color = hex(c);
  d.opa = opa;
  if (span >= 360) {
    d.start_angle = 0;
    d.end_angle = 360;
  } else {
    d.start_angle = ((start % 360) + 360) % 360;
    d.end_angle = (d.start_angle + span) % 360;
  }
  lv_draw_arc(layer, &d);
}

bool dentro(const std::vector<clawd::Rect>& furos, int x, int y) {
  return std::any_of(furos.begin(), furos.end(),
                     [&](const clawd::Rect& f) { return x >= f.x && x < f.x + f.w && y >= f.y && y < f.y + f.h; });
}

}  // namespace

ClawdView::~ClawdView() {
  auto& views = registry();
  views.erase(std::remove(views.begin(), views.end(), this), views.end());
}

uint32_t ClawdView::sementeDe(const std::string& id) {
  uint32_t h = 2166136261u;
  for (unsigned char c : id) {
    h ^= c;
    h *= 16777619u;
  }
  return h;
}

lv_obj_t* ClawdView::create(lv_obj_t* parent, const Estilo& estilo) {
  estilo_ = estilo;
  obj_ = box(parent);
  lv_obj_set_size(obj_, width(), height());
  lv_obj_remove_flag(obj_, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_add_flag(obj_, LV_OBJ_FLAG_EVENT_BUBBLE);
  lv_obj_add_event_cb(obj_, onDraw, LV_EVENT_DRAW_MAIN, this);
  lv_obj_add_event_cb(obj_, onExtDraw, LV_EVENT_REFR_EXT_DRAW_SIZE, this);
  lv_obj_add_event_cb(obj_, onDelete, LV_EVENT_DELETE, this);
  lv_obj_refresh_ext_draw_size(obj_);
  registry().push_back(this);
  if (!gTimer) gTimer = lv_timer_create(tickAll, kFrameMs, nullptr);
  refresh(true);
  return obj_;
}

int ClawdView::width() const { return estilo_.diametro > 0 ? estilo_.diametro : clawd::kCols * estilo_.unidade; }
int ClawdView::height() const { return estilo_.diametro > 0 ? estilo_.diametro : clawd::kRows * estilo_.unidade; }

ClawdView::Origem ClawdView::origem() const {
  if (estilo_.diametro <= 0) return {0, 0};
  const int u = estilo_.unidade;
  return {(estilo_.diametro - clawd::kCols * u) / 2, (estilo_.diametro - clawd::kRows * u) / 2};
}

int ClawdView::extDraw() const {
  const int u = estilo_.unidade;
  const Origem o = origem();
  const int esquerda = -(o.x + clawd::kAreaX * u);
  const int direita = o.x + (clawd::kAreaX + clawd::kAreaW) * u - width();
  const int cima = -(o.y + clawd::kAreaY * u);
  const int baixo = o.y + (clawd::kAreaY + clawd::kAreaH) * u - height();
  int ext = std::max({0, esquerda, direita, cima, baixo});
  if (estilo_.diametro > 0) ext = std::max(ext, kHaloMax + 2);
  return ext;
}

void ClawdView::setSituacao(Situacao s, uint32_t semente) {
  // A mesma Situação mantém a pose (inclusive a que setPose escolheu).
  if (s == situacao_ && semente == semente_ && conjunto_.empty() && key_ != 0) return;
  situacao_ = s;
  semente_ = semente;
  pose_ = aparencia(s).pose;
  conjunto_.clear();
  refresh(true);
}

void ClawdView::setPose(Pose pose) {
  if (pose == pose_) return;
  pose_ = pose;
  refresh(true);
}

void ClawdView::setContexto(int percent) {
  const int p = percent < 0 ? -1 : std::min(100, percent);
  if (p == contexto_) return;
  contexto_ = p;
  refresh(true);
}

void ClawdView::setConjunto(const int contagem[kSituacoes]) {
  std::vector<Situacao> cores = clawd::coresDoConjunto(contagem, 0);
  // A pose é a da Situação mais urgente que está no conjunto (dorme sem ninguém em movimento).
  Situacao s = Situacao::Parada;
  for (int i = 0; i < kSituacoes; ++i) {
    if (contagem[i] > 0) {
      s = static_cast<Situacao>(i);
      break;
    }
  }
  if (cores == conjunto_ && s == situacao_) return;
  conjunto_ = std::move(cores);
  situacao_ = s;
  pose_ = aparencia(s).pose;
  refresh(true);
}

void ClawdView::poke() {
  pokedAt_ = platform::monoMs();
  refresh(true);
}

uint32_t ClawdView::stateKey(int64_t now) const {
  const int64_t pokeAge = pokedAt_ >= 0 ? now - pokedAt_ : -1;
  uint32_t key = clawd::keyOf(clawd::frame(pose_, now, semente_, pokeAge));
  if (estilo_.diametro > 0 && contexto_ < 0) {
    const Anel anel = aparencia(situacao_).anel;
    if (anel == Anel::Gira) key = key * 31u + static_cast<uint32_t>(phase(now, kGiraMs) * 36 / 1000);
    if (anel == Anel::Halo) key = key * 31u + static_cast<uint32_t>(phase(now, kHaloMs) * kHaloMax / 1000);
  }
  return key;
}

void ClawdView::refresh(bool force) {
  if (!obj_) return;
  const int64_t now = platform::monoMs();
  const uint32_t key = stateKey(now);
  if (!force && key == key_) return;
  key_ = key;
  now_ = now;
  lv_obj_invalidate(obj_);
}

void ClawdView::tickAll(lv_timer_t*) {
  for (ClawdView* view : registry()) {
    if (view->obj_ && lv_obj_is_visible(view->obj_)) view->refresh(false);
  }
}

void ClawdView::onDraw(lv_event_t* e) {
  auto* self = static_cast<ClawdView*>(lv_event_get_user_data(e));
  self->draw(lv_event_get_layer(e));
}

void ClawdView::onExtDraw(lv_event_t* e) {
  auto* self = static_cast<ClawdView*>(lv_event_get_user_data(e));
  lv_event_set_ext_draw_size(e, self->extDraw());
}

void ClawdView::onDelete(lv_event_t* e) { static_cast<ClawdView*>(lv_event_get_user_data(e))->obj_ = nullptr; }

void ClawdView::drawAnel(lv_layer_t* layer, const lv_area_t& a) const {
  const int raio = estilo_.diametro / 2;
  const int largura = estilo_.diametro >= 44 ? 3 : 2;
  const uint32_t cor = aparencia(situacao_).cor;
  if (contexto_ >= 0) {
    // Detalhe: o anel mostra quanto do contexto já foi, a partir do topo.
    arc(layer, a, raio, largura, 0, 360, color::kAnelTrilho, LV_OPA_COVER);
    arc(layer, a, raio, largura, 270, contexto_ * 360 / 100, cor, LV_OPA_COVER);
    return;
  }
  switch (aparencia(situacao_).anel) {
    case Anel::Halo: {
      arc(layer, a, raio, largura, 0, 360, cor, LV_OPA_COVER);
      const int p = phase(now_, kHaloMs);
      arc(layer, a, raio + 1 + p * kHaloMax / 1000, 2, 0, 360, cor, static_cast<lv_opa_t>(150 * (1000 - p) / 1000));
      break;
    }
    case Anel::Gira: {
      arc(layer, a, raio, largura, 0, 360, color::kAnelTrilho, LV_OPA_COVER);
      const int giro = phase(now_, kGiraMs) * 36 / 1000 * 10;
      arc(layer, a, raio, largura, 270 + giro, 108, cor, LV_OPA_COVER);  // 30% da volta, como o conic-gradient
      break;
    }
    case Anel::Tracejado:
      for (int k = 0; k < 8; ++k) arc(layer, a, raio, largura, k * 45, 22, cor, LV_OPA_COVER);
      break;
    case Anel::Cheio:
      arc(layer, a, raio, largura, 0, 360, cor, LV_OPA_COVER);
      break;
    case Anel::Nenhum:
      break;
  }
}

void ClawdView::drawCorpo(lv_layer_t* layer, const std::vector<clawd::Rect>& rects, int ox, int oy) const {
  const int u = estilo_.unidade;
  const int px = std::max(1, u - estilo_.vao);  // o tamanho de cada pixel
  const Aparencia& ap = aparencia(situacao_);
  const bool apagada = ap.anel == Anel::Nenhum && conjunto_.empty();
  const lv_opa_t opaCorpo = apagada ? 130 : 215;

  std::vector<clawd::Rect> furos;
  for (const clawd::Rect& r : rects) {
    if (r.tinta == clawd::Tinta::Furo) furos.push_back(r);
  }

  // Brilho em volta do corpo (o drop-shadow da web), barato: um retângulo arredondado ralo atrás do tronco.
  if (u >= 2 && !apagada && conjunto_.empty()) {
    for (const clawd::Rect& r : rects) {
      if (r.tinta != clawd::Tinta::Corpo || r.peca != clawd::Peca::Tronco) continue;
      fill(layer, ox + (r.x - 4) * u, oy + (r.y - 1) * u, (r.w + 8) * u, (r.h + 2) * u, ap.corCorpo, 34, 3 * u);
    }
  }

  for (const clawd::Rect& r : rects) {
    if (r.tinta != clawd::Tinta::Corpo) continue;
    if (!conjunto_.empty() || estilo_.vao > 0) {
      // Pixel a pixel: cada célula com a sua cor (Clawd grande) ou com o vão entre elas.
      for (int j = 0; j < r.h; ++j) {
        for (int i = 0; i < r.w; ++i) {
          if (dentro(furos, r.x + i, r.y + j)) continue;
          const uint32_t c = conjunto_.empty() ? ap.corCorpo : aparencia(conjunto_[clawd::celula(r, i, j)]).corCorpo;
          fill(layer, ox + (r.x + i) * u, oy + (r.y + j) * u, px, px, c, conjunto_.empty() ? opaCorpo : LV_OPA_COVER);
        }
      }
      continue;
    }
    // Uma cor só: faixas de linhas iguais, com os olhos furados (transparentes, mostram o que está atrás).
    std::vector<std::pair<int, int>> faixa;
    int inicio = 0;
    auto pintar = [&](int fim) {
      for (const auto& [de, ate] : faixa) {
        fill(layer, ox + (r.x + de) * u, oy + (r.y + inicio) * u, (ate - de) * u, (fim - inicio) * u, ap.corCorpo, opaCorpo);
      }
    };
    for (int j = 0; j < r.h; ++j) {
      std::vector<std::pair<int, int>> linha;
      for (int i = 0; i < r.w;) {
        if (dentro(furos, r.x + i, r.y + j)) {
          ++i;
          continue;
        }
        const int de = i;
        while (i < r.w && !dentro(furos, r.x + i, r.y + j)) ++i;
        linha.emplace_back(de, i);
      }
      if (j == 0) {
        faixa = std::move(linha);
      } else if (linha != faixa) {
        pintar(j);
        faixa = std::move(linha);
        inicio = j;
      }
    }
    pintar(r.h);
  }

  for (const clawd::Rect& r : rects) {
    uint32_t c = 0;
    lv_opa_t opa = r.opa;
    switch (r.tinta) {
      case clawd::Tinta::Poeira: c = 0xFFFFFF; opa = static_cast<lv_opa_t>(r.opa * 225 / 255); break;
      case clawd::Tinta::Brilho: c = ap.corCorpo; break;
      case clawd::Tinta::Z: c = kZ; break;
      case clawd::Tinta::Coracao: c = kCoracao; break;
      case clawd::Tinta::Corpo:
      case clawd::Tinta::Furo: continue;
    }
    for (int j = 0; j < r.h; ++j) {
      for (int i = 0; i < r.w; ++i) fill(layer, ox + (r.x + i) * u, oy + (r.y + j) * u, px, px, c, opa);
    }
  }
}

void ClawdView::draw(lv_layer_t* layer) const {
  lv_area_t a;
  lv_obj_get_coords(obj_, &a);
  if (estilo_.diametro > 0) {
    // A bolha de vidro com a borda clara e o anel da Situação (ou de contexto) em volta.
    const int folga = (estilo_.diametro >= 44 ? 3 : 2) + 2;
    const int d = estilo_.diametro - 2 * folga;
    lv_draw_rect_dsc_t bolha;
    lv_draw_rect_dsc_init(&bolha);
    bolha.radius = LV_RADIUS_CIRCLE;
    bolha.bg_color = hex(color::kBolha);
    bolha.bg_opa = LV_OPA_COVER;
    bolha.border_color = hex(kBordaBolha);
    bolha.border_opa = 40;
    bolha.border_width = 1;
    const lv_area_t b{a.x1 + folga, a.y1 + folga, a.x1 + folga + d - 1, a.y1 + folga + d - 1};
    lv_draw_rect(layer, &bolha, &b);
    drawAnel(layer, a);
  }
  const int64_t pokeAge = pokedAt_ >= 0 ? now_ - pokedAt_ : -1;
  const Origem o = origem();
  drawCorpo(layer, clawd::frame(pose_, now_, semente_, pokeAge), a.x1 + o.x, a.y1 + o.y);
}

}  // namespace painel::ui
