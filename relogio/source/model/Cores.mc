import Toybox.Lang;

// Cores do Clawdboard (public/tokens.css e public/aparencia.js) levadas ao relógio. O céu do painel vira preto
// puro: no AMOLED o pixel preto fica apagado, gasta menos bateria e só os astros acendem.
module Cores {
    const PRETO = 0x000000;
    const TRILHA = 0x1A1C34;
    const CHIP = 0x14152A;
    const LINHA = 0x14152A;
    const CAIXA = 0x11132A;
    const CAIXA_BORDA = 0x2A2D4A;
    const PONTO = 0x3A3D5C;
    const ORBITA = 0x2A2D4A;
    const NUCLEO = 0x11132A;
    const TILE_ALTO = 0x22254A;

    const TINTA = 0xEDEBFA;
    const TINTA_SUAVE = 0xC8C6E4;
    const TINTA_APAGADA = 0x9C9BBC;
    const TINTA_FRACA = 0x5E6280;
    const TINTA_AGORA = 0xDCDAF2;

    // As seis Situações (SITUACOES de aparencia.js; os --cb-* de tokens.css batem com estas).
    const ESPERANDO = 0xFF6B7A;
    const ERRO = 0xE070FF;
    const TERMINOU = 0x7FB2FF;
    const RODANDO = 0xFFC24D;
    const PARADA = 0x5BD6A0;
    const ENCERRADA = 0x5E6280;
    const ENCERRADA_CORPO = 0x7A7E9E;
    const PERGUNTA = 0x5FE0D0;
    const SELO_TINTA = 0x1A0508;

    const PERTO_DO_LIMITE = 90;

    // Mais clara, para texto pequeno sobre preto (corTexto de aparencia.js).
    function suave(cor as Number) as Number {
        if (cor == ESPERANDO) {
            return 0xFF8A96;
        }
        if (cor == TERMINOU) {
            return 0x9FC2FF;
        }
        if (cor == ERRO) {
            return 0xE9A0FF;
        }
        if (cor == PARADA) {
            return 0x7FE0B5;
        }
        if (cor == ENCERRADA) {
            return 0x9C9FBF;
        }
        return cor;
    }

    // Fundo escuro tingido da Situação (chip, linha de quem espera você).
    function tingida(cor as Number) as Number {
        if (cor == ESPERANDO) {
            return 0x2A1020;
        }
        if (cor == RODANDO) {
            return 0x2A2010;
        }
        if (cor == TERMINOU) {
            return 0x13203A;
        }
        if (cor == ERRO) {
            return 0x26122E;
        }
        if (cor == PARADA) {
            return 0x0F2A20;
        }
        return CHIP;
    }

    // Uso do plano: perto do limite fica vermelho.
    function doUso(percent as Number, base as Number) as Number {
        return percent >= PERTO_DO_LIMITE ? ESPERANDO : base;
    }

    // `cor` com opacidade `opa` (0–255) sobre `fundo`. Os fundos são quase pretos, então dá o mesmo que o alfa.
    function misturar(cor as Number, fundo as Number, opa as Number) as Number {
        if (opa >= 255) {
            return cor;
        }
        if (opa <= 0) {
            return fundo;
        }
        var r = mistura((cor >> 16) & 0xFF, (fundo >> 16) & 0xFF, opa);
        var g = mistura((cor >> 8) & 0xFF, (fundo >> 8) & 0xFF, opa);
        var b = mistura(cor & 0xFF, fundo & 0xFF, opa);
        return (r << 16) | (g << 8) | b;
    }

    function mistura(a as Number, b as Number, opa as Number) as Number {
        return (a * opa + b * (255 - opa)) / 255;
    }
}
