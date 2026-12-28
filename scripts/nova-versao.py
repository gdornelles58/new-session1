#!/usr/bin/env python3
"""Lança uma versão nova dos aplicativos (Windows + Android) com atualização automática.

Uso (na raiz do repositório):
    python3 scripts/nova-versao.py 1.0.2 "O que mudou nesta versão" --teste
        Só gera e põe em dist-teste/ (fora do GitHub). Ninguém recebe nada.
    python3 scripts/nova-versao.py 1.0.2 "O que mudou nesta versão"
        Gera e publica em dist/ (depois do push, os apps instalados atualizam).
    python3 scripts/nova-versao.py 1.0.2 "O que mudou nesta versão" --pronto
        Publica os pacotes que estão em dist-teste/, os mesmos bytes que foram testados.
        Não gera nada. Só aceita se o código não mudou desde o --teste e se versão,
        versionCode e resumo dos arquivos conferem.
Pode rodar --teste e depois publicar com o MESMO número só se ninguém instalou o teste.
Se a versão de teste foi instalada e o código mudou depois, publique com um número
maior: um aparelho com o teste já se acha nessa versão e não atualiza.

O que faz:
  1. Sobe o número da versão (Tauri, Cargo, package.json e Android: versionCode +1).
  2. Gera o instalador do Windows assinado para atualização (precisa das variáveis
     TAURI_SIGNING_PRIVATE_KEY e TAURI_SIGNING_PRIVATE_KEY_PASSWORD).
  3. Gera o .apk release assinado (precisa de apps/android/keystore.properties).
  4. Copia para dist/, apaga os mais antigos que a versão publicada e escreve
     dist/atualizacao/windows.json e android.json.
Depois é só: git add -A dist apps app-src && git add -f dist/*.zip && git commit && git push.
Os apps instalados veem a versão nova em até alguns minutos (ao abrir ou a cada 6 horas).

As chaves NUNCA vão para o GitHub. Sem a mesma chave, os apps instalados recusam a atualização.
"""
import datetime, glob, hashlib, json, os, re, shutil, subprocess, sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
URL = "https://raw.githubusercontent.com/gdornelles58/new-session1/main/dist/"
DESK = os.path.join(RAIZ, "apps/desktop")
ANDR = os.path.join(RAIZ, "apps/android")


def sh(cmd, cwd, env=None):
    print("$", cmd)
    subprocess.run(cmd, shell=True, cwd=cwd, check=True, env=env)


def trocar(caminho, padrao, novo):
    s = open(caminho, encoding="utf-8").read()
    s2, n = re.subn(padrao, novo, s, count=1, flags=re.M)
    if not n:
        sys.exit(f"Não achei {padrao!r} em {caminho}")
    open(caminho, "w", encoding="utf-8").write(s2)


def arvore():
    """Identifica o código que entra nos pacotes: mudou um byte, muda o resumo."""
    r = hashlib.sha256()
    lista = subprocess.run(["git", "ls-files", "-z", "app-src", "apps", "package.json", "package-lock.json", "capacitor.config.json"],
                           cwd=RAIZ, check=True, capture_output=True).stdout.decode().split("\0")
    for f in sorted(x for x in lista if x):
        r.update(f.encode() + b"\0" + hashlib.sha256(open(os.path.join(RAIZ, f), "rb").read()).digest())
    return r.hexdigest()


def maior_codigo():
    """Maior versionCode já publicado, também nos manifestos antigos: um recuo pode ter voltado o arquivo."""
    nome = "dist/atualizacao/android.json"
    codigos = [json.load(open(os.path.join(RAIZ, nome), encoding="utf-8"))["codigo"]]
    for c in subprocess.run(["git", "log", "--format=%H", "--", nome], cwd=RAIZ, capture_output=True, text=True).stdout.split():
        try:
            codigos.append(json.loads(subprocess.run(["git", "show", f"{c}:{nome}"], cwd=RAIZ, capture_output=True, text=True).stdout)["codigo"])
        except (ValueError, KeyError):
            pass  # versão do arquivo que não dá para ler
    return max(codigos)


def resumo(arquivo):
    return hashlib.sha256(open(arquivo, "rb").read()).hexdigest()


def publicar(v, codigo, notas, publicada, exe, assinatura, apk):
    """Copia os pacotes para dist/ e escreve os manifestos que os apps consultam."""
    for f in glob.glob(os.path.join(RAIZ, "dist/windows/*.exe")) + glob.glob(os.path.join(RAIZ, "dist/android/*.apk")):
        # Os da versão publicada ficam: por alguns minutos ainda há aparelhos com o manifesto antigo na mão.
        if os.path.basename(f) not in (f"Pedidos-Dorneles-{publicada}-instalador.exe", f"Pedidos-Dorneles-{publicada}.apk"):
            os.remove(f)
    nome_exe = f"Pedidos-Dorneles-{v}-instalador.exe"
    nome_apk = f"Pedidos-Dorneles-{v}.apk"
    shutil.copy(exe, os.path.join(RAIZ, "dist/windows", nome_exe))
    shutil.copy(apk, os.path.join(RAIZ, "dist/android", nome_apk))
    agora = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    json.dump({"version": v, "notes": notas, "pub_date": agora, "platforms": {"windows-x86_64": {
        "signature": assinatura, "url": URL + "windows/" + nome_exe}}},
        open(os.path.join(RAIZ, "dist/atualizacao/windows.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    json.dump({"versao": v, "codigo": codigo, "notas": notas, "data": agora, "url": URL + "android/" + nome_apk,
               "sha256": resumo(apk)},
              open(os.path.join(RAIZ, "dist/atualizacao/android.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    # pacote .zip para baixar no navegador (passa melhor pelos bloqueios de .exe)
    import zipfile
    zp = os.path.join(RAIZ, "dist/Pedidos-Dorneles-Windows.zip")
    with zipfile.ZipFile(zp, "w", zipfile.ZIP_DEFLATED) as z:
        z.write(os.path.join(RAIZ, "dist/windows", nome_exe), "Pedidos Dorneles/" + nome_exe)
        z.write(os.path.join(RAIZ, "dist/LEIA-ME.txt"), "Pedidos Dorneles/LEIA-ME.txt")
    print(f"\nPronto: versão {v} (Android versionCode {codigo}) em dist/. Agora faça commit e push.")


def publicar_prontos(v, notas, publicada):
    pasta = os.path.join(RAIZ, "dist-teste")
    exe, apk = os.path.join(pasta, f"Pedidos-Dorneles-{v}-instalador.exe"), os.path.join(pasta, f"Pedidos-Dorneles-{v}.apk")
    try:
        ficha = json.load(open(os.path.join(pasta, f"{v}.json"), encoding="utf-8"))
        assinatura = open(exe + ".sig", encoding="utf-8").read().strip()
    except FileNotFoundError as e:
        sys.exit(f"Falta {e.filename}. Rode antes com --teste.")
    if ficha["codigo_fonte"] != arvore():
        sys.exit("O código mudou desde o --teste. Gere e teste de novo antes de publicar.")
    if (ficha["exe"], ficha["apk"], ficha["sig"]) != (resumo(exe), resumo(apk), resumo(exe + ".sig")):
        sys.exit("Os pacotes em dist-teste/ não são os que o --teste gerou.")
    if ficha["versionCode"] <= maior_codigo():
        sys.exit("O versionCode precisa ser maior que o publicado, senão o Android recusa.")
    publicar(v, ficha["versionCode"], notas, publicada, exe, assinatura, apk)


def main():
    if len(sys.argv) < 2 or not re.fullmatch(r"\d+\.\d+\.\d+", sys.argv[1]):
        sys.exit(__doc__)
    args = [a for a in sys.argv[1:] if a not in ("--teste", "--pronto")]
    teste = "--teste" in sys.argv
    v = args[0]
    notas = args[1] if len(args) > 1 else f"Versão {v}"
    def tupla(x): return tuple(int(n) for n in x.split("."))
    atual = json.load(open(os.path.join(DESK, "src-tauri/tauri.conf.json"), encoding="utf-8"))["version"]
    publicada = json.load(open(os.path.join(RAIZ, "dist/atualizacao/android.json"), encoding="utf-8"))["versao"]
    if tupla(v) <= tupla(publicada):
        sys.exit(f"A versão {v} precisa ser maior que a publicada ({publicada}), senão os apps não atualizam.")
    if tupla(v) < tupla(atual):
        sys.exit(f"A versão {v} é menor que a do código ({atual}).")
    if "--pronto" in sys.argv:
        return publicar_prontos(v, notas, publicada)
    for var in ("TAURI_SIGNING_PRIVATE_KEY", "TAURI_SIGNING_PRIVATE_KEY_PASSWORD"):
        if not os.environ.get(var):
            sys.exit(f"Falta a variável {var} (chave de atualização do Windows). Veja README.md.")
    if not os.path.exists(os.path.join(ANDR, "keystore.properties")):
        sys.exit("Falta apps/android/keystore.properties (assinatura do Android). Veja README.md.")

    # 1. versões
    raiz_pj = os.path.join(RAIZ, "package.json")
    rj = json.load(open(raiz_pj, encoding="utf-8")); rj["version"] = v
    json.dump(rj, open(raiz_pj, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    trava = os.path.join(RAIZ, "package-lock.json")
    t = json.load(open(trava, encoding="utf-8")); t["version"] = t["packages"][""]["version"] = v
    open(trava, "w", encoding="utf-8").write(json.dumps(t, ensure_ascii=False, indent=2) + "\n")
    conf = os.path.join(DESK, "src-tauri/tauri.conf.json")
    c = json.load(open(conf, encoding="utf-8")); c["version"] = v
    json.dump(c, open(conf, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    pj = os.path.join(DESK, "package.json")
    j = json.load(open(pj, encoding="utf-8")); j["version"] = v
    json.dump(j, open(pj, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    trocar(os.path.join(DESK, "src-tauri/Cargo.toml"), r'^version = "[^"]+"', f'version = "{v}"')
    gradle = os.path.join(ANDR, "app/build.gradle")
    codigo = int(re.search(r"versionCode (\d+)", open(gradle).read()).group(1))
    if v != atual:  # versão nova: o Android exige versionCode maior
        codigo += 1
    # Nunca menor que o publicado, mesmo que o código venha de uma versão antiga.
    codigo = max(codigo, maior_codigo() + 1)
    # ?v= nos arquivos da interface: o WebView nunca usa CSS/JS antigo depois de atualizar
    idx = os.path.join(RAIZ, "app-src/index.html")
    h = open(idx, encoding="utf-8").read()
    open(idx, "w", encoding="utf-8").write(re.sub(r"\?v=\d+\.\d+\.\d+", "?v=" + v, h))
    trocar(gradle, r"versionCode \d+", f"versionCode {codigo}")
    trocar(gradle, r'versionName "[^"]+"', f'versionName "{v}"')

    win = os.name == "nt"
    npm = "npm.cmd" if win else "npm"
    npx = "npx.cmd" if win else "npx"

    # 1b. gerar recursos e validar testes antes do build
    sh(f"{npm} run recursos", RAIZ)
    sh(f"{npm} test", RAIZ)

    # 2. Windows
    sh(f"{npm} install --no-audit --no-fund", DESK)
    if win:
        sh(f"{npm} run tauri -- build --bundles nsis", DESK)
        nsis = os.path.join(DESK, "src-tauri/target/release/bundle/nsis")
    else:
        sh("./node_modules/.bin/tauri build --target x86_64-pc-windows-gnu", DESK)
        nsis = os.path.join(DESK, "src-tauri/target/x86_64-pc-windows-gnu/release/bundle/nsis")
    exe = os.path.join(nsis, f"Pedidos Dorneles_{v}_x64-setup.exe")

    # 3. Android
    sh(f"{npx} cap sync android", RAIZ)
    sh("gradlew.bat assembleRelease" if win else "./gradlew assembleRelease", ANDR)
    apk = os.path.join(ANDR, "app/build/outputs/apk/release/app-release.apk")

    if teste:
        pasta = os.path.join(RAIZ, "dist-teste")
        os.makedirs(pasta, exist_ok=True)
        shutil.copy(exe, os.path.join(pasta, f"Pedidos-Dorneles-{v}-instalador.exe"))
        shutil.copy(exe + ".sig", os.path.join(pasta, f"Pedidos-Dorneles-{v}-instalador.exe.sig"))
        shutil.copy(apk, os.path.join(pasta, f"Pedidos-Dorneles-{v}.apk"))
        json.dump({"versao": v, "versionCode": codigo, "codigo_fonte": arvore(), "exe": resumo(exe), "apk": resumo(apk), "sig": resumo(exe + ".sig")},
                  open(os.path.join(pasta, f"{v}.json"), "w", encoding="utf-8"), indent=2)
        print(f"\nTeste pronto em dist-teste/ (versão {v}, Android versionCode {codigo}). Nada foi publicado.")
        return

    # 4. dist/
    publicar(v, codigo, notas, publicada, exe, open(exe + ".sig", encoding="utf-8").read().strip(), apk)


if __name__ == "__main__":
    main()
