#!/usr/bin/env python3
"""Importa o catálogo da Hidrauservice para a aba "Engates / Pinos".

Uso (na raiz do repositório):  python3 scripts/catalogo-engates.py
  --sem-fotos   não baixa as fotos (mantém as já baixadas)

Gera:
  app-src/engates-catalogo.json                       (lido pelo app)
  app-src/imagens/engates/*.webp                      (fotos, para funcionar sem internet)
  servidor/supabase/functions/ler-foto/engates.ts     (catálogo usado pela IA no modo "engates")

Fonte: https://catalogo.hidrauservice.com.br/ (JSON-LD ItemList + cartões com Ref. e Código).
"""
import html, json, os, re, sys, unicodedata, urllib.request
from html.parser import HTMLParser

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = "https://catalogo.hidrauservice.com.br/"
JSON_SAIDA = os.path.join(RAIZ, "app-src/engates-catalogo.json")
FOTOS = os.path.join(RAIZ, "app-src/imagens/engates")
TS_SAIDA = os.path.join(RAIZ, "servidor/supabase/functions/ler-foto/engates.ts")
CATEGORIAS = ["Engates Rápidos", "Entalhados", "Luvas Adaptadoras", "Eixos de Tração", "Engrenagens",
              "Flanges", "Acessórios para Comando", "Adaptadores TRW", "Cilindros"]
UA = {"User-Agent": "Mozilla/5.0 (catalogo-engates)"}


def baixar(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        return r.read()


class Cartoes(HTMLParser):
    """Lê os cartões: <li> ... <img src alt> ... <h3>nome</h3> ... <dt>Ref.:</dt><dd>..</dd> <dt>Código:</dt><dd>..</dd>"""
    def __init__(self):
        super().__init__(); self.itens = []; self.atual = None; self.tag = None; self.dt = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "button" and (a.get("aria-label") or "").startswith("Selecionar "):
            self.atual = {"nome_aria": a["aria-label"][len("Selecionar "):]}
            self.itens.append(self.atual)
        if self.atual is None:
            return
        if tag == "img" and "imagem" not in self.atual and (a.get("src") or "").startswith("/catalogo/") and "logo" not in a.get("src", ""):
            self.atual["imagem"] = a["src"]
        self.tag = tag

    def handle_endtag(self, tag):
        self.tag = None

    def handle_data(self, d):
        if self.atual is None or not d.strip():
            return
        d = d.strip()
        if self.tag == "h3":
            self.atual["nome"] = d
        elif self.tag == "dt":
            self.dt = d.rstrip(":").strip().lower()
        elif self.tag == "dd" and self.dt:
            self.atual["ref" if self.dt.startswith("ref") else "codigo" if self.dt.startswith("c") else self.dt] = d
            self.dt = None


def slug(s):
    s = unicodedata.normalize("NFD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def termos(p):
    """Palavras extras para a busca (medidas e roscas escritas de outro jeito, marcas de trator)."""
    t = p["nome"]
    extra = set()
    for m in re.findall(r"\d+\s*[x×]\s*\d+(?:\s*\d/\d)?", t):
        extra.add(m.replace("×", "x").replace(" ", ""))
    t2 = t.lower()
    for k, v in {"john deere": "jd", "massey": "mf massey ferguson", "valtra": "valmet", "new holland": "nh"}.items():
        if k in t2:
            extra.add(v)
    if "estria" in t2:
        extra.add("estriado entalhado")
    return " ".join(sorted(extra))


def main():
    sem_fotos = "--sem-fotos" in sys.argv
    pagina = baixar(URL).decode("utf-8")

    # 1. JSON-LD (nome, sku = Ref., categoria, imagem, marca), na ordem do catálogo
    ld = None
    for bloco in re.findall(r'<script type="application/ld\+json">(.*?)</script>', pagina, re.S):
        try:
            j = json.loads(bloco)
        except ValueError:
            continue
        for g in (j.get("@graph", [j]) if isinstance(j, dict) else j):
            if isinstance(g, dict) and g.get("@type") == "ItemList":
                ld = g
    if not ld:
        sys.exit("Não achei a lista de produtos (JSON-LD) na página.")
    produtos_ld = [e["item"] for e in sorted(ld["itemListElement"], key=lambda e: e.get("position", 0))]

    # 2. Cartões (Ref. e Código do fabricante)
    cp = Cartoes(); cp.feed(pagina)
    cart = [c for c in cp.itens if c.get("ref") or c.get("codigo")]
    por_ref, por_nome = {}, {}
    for c in cart:
        if c.get("ref") and c["ref"] != "-":
            por_ref.setdefault(c["ref"], []).append(c)
        por_nome.setdefault(slug(html.unescape(c.get("nome", ""))), []).append(c)

    saida, usados = [], set()
    for n, p in enumerate(produtos_ld, 1):
        ref = str(p.get("sku", "")).strip()
        c = next((x for x in por_ref.get(ref, []) if id(x) not in usados), None)
        if not c:  # produto sem Ref. no site ("-"): casa pelo nome
            c = next((x for x in por_nome.get(slug(html.unescape(str(p.get("name", "")))), []) if id(x) not in usados), None)
        if c:
            usados.add(id(c))
        img = p.get("image") or (c or {}).get("imagem") or ""
        if isinstance(img, list):
            img = img[0] if img else ""
        marca = p.get("brand", {}).get("name", "") if isinstance(p.get("brand"), dict) else str(p.get("brand") or "")
        item = {
            "id": f"hs-{n:03d}",
            "nome": html.unescape(str(p.get("name", "")).strip()),
            "categoria": str(p.get("category", "")).strip(),
            "ref": "" if ref in ("-", "—") else ref,
            "codigo": (c or {}).get("codigo", ""),
            "marca": marca,
            "imagem": img,
        }
        item["termos"] = termos(item)
        saida.append(item)

    # 3. Fotos: baixa cada imagem uma vez (vários produtos usam a mesma foto)
    os.makedirs(FOTOS, exist_ok=True)
    locais = {}
    for item in saida:
        url = item["imagem"]
        if not url:
            continue
        if url.startswith("/"):
            url = URL.rstrip("/") + url
        nome = slug(os.path.splitext(os.path.basename(url.split("?")[0]))[0]) + os.path.splitext(url.split("?")[0])[1].lower()
        destino = os.path.join(FOTOS, nome)
        if url not in locais:
            if not sem_fotos and not os.path.exists(destino):
                try:
                    open(destino, "wb").write(baixar(url))
                except Exception as e:  # sem a foto o app mostra um desenho no lugar
                    print("  foto não baixada:", url, e)
            locais[url] = nome if os.path.exists(destino) else None
        item["imagem_url"] = url
        item["imagem"] = f"imagens/engates/{locais[url]}" if locais[url] else ""

    json.dump({"fonte": URL, "total": len(saida), "categorias": CATEGORIAS, "produtos": saida},
              open(JSON_SAIDA, "w", encoding="utf-8"), ensure_ascii=False, indent=1)

    # 4. Catálogo para a Edge Function (sem fotos: só o que a IA precisa para comparar)
    leve = [{k: p[k] for k in ("id", "nome", "categoria", "ref", "codigo", "marca")} for p in saida]
    open(TS_SAIDA, "w", encoding="utf-8").write(
        "// GERADO por scripts/catalogo-engates.py a partir de app-src/engates-catalogo.json. Não edite à mão.\n"
        "export type ProdutoEngate = { id: string; nome: string; categoria: string; ref: string; codigo: string; marca: string };\n"
        f"export const ENGATES: ProdutoEngate[] = {json.dumps(leve, ensure_ascii=False, indent=0)};\n")

    cont = {}
    for p in saida:
        cont[p["categoria"]] = cont.get(p["categoria"], 0) + 1
    print(f"{len(saida)} produtos ({len(cart)} cartões; {sum(1 for p in saida if p['codigo'])} com código; "
          f"{len(set(locais.values()) - {None})} fotos)")
    for k in CATEGORIAS + [k for k in cont if k not in CATEGORIAS]:
        print(f"  {k}: {cont.get(k, 0)}")


if __name__ == "__main__":
    main()
