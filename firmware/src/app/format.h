// Textos e cálculos compartilhados pela grade e pelo detalhe (porte de public/format.js).
#pragma once

#include <cstdint>
#include <string>

#include "app/model.h"

namespace painel {

/** "rodando", "esperando você"… */
const char* statusWord(const std::string& status);
/** "lendo", "editando"… (vazio se não conhecer) */
const char* activityWord(const std::string& activity);
/** A atividade em até 12 letras (quadro Textos): "rodando comando" vira "rodando", "usando conector", "conector". */
const char* activityWordShort(const std::string& activity);
/** Rótulo do tile, até 12 letras: "aprovar?", "responder", "ver plano", "terminou", "2º plano", "editando"… */
std::string tileWord(const Session& session);
/** "agora", "42s", "3 min", "2 h 05", "3 d" */
std::string elapsed(int64_t since, int64_t now);
/** 84213 → "84k"; 1250000 → "1,3M" */
std::string tokens(int64_t count);
/** Hora local "HH:MM" a partir de epoch em ms e do fuso em minutos. */
std::string clockText(int64_t epochMs, int tzOffsetMin);
/** Dia da semana e hora local, "qui 21:00". */
std::string weekdayClock(int64_t epochMs, int tzOffsetMin);
/** Tira quebras de linha (para linhas únicas). */
std::string oneLine(const std::string& text);
/**
 * Até `maxBytes`: o começo, " … " e o fim (o fim de um comando também roda quando você aprova). Corta só entre
 * letras UTF-8.
 */
std::string headTail(const std::string& text, size_t maxBytes);

}  // namespace painel
