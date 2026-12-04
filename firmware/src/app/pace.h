// Textos do Uso do plano, sem LVGL: quanto da janela já passou, o ritmo e quando zera. Comum às duas telas.
#pragma once

#include <cstdint>
#include <string>

#include "app/model.h"

namespace painel {

constexpr int64_t kFiveHoursMs = 5LL * 3600 * 1000;
constexpr int64_t kWeekMs = 7LL * 24 * 3600 * 1000;
/** A partir daqui o uso fica na cor de alerta. */
constexpr int kNearLimit = 90;

/** Quanto da janela já passou (0–1), ou -1 se não dá para saber. */
double elapsedFraction(const UsageWindow& w, int64_t now, int64_t windowMs);
/** "nesse ritmo fecha em ~84%", como a barra de uso da web. */
std::string paceText(const UsageWindow& w, double fraction);
/** "zera 14:00 · em 2 h" (ou o dia da semana, para a janela de 7 dias). */
std::string resetText(int64_t resetsAt, int64_t now, int tzOffsetMin, bool week);
/** "semana no ritmo · zera sex 14:00" ou "semana acima do ritmo · …"; vazio sem dado. */
std::string weekPaceText(const UsageWindow& week, int64_t now, int tzOffsetMin);

}  // namespace painel
