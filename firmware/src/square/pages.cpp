#include "square/pages.h"

#include <algorithm>
#include <vector>

#include "app/format.h"
#include "app/pace.h"
#include "square/kit.h"

namespace painel::square {
namespace {

/** O Clawd grande: células de 9 px com pixels de 5 (Display.dc.html), 198 × 135 px. */
constexpr int kCoreUnit = 9;
constexpr int kCoreGap = 4;
constexpr int kCoreY = 72;
constexpr int kCountY = 214;
constexpr int kUrgentH = 64;
constexpr int kUrgentY = kPageH - kUrgentH - 14;
constexpr int kBarW = kSize - 2 * 24;

uint32_t usageColor(int percent, uint32_t base) { return percent >= kNearLimit ? color::kWaiting : base; }

lv_obj_t* centered(lv_obj_t* parent, const lv_font_t* font, uint32_t c, int y, const std::string& text = "") {
  lv_obj_t* l = label(parent, font, c, text);
  lv_obj_set_width(l, kSize - 2 * kMargin);
  lv_obj_set_style_text_align(l, LV_TEXT_ALIGN_CENTER, 0);
  lv_obj_set_pos(l, kMargin, y);
  return l;
}

/** "Aprovar, há 45s": a palavra do quadro e há quanto tempo, numa linha. */
std::string urgentLine(const Session& s, int64_t now) {
  std::string word = tileWordShort(s);
  if (!word.empty() && word.back() == '?') word.pop_back();
  const std::string ago = elapsed(s.since, now);
  return word + (ago == "agora" ? ", agora" : ", há " + ago);
}

}  // namespace

// ---------------------------------------------------------------- Visão geral

void OverviewPage::create(lv_obj_t* page, OpenSession open) {
  open_ = std::move(open);

  ClawdView::Estilo grande;
  grande.unidade = kCoreUnit;
  grande.vao = kCoreGap;
  // O Clawd fica direto na página (sem caixa em volta): o pulo, o coração e o zzz saem da área dele e uma caixa
  // os cortaria. Ele mesmo recebe o toque.
  core_ = coreClawd_.create(page, grande);
  lv_obj_align(core_, LV_ALIGN_TOP_MID, 0, kCoreY);
  lv_obj_add_flag(core_, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_remove_flag(core_, LV_OBJ_FLAG_EVENT_BUBBLE);
  lv_obj_set_ext_click_area(core_, 16);
  lv_obj_add_event_cb(core_, onCore, LV_EVENT_CLICKED, this);

  count_ = centered(page, &font_disp_32, color::kInk, kCountY, "—");
  caption_ = centered(page, &font_mono_14, color::kInkDim, kCountY + 44, "");

  urgent_ = box(page);
  lv_obj_set_size(urgent_, kSize - 2 * 16, kUrgentH);
  lv_obj_set_pos(urgent_, 16, kUrgentY);
  lv_obj_set_style_radius(urgent_, 16, 0);
  pintarVidro(urgent_, vidroDe(Situacao::Parada));
  lv_obj_set_style_bg_color(urgent_, hex(color::kTileHi), LV_STATE_PRESSED);
  lv_obj_set_style_outline_width(urgent_, 2, 0);
  lv_obj_set_style_outline_pad(urgent_, 1, 0);
  lv_obj_set_style_outline_opa(urgent_, LV_OPA_TRANSP, 0);
  lv_obj_add_event_cb(urgent_, onUrgent, LV_EVENT_CLICKED, this);
  urgentDot_ = dot(urgent_, 10, color::kIdle);
  lv_obj_align(urgentDot_, LV_ALIGN_LEFT_MID, 16, 0);
  urgentName_ = lineLabel(urgent_, &font_disp_15, color::kInk, 300);
  lv_obj_set_pos(urgentName_, 40, 12);
  urgentWord_ = lineLabel(urgent_, &font_mono_12, color::kInkDim, 300);
  lv_obj_set_pos(urgentWord_, 40, 36);
  lv_obj_t* abrir = label(urgent_, &font_mono_14, color::kInkDim, "Abrir");
  lv_obj_align(abrir, LV_ALIGN_RIGHT_MID, -16, 0);
  urgentMark_ = watchMark(urgent_, 6, color::kTile);
  lv_obj_align(urgentMark_, LV_ALIGN_TOP_RIGHT, -8, 8);
  show(urgentMark_, false);
}

void OverviewPage::onCore(lv_event_t* e) { static_cast<OverviewPage*>(lv_event_get_user_data(e))->coreClawd_.poke(); }

void OverviewPage::onUrgent(lv_event_t* e) {
  auto* self = static_cast<OverviewPage*>(lv_event_get_user_data(e));
  if (!self->urgentId_.empty()) self->open_(self->urgentId_);
}

void OverviewPage::update(const Frame& f) {
  if (!f.snap) return;
  const auto moving = inMotionOf(*f.snap);
  int counts[kSituacoes];
  countBySituation(moving, counts);
  coreClawd_.setConjunto(counts);
  if (moving.empty()) {
    setText(count_, "Tudo parado");
    setText(caption_, "");
  } else {
    setText(count_, std::to_string(moving.size()));
    setText(caption_, moving.size() == 1 ? "sessão em movimento" : "sessões em movimento");
  }

  show(urgent_, !moving.empty());
  if (moving.empty()) {
    urgentId_.clear();
    if (urgentSituacao_ == urgencia(Situacao::Esperando)) pulseOutline(urgent_, color::kWaiting, false);
    urgentSituacao_ = -1;
    return;
  }
  const Session& s = *moving.front();
  const Situacao sit = situacaoDe(s);
  const Aparencia& ap = aparencia(sit);
  urgentId_ = s.id;
  if (urgentSituacao_ != urgencia(sit)) {
    Vidro vidro = vidroDe(sit);
    vidro.borda = ap.cor;  // a mais urgente leva a borda na cor dela, como no canvas
    pintarVidro(urgent_, vidro);
    pulseOutline(urgent_, color::kWaiting, sit == Situacao::Esperando);
    lv_obj_set_style_bg_color(urgentDot_, hex(ap.cor), 0);
    lv_obj_set_style_text_color(urgentWord_, hex(ap.corTexto), 0);
    setWatchMarkBg(urgentMark_, vidro.topo);
    urgentSituacao_ = urgencia(sit);
  }
  setText(urgentName_, s.name.empty() ? s.id.substr(0, 8) : oneLine(s.name));
  setText(urgentWord_, urgentLine(s, f.now));
  show(urgentMark_, s.watched);
}

// ---------------------------------------------------------------- Uso do plano

void UsagePage::create(lv_obj_t* page) {
  title_ = centered(page, &font_mono_12, color::kInkDim, 8, "USO DO PLANO");
  lv_obj_set_style_text_letter_space(title_, 2, 0);

  lv_obj_t* bigRow = passive(page);
  lv_obj_set_size(bigRow, LV_SIZE_CONTENT, LV_SIZE_CONTENT);
  lv_obj_set_flex_flow(bigRow, LV_FLEX_FLOW_ROW);
  lv_obj_set_flex_align(bigRow, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_END, LV_FLEX_ALIGN_END);
  lv_obj_set_style_pad_column(bigRow, 2, 0);
  lv_obj_align(bigRow, LV_ALIGN_TOP_MID, 0, 30);
  big_ = label(bigRow, &font_num_96, color::kWorking, "—");
  percentSign_ = label(bigRow, &font_disp_32, color::kWorking, "%");
  lv_obj_set_style_pad_bottom(percentSign_, 18, 0);

  bar_ = bar(page, kBarW, 14);
  lv_obj_set_pos(bar_, 24, 152);
  tick_ = paceTick(bar_);
  pace_ = centered(page, &font_mono_14, color::kInk, 178);
  reset_ = centered(page, &font_mono_12, color::kInkDim, 200);

  for (int i = 0; i < kRows; ++i) {
    lv_obj_t* r = passive(page);
    row_[i] = r;
    lv_obj_set_size(r, kBarW, 46);
    lv_obj_set_pos(r, 24, 232 + i * 52);
    lv_obj_add_flag(r, LV_OBJ_FLAG_OVERFLOW_VISIBLE);
    rowName_[i] = label(r, &font_mono_12, tone::kInkSoft);
    lv_obj_set_style_text_letter_space(rowName_[i], 2, 0);
    lv_obj_align(rowName_[i], LV_ALIGN_TOP_LEFT, 0, 4);
    rowValue_[i] = label(r, &font_disp_18, color::kUnseen);
    lv_obj_align(rowValue_[i], LV_ALIGN_TOP_RIGHT, 0, 0);
    rowBar_[i] = bar(r, kBarW, 8);
    lv_obj_set_pos(rowBar_[i], 0, 30);
    rowTick_[i] = paceTick(rowBar_[i]);
    show(r, false);
  }
  footnote_ = centered(page, &font_mono_12, color::kInkDim, kPageH - 26);
}

void UsagePage::update(const Frame& f) {
  const Usage empty;
  const Usage& u = f.snap ? f.snap->usage : empty;
  const bool hasFive = u.fiveHour.known;
  const UsageWindow& primary = hasFive ? u.fiveHour : u.sevenDay;

  if (!primary.known) {
    setText(title_, "USO DO PLANO");
    setText(big_, "—");
    show(percentSign_, false);
    lv_obj_set_style_text_color(big_, hex(color::kInkDim), 0);
    setBar(bar_, 0, color::kWorking);
    placeTick(tick_, -1);
    setText(pace_, "sem dado de uso ainda");
    setText(reset_, "chega quando a status line manda");
    for (lv_obj_t* r : row_) show(r, false);
    setText(footnote_, "");
    return;
  }

  const int64_t windowMs = hasFive ? kFiveHoursMs : kWeekMs;
  const double fraction = elapsedFraction(primary, f.now, windowMs);
  const uint32_t c = usageColor(primary.percent, hasFive ? color::kWorking : color::kUnseen);
  setText(title_, hasFive ? "JANELA DE 5 H" : "SEMANA");
  setText(big_, std::to_string(primary.percent));
  show(percentSign_, true);
  lv_obj_set_style_text_color(big_, hex(c), 0);
  lv_obj_set_style_text_color(percentSign_, hex(c), 0);
  setBar(bar_, primary.percent, c);
  placeTick(tick_, fraction);
  setText(pace_, fraction >= 0 ? paceText(primary, fraction) : "");
  setText(reset_, resetText(primary.resetsAt, f.now, f.tzOffsetMin, !hasFive));

  // Embaixo: a semana (se a de cima é a de 5 h) e os limites por modelo.
  struct Line {
    std::string name;
    int percent;
    uint32_t color;
    double pace;
  };
  std::vector<Line> lines;
  const bool weekBelow = hasFive && u.sevenDay.known;
  if (weekBelow) lines.push_back({"SEMANA", u.sevenDay.percent, color::kUnseen, elapsedFraction(u.sevenDay, f.now, kWeekMs)});
  for (const ScopedUsage& s : u.scoped) lines.push_back({upper("só " + s.label), s.percent, tone::kInkSoft, -1});
  if (lines.size() > kRows) lines.resize(kRows);

  for (size_t i = 0; i < kRows; ++i) {
    const bool used = i < lines.size();
    show(row_[i], used);
    if (!used) continue;
    const Line& l = lines[i];
    const uint32_t lc = usageColor(l.percent, l.color);
    setText(rowName_[i], l.name);
    setText(rowValue_[i], std::to_string(l.percent) + "%");
    lv_obj_set_style_text_color(rowValue_[i], hex(lc), 0);
    setBar(rowBar_[i], l.percent, lc);
    placeTick(rowTick_[i], l.pace);
  }
  setText(footnote_, weekBelow ? weekPaceText(u.sevenDay, f.now, f.tzOffsetMin) : "");
}

}  // namespace painel::square
