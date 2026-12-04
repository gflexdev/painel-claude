#!/usr/bin/env python3
# PROTÓTIPO DESCARTÁVEL (issue #64): gera sprites de mentira do Clawd de estrelas para medir a memória do
# Forerunner 165. Seis situações x quatro quadros, em dois tamanhos e dois formatos. Só stdlib (PNG à mão).
#
# Uso: python3 relogio/prototipo/gerar-sprites.py
# Gera relogio/prototipo/<variante>/ com os PNG, drawables.xml e strings.xml (o nome da variante).
import struct
import zlib
from pathlib import Path

AQUI = Path(__file__).resolve().parent

# Cores das situações (docs/redesign/plano.md).
SITUACOES = [
    ("esperando", 0xFF6B7A),
    ("rodando", 0xFFC24D),
    ("terminou", 0x7FB2FF),
    ("erro", 0xE070FF),
    ("parada", 0x5BD6A0),
    ("encerrada", 0x5E6280),
]

# Silhueta do Clawd em células (o path do Relogio.dc.html, viewBox 22 x 15), com os olhos vazados.
RETANGULOS = [(3, 2, 16, 9), (0, 5, 3, 3), (19, 5, 3, 3)]
PERNAS = [(4, 11, 2, 4), (7, 11, 2, 4), (13, 11, 2, 4), (16, 11, 2, 4)]
OLHOS = [(6, 4, 2, 2), (14, 4, 2, 2)]
COLUNAS, LINHAS = 24, 18  # área do sprite em células: 1 de folga dos lados, 3 em cima para o pulo
X0, Y0 = 1, 3

# Variante: (pasta, px por célula, com paleta?)
VARIANTES = [
    ("g-cor", 4, False),     # 96 x 72, Clawd grande da Visão geral (o 80 x 58 do desenho)
    ("g-paleta", 4, True),
    ("p-cor", 2, False),     # 48 x 36, Clawd do detalhe (o 48 x 35 do desenho)
    ("p-paleta", 2, True),
]


def misturar(cor, fator):
    r, g, b = (cor >> 16) & 255, (cor >> 8) & 255, cor & 255
    return (int(r * fator), int(g * fator), int(b * fator))


def mascara(dx, dy, pernas_levantadas):
    celulas = set()
    for i, (x, y, w, h) in enumerate(RETANGULOS + PERNAS):
        sobe = 1 if i >= len(RETANGULOS) and (i - len(RETANGULOS)) % 2 == pernas_levantadas else 0
        for cx in range(x, x + w):
            for cy in range(y, y + h - sobe):
                celulas.add((cx + dx, cy + dy))
    for x, y, w, h in OLHOS:
        for cx in range(x, x + w):
            for cy in range(y, y + h):
                celulas.discard((cx + dx, cy + dy))
    return celulas


def movimento(nome, quadro):
    """(dx, dy, pernas levantadas) de cada quadro, um jeito de se mexer por situação (de mentira)."""
    if nome == "esperando":
        return 0, [0, -1, -2, -1][quadro], -1
    if nome == "rodando":
        return 0, 0, quadro % 2
    if nome == "terminou":
        return 0, [0, -1, 0, -1][quadro], -1
    if nome == "erro":
        return [0, -1, 1, 0][quadro], 0, -1
    return 0, 0, -1


def pixels(nome, cor, u, quadro):
    corpo = misturar(cor, 0.5)
    brilho = misturar(cor, 0.22)
    poeira = (0xFF, 0xFF, 0xFF)
    poeira_fraca = tuple(min(255, int(c * 0.4 + 255 * 0.6)) for c in corpo)
    dx, dy, pernas = movimento(nome, quadro)
    celulas = {(x + X0, y + Y0) for x, y in mascara(dx, dy, pernas)}
    halo = {(x + ox, y + oy) for x, y in celulas for ox in (-1, 0, 1) for oy in (-1, 0, 1)} - celulas
    w, h = COLUNAS * u, LINHAS * u
    img = [[(0, 0, 0, 0)] * w for _ in range(h)]
    semente = 7 + quadro * 31 + len(nome)
    for py in range(h):
        for px in range(w):
            celula = (px // u, py // u)
            if celula in celulas:
                semente = (semente * 1103515245 + 12345) & 0x7FFFFFFF
                sorte = semente % 100
                rgb = poeira if sorte < 8 else poeira_fraca if sorte < 20 else corpo
                img[py][px] = rgb + (255,)
            elif celula in halo:
                img[py][px] = brilho + (255,)
    cores = [corpo, brilho, poeira, poeira_fraca]
    return img, cores


def png(caminho, img):
    h, w = len(img), len(img[0])
    cru = b"".join(b"\x00" + bytes(c for px in linha for c in px) for linha in img)

    def bloco(tipo, dados):
        return struct.pack(">I", len(dados)) + tipo + dados + struct.pack(">I", zlib.crc32(tipo + dados) & 0xFFFFFFFF)

    caminho.write_bytes(b"\x89PNG\r\n\x1a\n" + bloco(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
                        + bloco(b"IDAT", zlib.compress(cru, 9)) + bloco(b"IEND", b""))


def main():
    for pasta, u, com_paleta in VARIANTES:
        destino = AQUI / pasta
        destino.mkdir(exist_ok=True)
        linhas = ["<!-- PROTÓTIPO DESCARTÁVEL (#64). Gerado por relogio/prototipo/gerar-sprites.py. -->", "<drawables>"]
        for s, (nome, cor) in enumerate(SITUACOES):
            for q in range(4):
                img, cores = pixels(nome, cor, u, q)
                arquivo = f"s{s}q{q}.png"
                png(destino / arquivo, img)
                if com_paleta:
                    paleta = "".join(f"<color>{r:02X}{g:02X}{b:02X}</color>" for r, g, b in cores)
                    linhas.append(f'    <bitmap id="S{s}Q{q}" filename="{arquivo}" dithering="none">'
                                  f"<palette>{paleta}</palette></bitmap>")
                else:
                    linhas.append(f'    <bitmap id="S{s}Q{q}" filename="{arquivo}" automaticPalette="false"/>')
        linhas.append("</drawables>")
        (destino / "drawables.xml").write_text("\n".join(linhas) + "\n")
        (destino / "strings.xml").write_text(
            f'<strings>\n    <string id="ProtoVariante">{pasta}</string>\n</strings>\n')
        print(f"{pasta}: 24 sprites de {COLUNAS * u} x {LINHAS * u}")


if __name__ == "__main__":
    main()
