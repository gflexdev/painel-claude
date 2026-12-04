#include "round/look.h"

namespace painel::round {

lv_obj_t* makeArc(lv_obj_t* parent, int diameter, int width, uint32_t color, bool rounded) {
  lv_obj_t* arc = lv_arc_create(parent);
  lv_obj_set_size(arc, diameter, diameter);
  lv_obj_set_pos(arc, kCenter - diameter / 2, kCenter - diameter / 2);
  lv_obj_remove_style(arc, nullptr, LV_PART_KNOB);
  lv_obj_remove_flag(arc, LV_OBJ_FLAG_CLICKABLE);
  lv_obj_set_style_pad_all(arc, 0, 0);
  lv_obj_set_style_bg_opa(arc, LV_OPA_TRANSP, 0);
  lv_obj_set_style_arc_opa(arc, LV_OPA_TRANSP, LV_PART_MAIN);
  lv_obj_set_style_arc_width(arc, width, LV_PART_MAIN);
  lv_obj_set_style_arc_width(arc, width, LV_PART_INDICATOR);
  lv_obj_set_style_arc_color(arc, ui::hex(color), LV_PART_INDICATOR);
  lv_obj_set_style_arc_rounded(arc, rounded, LV_PART_MAIN);
  lv_obj_set_style_arc_rounded(arc, rounded, LV_PART_INDICATOR);
  lv_arc_set_bg_angles(arc, 0, 360);
  lv_arc_set_rotation(arc, 270);  // 0° no topo, sentido horário
  lv_arc_set_angles(arc, 0, 0);
  return arc;
}

lv_obj_t* centeredLabel(lv_obj_t* parent, const lv_font_t* font, uint32_t color, int y, int w,
                        const std::string& text) {
  lv_obj_t* l = ui::label(parent, font, color, text);
  lv_obj_set_width(l, w);
  lv_obj_set_style_text_align(l, LV_TEXT_ALIGN_CENTER, 0);
  lv_obj_set_pos(l, kCenter - w / 2, y);
  return l;
}

}  // namespace painel::round
