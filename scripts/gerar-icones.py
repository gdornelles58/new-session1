#!/usr/bin/env python3
"""Gera todos os ícones do app a partir da logo em marca/logo-dorneles.jpg.

Uso (na raiz do repositório):  python3 scripts/gerar-icones.py
Depois: cd apps/desktop && ./node_modules/.bin/tauri icon ../../marca/icone-1024.png

Usa só o emblema (escudo com os terminais); a frase "Soluções e serviços" fica de fora
porque some nos tamanhos pequenos. Fundo branco e margens seguras para ícone redondo
e adaptativo do Android.
"""
import base64, glob, io, os
from PIL import Image, ImageDraw, ImageOps

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOGO = os.path.join(RAIZ, "marca/logo-dorneles.jpg")
ICONES = os.path.join(RAIZ, "app-src/icones")
RES = os.path.join(RAIZ, "apps/android/app/src/main/res")
BRANCO = (255, 255, 255)


def emblema():
    im = Image.open(LOGO).convert("RGB")
    corte = int(im.height * 0.70)  # acima da frase "Soluções e serviços"
    m = ImageOps.grayscale(im.crop((0, 0, im.width, corte))).point(lambda v: 255 if v < 232 else 0)
    x0, y0, x1, y1 = m.getbbox()
    p = 8
    return im.crop((max(0, x0 - p), max(0, y0 - p), min(im.width, x1 + p), min(corte, y1 + p)))


def no_quadro(em, lado, largura_rel, fundo=BRANCO):
    """Emblema centralizado num quadrado `lado`, ocupando `largura_rel` da largura."""
    w = round(lado * largura_rel)
    h = round(w * em.height / em.width)
    e = em.resize((w, h), Image.LANCZOS)
    base = Image.new("RGB", (lado, lado), fundo)
    base.paste(e, ((lado - w) // 2, (lado - h) // 2))
    return base


def redondo(img):
    m = Image.new("L", img.size, 0)
    ImageDraw.Draw(m).ellipse((0, 0, img.width - 1, img.height - 1), fill=255)
    out = Image.new("RGBA", img.size, (0, 0, 0, 0))
    out.paste(img.convert("RGBA"), (0, 0), m)
    return out


def main():
    em = emblema()
    os.makedirs(os.path.join(RAIZ, "marca"), exist_ok=True)
    # mestre para o Tauri (Windows)
    no_quadro(em, 1024, 0.86).save(os.path.join(RAIZ, "marca/icone-1024.png"))
    # emblema solto (menu do app)
    marca = em.copy(); marca.thumbnail((240, 240), Image.LANCZOS)
    marca.save(os.path.join(ICONES, "marca.png"), optimize=True)

    # web / interface
    no_quadro(em, 192, 0.86).save(os.path.join(ICONES, "icon-192.png"), optimize=True)
    no_quadro(em, 512, 0.86).save(os.path.join(ICONES, "icon-512.png"), optimize=True)
    no_quadro(em, 512, 0.66).save(os.path.join(ICONES, "icon-maskable-512.png"), optimize=True)  # zona segura 80%
    no_quadro(em, 180, 0.80).save(os.path.join(ICONES, "apple-touch-icon.png"), optimize=True)
    no_quadro(em, 32, 0.96).save(os.path.join(ICONES, "favicon-32.png"), optimize=True)
    buf = io.BytesIO(); no_quadro(em, 256, 0.86).save(buf, "PNG", optimize=True)
    svg = ('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 256 256">'
           f'<image width="256" height="256" href="data:image/png;base64,{base64.b64encode(buf.getvalue()).decode()}"/></svg>')
    open(os.path.join(ICONES, "icon.svg"), "w").write(svg)

    # Android: ícone comum, redondo e adaptativo (camada da frente, zona segura 66/108)
    dens = {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}
    for d, f in dens.items():
        pasta = os.path.join(RES, f"mipmap-{d}")
        no_quadro(em, round(48 * f), 0.84).save(os.path.join(pasta, "ic_launcher.png"), optimize=True)
        redondo(no_quadro(em, round(48 * f), 0.80)).save(os.path.join(pasta, "ic_launcher_round.png"), optimize=True)
        no_quadro(em, round(108 * f), 0.54).save(os.path.join(pasta, "ic_launcher_foreground.png"), optimize=True)

    # Android: tela de abertura (fundo branco, emblema no centro)
    for p in glob.glob(os.path.join(RES, "drawable*/splash.png")):
        w, h = Image.open(p).size
        base = Image.new("RGB", (w, h), BRANCO)
        lado = min(w, h)
        q = no_quadro(em, lado, 0.62)
        base.paste(q, ((w - lado) // 2, (h - lado) // 2))
        base.save(p, optimize=True)
    print("Ícones gerados.")


if __name__ == "__main__":
    main()
