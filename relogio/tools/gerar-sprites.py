#!/usr/bin/env python3
# Gera os sprites do Clawd de estrelas do relógio: seis Situações x quatro quadros, 96 x 72 px (4 px por célula
# da grade 22 x 15 do Clawd, com folga para o pulo, o brilho e os efeitos). Só stdlib (PNG à mão).
#
# Uso: python3 relogio/tools/gerar-sprites.py
# Grava relogio/resources/sprites/<situacao>-<quadro>.png e sprites.xml. Rode de novo depois de mudar uma cor
# (public/aparencia.js) ou uma pose, e faça commit dos PNG.
#
# Por que assim (issue #64): paleta explícita de 4 cores + transparente e dithering="none" ocupam ~86 KB no pool
# gráfico do 165, e o brilho vai assado sobre o preto porque a paleta não tem alfa parcial. Os quadros copiam as
# poses de public/clawd-estrelas.css (acena, anda, comemora, treme, dorme, apagada); Sprites.quadro (Monkey C)
# escolhe qual mostrar a cada instante.
import math
import struct
import zlib
from pathlib import Path

DESTINO = Path(__file__).resolve().parent.parent / "resources" / "sprites"

# SITUACOES de public/aparencia.js: (nome, cor do corpo). A ordem é a de urgência, a mesma de Situacao.mc.
SITUACOES = [
    ("esperando", 0xFF6B7A),
    ("erro", 0xE070FF),
    ("terminou", 0x7FB2FF),
    ("rodando", 0xFFC24D),
    ("parada", 0x5BD6A0),
    ("encerrada", 0x7A7E9E),
]

U = 4                      # px por célula
COLUNAS, LINHAS = 24, 18   # área do sprite em células
X0, Y0 = 1, 3              # onde cai a célula (0, 0) do Clawd: 1 de folga dos lados, 3 em cima para o pulo
BRILHO_CHEIO = 2.2         # px de brilho cheio em volta do corpo (o drop-shadow de 2 px da web)
BRILHO_PX = 5.2            # até onde vai o brilho ralo (o de 6 px), em xadrez: sem alfa, é assim que ele esmaece

# PECAS e OLHOS de public/clawd-estrelas.js, em células [x, y, largura, altura].
CORPO = [(3, 2, 16, 9)]
BRACO_E = [(0, 5, 3, 3)]
BRACO_D = [(19, 5, 3, 3)]
PERNAS_A = [(4, 11, 2, 4), (16, 11, 2, 4)]
PERNAS_B = [(7, 11, 2, 4), (13, 11, 2, 4)]
OLHOS = {
    "abertos": [(6, 4, 2, 2), (14, 4, 2, 2)],
    "fechados": [(6, 5, 2, 1), (14, 5, 2, 1)],
    "felizes": [(5, 5, 1, 1), (6, 4, 2, 1), (8, 5, 1, 1), (13, 5, 1, 1), (14, 4, 2, 1), (16, 5, 1, 1)],
    "x": [(5, 4, 1, 1), (7, 4, 1, 1), (6, 5, 1, 1), (5, 6, 1, 1), (7, 6, 1, 1),
          (14, 4, 1, 1), (16, 4, 1, 1), (15, 5, 1, 1), (14, 6, 1, 1), (16, 6, 1, 1)],
}
# EFEITOS, em desenho de pixel (células). Os zzz ficam um pouco mais perto do que na web para caber nos 24 x 18.
BRILHINHO = [".#.", "###", ".#."]
Z_GRANDE = ["###", "..#", ".#.", "#..", "###"]
Z_PEQUENO = ["##.", ".#.", ".##"]


def pose(nome, q):
    """O quadro q (0-3) de cada Situação: deslocamentos das peças, cara e efeitos.

    Chaves: y (tudo), cima_x/cima_y (corpo e braços), pernas_x, braco_e/braco_d (y), pernas_a/pernas_b (y),
    olhos, efeitos [(desenho, x, y, tinta da paleta)], brilho (com brilho em volta), poeira ('forte'|'fraca'),
    soltos [(x, y)] (pontos que se soltam da encerrada).
    """
    p = dict(y=0, cima_x=0, cima_y=0, pernas_x=0, braco_e=0, braco_d=0, pernas_a=0, pernas_b=0,
             olhos="abertos", efeitos=[], brilho=True, poeira="forte", soltos=[])
    if nome == "esperando":
        # acena: pulinho (0, -2, -3) e o braço direito acenando (-1 / -3).
        p["y"] = [0, 0, -2, -3][q]
        p["braco_d"] = [-1, -3, -1, -3][q]
    elif nome == "rodando":
        # anda: uma dupla de pernas sobe enquanto a outra desce; os bracinhos digitam.
        p["pernas_a"] = -1 if q < 2 else 0
        p["pernas_b"] = 0 if q < 2 else -1
        p["braco_e"] = -1 if q % 2 == 0 else 0
        p["braco_d"] = 0 if q % 2 == 0 else -1
        p["poeira"] = "forte" if q % 2 == 0 else "fraca"
    elif nome == "terminou":
        # comemora: olhos felizes, braços para cima, pulinho duplo e os brilhos piscando um de cada vez.
        p["olhos"] = "felizes"
        p["braco_e"] = p["braco_d"] = -2
        p["y"] = 0 if q < 2 else -2
        # O aceso é a poeira; o apagado, a cor do brilho (o 25% da web).
        e, d = ("poeira", "brilho") if q % 2 == 0 else ("brilho", "poeira")
        p["efeitos"] = [(BRILHINHO, -1, -1, e), (BRILHINHO, 20, -2, d)]
    elif nome == "erro":
        # treme: olhos em x, braços caídos e o corpo escorregando para os lados (glitch).
        p["olhos"] = "x"
        p["braco_e"] = p["braco_d"] = 1
        p["cima_x"], p["pernas_x"] = [(0, 0), (-1, 1), (1, -1), (-1, -1)][q]
    elif nome == "parada":
        # dorme: olhos fechados, respira (o corpo desce 1) e solta zzz.
        p["olhos"] = "fechados"
        p["cima_y"] = 0 if q < 2 else 1
        p["efeitos"] = [
            [(Z_PEQUENO, 16, -1, "fraca")],
            [(Z_GRANDE, 17, -3, "fraca")],
            [(Z_GRANDE, 19, -3, "fraca"), (Z_PEQUENO, 15, -1, "fraca")],
            [(Z_PEQUENO, 20, -2, "fraca")],
        ][q]
    else:
        # apagada: olhos fechados, quieta, sem brilho; uns pontos se soltam devagar.
        p["olhos"] = "fechados"
        p["brilho"] = False
        p["poeira"] = "fraca"
        p["soltos"] = [(2 + q % 2, 1 - q), (19 - q % 2, 2 - q), (11, -1 - q % 2)]
    return p


def mistura(cor, fundo, opa):
    return tuple(round(c * opa + f * (1 - opa)) for c, f in zip(cor, fundo))


def rgb(cor):
    return ((cor >> 16) & 255, (cor >> 8) & 255, cor & 255)


def paleta(nome, cor):
    """corpo (50% da cor), brilho (assado sobre o preto), poeira (branca a 90%) e poeira fraca (branca a 60%)."""
    preto = (0, 0, 0)
    base = rgb(cor)
    corpo = mistura(base, preto, 0.5 if nome != "encerrada" else 0.38)
    brilho = mistura(base, preto, 0.3)
    branco = (255, 255, 255)
    return {
        "corpo": corpo,
        "brilho": brilho,
        "poeira": mistura(branco, corpo, 0.9 if nome != "encerrada" else 0.5),
        "fraca": mistura(branco, corpo, 0.6 if nome != "encerrada" else 0.3),
    }


def pecas(p):
    """Cada peça como (retângulos, dx, dy, com olhos?), em células do Clawd."""
    y, cx, cy = p["y"], p["cima_x"], p["cima_y"]
    return [
        (PERNAS_A, p["pernas_x"], y + p["pernas_a"], False),
        (PERNAS_B, p["pernas_x"], y + p["pernas_b"], False),
        (BRACO_E, cx, y + cy + p["braco_e"], False),
        (BRACO_D, cx, y + cy + p["braco_d"], False),
        (CORPO, cx, y + cy, True),
    ]


def dentro(rects, x, y):
    return any(rx <= x < rx + rw and ry <= y < ry + rh for rx, ry, rw, rh in rects)


def poeira(lx, ly):
    """O padrão de pontos da web (#clawd-poeira, 2,2 células): 'forte', 'fraca' ou None no ponto (lx, ly)."""
    px, py = lx % 2.2, ly % 2.2
    if math.hypot(px - 0.6, py - 0.7) <= 0.42:
        return "forte"
    if math.hypot(px - 1.7, py - 1.6) <= 0.28:
        return "fraca"
    return None


def quadro(nome, q):
    p = pose(nome, q)
    w, h = COLUNAS * U, LINHAS * U
    img = [[None] * w for _ in range(h)]
    corpo = [[False] * w for _ in range(h)]
    for py in range(h):
        for px in range(w):
            # Centro do pixel em células do Clawd.
            ux, uy = (px + 0.5) / U - X0, (py + 0.5) / U - Y0
            for rects, dx, dy, com_olhos in pecas(p):
                lx, ly = ux - dx, uy - dy
                if not dentro(rects, lx, ly):
                    continue
                if com_olhos and dentro(OLHOS[p["olhos"]], lx, ly):
                    break  # furo do olho: fica transparente
                corpo[py][px] = True
                ponto = poeira(lx, ly)
                if ponto == "forte":
                    ponto = "poeira" if p["poeira"] == "forte" else "fraca"
                img[py][px] = ponto or "corpo"
                break
    if p["brilho"]:
        alcance = math.ceil(BRILHO_PX)
        for py in range(h):
            for px in range(w):
                if img[py][px] is not None:
                    continue
                distancia = min(
                    (math.hypot(ox, oy)
                     for oy in range(-alcance, alcance + 1) for ox in range(-alcance, alcance + 1)
                     if 0 <= py + oy < h and 0 <= px + ox < w and corpo[py + oy][px + ox]),
                    default=99,
                )
                cheio = distancia <= BRILHO_CHEIO
                ralo = distancia <= BRILHO_PX and (px + py) % 2 == 0
                # Os furos dos olhos ficam escuros, para a cara ler.
                ux, uy = (px + 0.5) / U - X0, (py + 0.5) / U - Y0
                if (cheio or ralo) and not furo(p, ux, uy):
                    img[py][px] = "brilho"
    for desenho, ex, ey, tinta in p["efeitos"]:
        for dy, linha in enumerate(desenho):
            for dx, ch in enumerate(linha):
                if ch == "#":
                    pintar(img, ex + dx, ey + dy, tinta)
    for sx, sy in p["soltos"]:
        x0, y0 = int((sx + X0) * U) + 1, int((sy + Y0) * U) + 1
        for yy in range(y0, y0 + 2):
            for xx in range(x0, x0 + 2):
                if 0 <= yy < h and 0 <= xx < w:
                    img[yy][xx] = "fraca"
    return img


def furo(p, ux, uy):
    dx, dy = p["cima_x"], p["y"] + p["cima_y"]
    return dentro(OLHOS[p["olhos"]], ux - dx, uy - dy) and dentro(CORPO, ux - dx, uy - dy)


def pintar(img, cx, cy, tinta):
    """Uma célula de efeito (coordenadas do Clawd), se cair dentro do sprite."""
    for py in range((cy + Y0) * U, (cy + Y0 + 1) * U):
        for px in range((cx + X0) * U, (cx + X0 + 1) * U):
            if 0 <= py < len(img) and 0 <= px < len(img[0]):
                img[py][px] = tinta


def png(caminho, img, cores):
    h, w = len(img), len(img[0])
    linhas = []
    for linha in img:
        bytes_linha = bytearray(b"\x00")
        for tinta in linha:
            bytes_linha += bytes(cores[tinta] + (255,)) if tinta else b"\x00\x00\x00\x00"
        linhas.append(bytes(bytes_linha))

    def bloco(tipo, dados):
        return struct.pack(">I", len(dados)) + tipo + dados + struct.pack(">I", zlib.crc32(tipo + dados) & 0xFFFFFFFF)

    caminho.write_bytes(b"\x89PNG\r\n\x1a\n" + bloco(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0))
                        + bloco(b"IDAT", zlib.compress(b"".join(linhas), 9)) + bloco(b"IEND", b""))


def main():
    DESTINO.mkdir(parents=True, exist_ok=True)
    xml = ["<!-- Gerado por relogio/tools/gerar-sprites.py: não edite à mão. -->", "<drawables>"]
    for nome, cor in SITUACOES:
        cores = paleta(nome, cor)
        lista = "".join(f"<color>{r:02X}{g:02X}{b:02X}</color>" for r, g, b in cores.values())
        for q in range(4):
            arquivo = f"{nome}-{q}.png"
            png(DESTINO / arquivo, quadro(nome, q), cores)
            xml.append(f'    <bitmap id="{nome.capitalize()}Q{q}" filename="{arquivo}" dithering="none">'
                       f"<palette>{lista}</palette></bitmap>")
    xml.append("</drawables>")
    (DESTINO / "sprites.xml").write_text("\n".join(xml) + "\n")
    print(f"{len(SITUACOES) * 4} sprites de {COLUNAS * U} x {LINHAS * U} em {DESTINO}")


if __name__ == "__main__":
    main()
