#include "square/pages.h"

#include <algorithm>
#include <vector>

#include "app/format.h"
#include "app/pace.h"
#include "square/kit.h"

namespace painel::square {
namespace {

constexpr int kCoreUnit = 7;
constexpr int kStatGap = 8;
constexpr int kStatW = (kSize - 2 * kMargin - 3 * kStatGap) / 4;
constexpr int kStatH = 78;
constexpr int kStatY = 196;
constexpr int kUrgentY = 300;
constexpr int kUrgentH = 72;
constexpr int kBarW = kSize - 2 * 24;

uint32_t usageColor(int percent, uint32_t base) { return percent >= kNearLimit ? color::kWaiting : base; }

lv_obj_t* centered(lv_obj_t* parent, const lv_font_t* font, uint32_t c, int y, const std::string& text = "") {
  lv_obj_t* l = label(parent, font, c, text);
  lv_obj_set_width(l, kSize - 2 * kMargin);
  lv_obj_set_style_text_align(l, LV_TEXT_ALIGN_CENTER, 0);
  lv_obj_set_pos(l, kMargin, y);
  return l;
}

}  // namespace

// ---------------------------------------------------------------- Visão geral

void OverviewPage::create(lv_obj_t* page, OpenSession open) {
  open_ = std::move(open);

  core_ = box(page);
  lv_obj_set_size(core_, 21 * kCoreUnit, 15 * kCoreUnit);
  lv_obj_align(core_, LV_ALIGN_TOP_MID, 0, 12);
  lv_obj_add_flag(core_, LV_OBJ_FLAG_OVERFLOW_VISIBLE);
  lv_obj_add_event_cb(core_, onCore, LV_EVENT_CLICKED, this);
  lv_obj_t* big = coreClawd_.create(core_, kCoreUnit);
  lv_obj_set_pos(big, 0, 0);

  count_ = centered(page, &font_disp_32, color::kInk, 124, "—");
  caption_ = centered(page, &font_mono_12, color::kInkDim, 166, "em movimento");

  const char* words[4] = {"esperando", "rodando", "para ver", "erro"};
  for (int i = 0; i < 4; ++i) {
    lv_obj_t* b = passive(page);
    statBox_[i] = b;
    lv_obj_set_size(b, kStatW, kStatH);
    lv_obj_set_pos(b, kMargin + i * (kStatW + kStatGap), kStatY);
    lv_obj_set_style_radius(b, 10, 0);
    lv_obj_set_style_bg_opa(b, LV_OPA_COVER, 0);
    lv_obj_set_style_bg_color(b, hex(tone::kBox), 0);
    lv_obj_set_style_border_width(b, 1, 0);
    lv_obj_set_style_border_color(b, hex(tone::kBoxLine), 0);
    lv_obj_set_flex_flow(b, LV_FLEX_FLOW_COLUMN);
    lv_obj_set_flex_align(b, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);
    lv_obj_set_style_pad_row(b, 2, 0);
    statN_[i] = label(b, &font_disp_32, color::kInkFaint, "0");
    statWord_[i] = label(b, &font_mono_12, color::kInkDim, words[i]);
  }

  urgentTitle_ = label(page, &font_mono_12, color::kInkDim, "MAIS URGENTE");
  lv_obj_set_style_text_letter_space(urgentTitle_, 2, 0);
  lv_obj_set_pos(urgentTitle_, kMargin + 4, kUrgentY - 22);

  urgent_ = box(page);
  lv_obj_set_size(urgent_, kSize - 2 * kMargin, kUrgentH);
  lv_obj_set_pos(urgent_, kMargin, kUrgentY);
  lv_obj_set_style_radius(urgent_, 12, 0);
  lv_obj_set_style_bg_opa(urgent_, LV_OPA_COVER, 0);
  lv_obj_set_style_bg_color(urgent_, hex(color::kTile), 0);
  lv_obj_set_style_bg_color(urgent_, hex(color::kTileHi), LV_STATE_PRESSED);
  lv_obj_set_style_border_side(urgent_, LV_BORDER_SIDE_LEFT, 0);
  lv_obj_set_style_border_width(urgent_, 4, 0);
  lv_obj_set_style_outline_width(urgent_, 2, 0);
  lv_obj_set_style_outline_pad(urgent_, -2, 0);
  lv_obj_set_style_outline_opa(urgent_, LV_OPA_TRANSP, 0);
  lv_obj_add_event_cb(urgent_, onUrgent, LV_EVENT_CLICKED, this);
  lv_obj_t* uc = urgentClawd_.create(urgent_, 3);
  lv_obj_align(uc, LV_ALIGN_LEFT_MID, 8, 0);
  urgentName_ = lineLabel(urgent_, &font_disp_18, color::kInk, 260);
  lv_obj_set_pos(urgentName_, 84, 12);
  urgentWord_ = lineLabel(urgent_, &font_mono_12, color::kInkDim, 260);
  lv_obj_set_style_text_letter_space(urgentWord_, 1, 0);
  lv_obj_set_pos(urgentWord_, 84, 40);
  urgentTime_ = label(urgent_, &font_mono_12, color::kInkDim);
  lv_obj_align(urgentTime_, LV_ALIGN_RIGHT_MID, -14, 0);
  urgentMark_ = watchMark(urgent_, 7, color::kTile);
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
  coreClawd_.setLook(clawdLookOfAll(moving));
  setText(count_, std::to_string(moving.size()));
  setText(caption_, moving.empty() ? "tudo parado" : moving.size() == 1 ? "sessão em movimento" : "sessões em movimento");

  int counts[4] = {0, 0, 0, 0};
  for (const Session* s : moving) {
    if (s->status == "waiting") ++counts[0];
    else if (s->status == "working") ++counts[1];
    else if (s->status == "idle") ++counts[2];
    else if (s->status == "error") ++counts[3];
  }
  const uint32_t colors[4] = {color::kWaiting, color::kWorking, color::kUnseen, color::kError};
  for (int i = 0; i < 4; ++i) {
    const bool any = counts[i] > 0;
    setText(statN_[i], std::to_string(counts[i]));
    lv_obj_set_style_text_color(statN_[i], hex(any ? colors[i] : color::kInkFaint), 0);
    lv_obj_set_style_bg_color(statBox_[i], hex(any ? tintColor(colors[i]) : tone::kBox), 0);
    lv_obj_set_style_border_color(statBox_[i], hex(any ? colors[i] : tone::kBoxLine), 0);
  }

  show(urgentTitle_, !moving.empty());
  show(urgent_, !moving.empty());
  if (moving.empty()) {
    urgentId_.clear();
    if (urgentPulsing_) pulseOutline(urgent_, color::kWaiting, false);
    urgentPulsing_ = false;
    return;
  }
  const Session& s = *moving.front();
  const uint32_t c = statusColor(s);
  const bool waiting = s.status == "waiting";
  urgentId_ = s.id;
  lv_obj_set_style_border_color(urgent_, hex(c), 0);
  lv_obj_set_style_bg_color(urgent_, hex(waiting ? tintColor(c) : color::kTile), 0);
  if (waiting != urgentPulsing_) pulseOutline(urgent_, color::kWaiting, waiting);
  urgentPulsing_ = waiting;
  urgentClawd_.setLook(clawdLookOf(s, true));
  setText(urgentName_, s.name.empty() ? s.id.substr(0, 8) : oneLine(s.name));
  setText(urgentWord_, tileWordUpper(s));
  lv_obj_set_style_text_color(urgentWord_, hex(softColor(c)), 0);
  setText(urgentTime_, elapsed(s.since, f.now));
  setWatchMarkBg(urgentMark_, waiting ? tintColor(c) : color::kTile);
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
