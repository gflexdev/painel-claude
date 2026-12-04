// Testes dos textos do Uso do plano (comuns ao mostrador redondo e à tela quadrada): quanto da janela passou,
// o ritmo, quando zera e se a semana está no ritmo. Rodam no Mac, sem placa nem LVGL: pio test -e test
#include <unity.h>

#include <string>

#include "app/pace.h"

using namespace painel;

namespace {

constexpr int64_t kNow = 1000000000000LL;  // 9/9/2001 01:46:40 UTC
constexpr int64_t kHourMs = 3600LL * 1000;
constexpr int kTz = -180;

UsageWindow windowOf(int percent, int64_t resetsAt) {
  UsageWindow w;
  w.known = true;
  w.percent = percent;
  w.resetsAt = resetsAt;
  return w;
}

bool contains(const std::string& text, const std::string& part) { return text.find(part) != std::string::npos; }

}  // namespace

void setUp() {}
void tearDown() {}

void test_fraction_is_unknown_without_data_or_after_reset() {
  TEST_ASSERT_TRUE(elapsedFraction(UsageWindow{}, kNow, kFiveHoursMs) < 0);
  TEST_ASSERT_TRUE(elapsedFraction(windowOf(10, kNow - 1), kNow, kFiveHoursMs) < 0);
}

void test_fraction_counts_what_already_passed() {
  // Faltam 2 h de 5 h: passaram 60%.
  const double f = elapsedFraction(windowOf(30, kNow + 2 * kHourMs), kNow, kFiveHoursMs);
  TEST_ASSERT_TRUE(f > 0.599 && f < 0.601);
}

void test_pace_projects_the_end_of_the_window() {
  TEST_ASSERT_EQUAL_STRING("começou agora", paceText(windowOf(5, 0), 0.05).c_str());
  TEST_ASSERT_EQUAL_STRING("nesse ritmo fecha em ~50%", paceText(windowOf(30, 0), 0.6).c_str());
  TEST_ASSERT_EQUAL_STRING("nesse ritmo acaba antes de zerar", paceText(windowOf(80, 0), 0.5).c_str());
}

void test_reset_says_when_and_how_long() {
  TEST_ASSERT_EQUAL_STRING("", resetText(0, kNow, kTz, false).c_str());
  TEST_ASSERT_EQUAL_STRING("zera logo", resetText(kNow, kNow, kTz, false).c_str());
  const std::string five = resetText(kNow + 2 * kHourMs, kNow, kTz, false);
  TEST_ASSERT_TRUE_MESSAGE(contains(five, "zera ") && contains(five, " · em 2 h 00"), five.c_str());
  const std::string week = resetText(kNow + 50 * kHourMs, kNow, kTz, true);
  TEST_ASSERT_TRUE_MESSAGE(contains(week, "zera ter 00:46"), week.c_str());  // sáb 22:46 + 50 h = ter 00:46
}

void test_week_pace_compares_use_with_time() {
  TEST_ASSERT_EQUAL_STRING("", weekPaceText(UsageWindow{}, kNow, kTz).c_str());
  // Metade da semana passou: 40% está no ritmo, 70% está acima.
  const int64_t half = kNow + kWeekMs / 2;
  TEST_ASSERT_TRUE(contains(weekPaceText(windowOf(40, half), kNow, kTz), "semana no ritmo · zera "));
  TEST_ASSERT_TRUE(contains(weekPaceText(windowOf(70, half), kNow, kTz), "semana acima do ritmo · zera "));
}

int main(int, char**) {
  UNITY_BEGIN();
  RUN_TEST(test_fraction_is_unknown_without_data_or_after_reset);
  RUN_TEST(test_fraction_counts_what_already_passed);
  RUN_TEST(test_pace_projects_the_end_of_the_window);
  RUN_TEST(test_reset_says_when_and_how_long);
  RUN_TEST(test_week_pace_compares_use_with_time);
  return UNITY_END();
}
