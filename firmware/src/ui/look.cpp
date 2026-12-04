#include "ui/look.h"

#include <algorithm>

#include "app/format.h"

namespace painel::ui {

using color::kError;
using color::kUnseen;
using color::kWaiting;
using color::kWorking;

namespace {
/** Fundo de chip sem situação (parada, encerrada). */
constexpr uint32_t kChipTint = 0x121318;
}  // namespace

bool inMotion(const Session& s) {
  if (s.archived || s.stale) return false;
  return s.status == "working" || s.status == "waiting" || s.status == "error" || (s.status == "idle" && s.unseen);
}

std::vector<const Session*> inMotionOf(const Snapshot& snap) {
  std::vector<const Session*> out;
  for (const Session& s : snap.sessions) {
    if (inMotion(s)) out.push_back(&s);
  }
  return out;
}

std::vector<const Session*> shownOf(const Snapshot& snap) {
  std::vector<const Session*> out = inMotionOf(snap);
  for (const Session& s : snap.sessions) {
    if (!s.archived && s.status != "ended" && !inMotion(s)) out.push_back(&s);
  }
  return out;
}

std::string situationWord(const Session& s) {
  if (s.stale) return "sem sinal";
  if (s.status == "idle" && s.unseen) return "terminou";
  return statusWord(s.status);
}

std::string tileWordUpper(const Session& s) {
  if (s.stale) return "SEM SINAL";
  if (s.status == "idle") return s.unseen ? "TERMINOU · VER" : "PARADA";
  return upper(tileWord(s));
}

clawd::Mood moodOf(const Session& s) {
  if (s.stale) return clawd::Mood::Idle;
  if (s.status == "working") return clawd::Mood::Working;
  if (s.status == "waiting") return clawd::Mood::Waiting;
  if (s.status == "error") return clawd::Mood::Error;
  if (s.status == "idle") return s.unseen ? clawd::Mood::Unseen : clawd::Mood::Idle;
  return clawd::Mood::Ended;
}

clawd::Look clawdLookOf(const Session& s, bool withAccessory) {
  clawd::Look look;
  look.mood = moodOf(s);
  look.ground = statusColor(s);
  look.sparkle = kUnseen;
  if (withAccessory) {
    look.accessory = accessoryOf(s);
    look.accessoryColor = statusColor(s);
  }
  return look;
}

clawd::Look clawdLookOfAll(const std::vector<const Session*>& moving) {
  if (moving.empty()) {
    clawd::Look look;
    look.mood = clawd::Mood::Idle;
    look.ground = color::kIdle;
    return look;
  }
  return clawdLookOf(*moving.front(), false);  // o servidor já manda na ordem de urgência
}

uint32_t softColor(uint32_t c) {
  if (c == kWaiting) return 0xff8a9b;
  if (c == kWorking) return 0xffc86e;
  if (c == kUnseen) return 0xa3bfff;
  if (c == kError) return 0xe0a3ff;
  return c;
}

uint32_t tintColor(uint32_t c) {
  if (c == kWaiting) return 0x2a0c13;
  if (c == kWorking) return 0x241a08;
  if (c == kUnseen) return 0x0f1630;
  if (c == kError) return 0x210d2a;
  return kChipTint;
}

lv_obj_t* pill(lv_obj_t* parent, uint32_t bg) {
  lv_obj_t* p = box(parent);
  lv_obj_set_size(p, LV_SIZE_CONTENT, LV_SIZE_CONTENT);
  lv_obj_set_style_bg_color(p, hex(bg), 0);
  lv_obj_set_style_bg_opa(p, LV_OPA_COVER, 0);
  lv_obj_set_style_radius(p, LV_RADIUS_CIRCLE, 0);
  lv_obj_set_style_pad_hor(p, 12, 0);
  lv_obj_set_style_pad_ver(p, 6, 0);
  lv_obj_set_flex_flow(p, LV_FLEX_FLOW_ROW);
  lv_obj_set_flex_align(p, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER, LV_FLEX_ALIGN_CENTER);
  lv_obj_set_style_pad_column(p, 8, 0);
  return p;
}

lv_obj_t* watchMark(lv_obj_t* parent, int r, uint32_t bg) {
  const int ring = std::max(1, r / 3);
  lv_obj_t* m = box(parent);
  lv_obj_remove_flag(m, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_set_size(m, r * 2, r * 2);
  lv_obj_set_style_radius(m, LV_RADIUS_CIRCLE, 0);
  lv_obj_set_style_bg_opa(m, LV_OPA_COVER, 0);
  lv_obj_set_style_bg_color(m, hex(bg), 0);
  lv_obj_set_style_border_width(m, ring, 0);
  lv_obj_set_style_border_color(m, hex(color::kQuestion), 0);
  lv_obj_t* dot = box(m);
  lv_obj_remove_flag(dot, LV_OBJ_FLAG_CLICKABLE);
  const int d = std::max(2, (r - ring * 2) * 2);
  lv_obj_set_size(dot, d, d);
  lv_obj_set_style_radius(dot, LV_RADIUS_CIRCLE, 0);
  lv_obj_set_style_bg_opa(dot, LV_OPA_COVER, 0);
  lv_obj_set_style_bg_color(dot, hex(color::kQuestion), 0);
  lv_obj_center(dot);
  return m;
}

void setWatchMarkBg(lv_obj_t* mark, uint32_t bg) { lv_obj_set_style_bg_color(mark, hex(bg), 0); }

void setText(lv_obj_t* label, const std::string& text) {
  const char* current = lv_label_get_text(label);
  if (current && text == current) return;
  lv_label_set_text(label, text.c_str());
}

void show(lv_obj_t* obj, bool visible) {
  if (visible == !lv_obj_has_flag(obj, LV_OBJ_FLAG_HIDDEN)) return;
  if (visible) lv_obj_remove_flag(obj, LV_OBJ_FLAG_HIDDEN);
  else lv_obj_add_flag(obj, LV_OBJ_FLAG_HIDDEN);
}

namespace {
void outlineOpa(void* obj, int32_t v) { lv_obj_set_style_outline_opa(static_cast<lv_obj_t*>(obj), static_cast<lv_opa_t>(v), 0); }
}  // namespace

void pulseOutline(lv_obj_t* obj, uint32_t color, bool on) {
  lv_anim_delete(obj, outlineOpa);
  lv_obj_set_style_outline_color(obj, hex(color), 0);
  if (!on) {
    lv_obj_set_style_outline_opa(obj, LV_OPA_TRANSP, 0);
    return;
  }
  lv_anim_t a;
  lv_anim_init(&a);
  lv_anim_set_var(&a, obj);
  lv_anim_set_exec_cb(&a, outlineOpa);
  lv_anim_set_values(&a, 60, 255);
  lv_anim_set_duration(&a, 700);
  lv_anim_set_reverse_duration(&a, 700);
  lv_anim_set_repeat_count(&a, LV_ANIM_REPEAT_INFINITE);
  lv_anim_set_path_cb(&a, lv_anim_path_ease_in_out);
  lv_anim_start(&a);
}

}  // namespace painel::ui
