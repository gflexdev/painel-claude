#include "app/pace.h"

#include <algorithm>
#include <cmath>

#include "app/format.h"

namespace painel {

double elapsedFraction(const UsageWindow& w, int64_t now, int64_t windowMs) {
  if (!w.known || w.resetsAt <= now) return -1;
  const double left = static_cast<double>(w.resetsAt - now) / static_cast<double>(windowMs);
  return std::clamp(1.0 - left, 0.0, 1.0);
}

std::string paceText(const UsageWindow& w, double fraction) {
  if (fraction < 0.08) return "começou agora";
  const int projected = static_cast<int>(std::lround(w.percent / fraction));
  if (projected > 100) return "nesse ritmo acaba antes de zerar";
  return "nesse ritmo fecha em ~" + std::to_string(projected) + "%";
}

std::string resetText(int64_t resetsAt, int64_t now, int tzOffsetMin, bool week) {
  if (resetsAt <= 0) return "";
  if (resetsAt <= now) return "zera logo";
  const std::string when = week ? weekdayClock(resetsAt, tzOffsetMin) : clockText(resetsAt, tzOffsetMin);
  return "zera " + when + " · em " + elapsed(now, resetsAt);
}

std::string weekPaceText(const UsageWindow& week, int64_t now, int tzOffsetMin) {
  if (!week.known || week.resetsAt <= 0) return "";
  const double wf = elapsedFraction(week, now, kWeekMs);
  const bool onPace = wf < 0 || week.percent <= static_cast<int>(wf * 100) + 5;
  return std::string(onPace ? "semana no ritmo" : "semana acima do ritmo") + " · zera " +
         weekdayClock(week.resetsAt, tzOffsetMin);
}

}  // namespace painel
