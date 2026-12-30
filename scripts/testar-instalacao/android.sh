#!/usr/bin/env bash
# Atualiza o app no emulador e confere versão, certificado e dados. bash android.sh por-cima|pelo-app
# Usado por .github/workflows/testar-instalacao.yml. O emulador é descartável e o app não faz login.
set -euo pipefail
MODO=$1
PACOTE=com.dornelesmango.pedidos
PORTA=9333
FERRAMENTAS="$ANDROID_HOME/build-tools/37.0.0"
AQUI=$(cd "$(dirname "$0")" && pwd)
erro() { echo "::error::$1"; exit 1; }
campo() { "$FERRAMENTAS/aapt" dump badging "$1" | sed -n "s/^package:.* $2='\([^']*\)'.*/\1/p" | head -n1; }
certificado() { "$FERRAMENTAS/apksigner" verify --print-certs "$1" | grep -i 'SHA-256 digest:' | head -n1 | awk '{print tolower($NF)}'; }
instalado() { adb shell dumpsys package "$PACOTE" | grep -m1 -o 'versionCode=[0-9]*' | cut -d= -f2; }
condutor() { node "$AQUI/webview.mjs" "$PORTA" "$@"; }
abrir() {
  adb shell am start -W -n "$PACOTE/.MainActivity" > /dev/null
  local pid=''
  for _ in $(seq 30); do pid=$(adb shell pidof "$PACOTE" | tr -d '\r') && [ -n "$pid" ] && adb shell cat /proc/net/unix | grep -q "webview_devtools_remote_$pid" && break; sleep 1; done
  # As imagens google_apis são de desenvolvimento: nelas o WebView abre a porta mesmo num app de loja.
  adb forward "tcp:$PORTA" "localabstract:webview_devtools_remote_$pid"
}

# O Android ainda encerra o app por alguns instantes depois de instalar ("pkg removed"), e abrir nessa hora
# derruba o app. Uma pessoa só abre depois da tela de sucesso: aqui se espera o sistema ficar parado.
assentar() { timeout 90 adb shell am wait-for-broadcast-idle > /dev/null 2>&1 || true; sleep 8; }

ANTIGO=$(ls -1 dist/android/*.apk | sort -V | tail -n1)
NOVO=$(ls -1 candidata/*.apk)
[ "$(echo "$NOVO" | wc -l)" = 1 ] || erro 'Coloque um APK, e só um, na pasta candidata.'
VERSAO=$(campo "$NOVO" versionName); CODIGO=$(campo "$NOVO" versionCode)
[ "$(campo "$NOVO" name)" = "$PACOTE" ] || erro 'O APK candidato é de outro app.'
[ "$CODIGO" -gt "$(campo "$ANTIGO" versionCode)" ] || erro 'O versionCode da candidata não é maior que o publicado.'
[ "$(certificado "$NOVO")" = "$(certificado "$ANTIGO")" ] || erro 'Os certificados são diferentes.'

adb install "$ANTIGO"
assentar
abrir
condutor conferir-versao "$(campo "$ANTIGO" versionName)"
condutor gravar

if [ "$MODO" = pelo-app ]; then
  # O manifesto é trocado dentro do WebView; o APK vem deste ramo, pelo endereço que o app já aceita.
  cat > "$RUNNER_TEMP/android.json" <<JSON
{"versao":"$VERSAO","codigo":$CODIGO,"notas":"Teste de instalação","url":"https://raw.githubusercontent.com/$GITHUB_REPOSITORY/$GITHUB_SHA/$NOVO","sha256":"$(sha256sum "$NOVO" | cut -d' ' -f1)"}
JSON
  adb shell appops set "$PACOTE" REQUEST_INSTALL_PACKAGES allow
  condutor atualizar "$VERSAO" # canal oficial, sem trocar o manifesto
  # A confirmação é do Android: toca no botão positivo do instalador.
  tela=''
  for _ in $(seq 40); do
    [ "$(instalado)" = "$CODIGO" ] && break
    adb shell rm -f /sdcard/tela.xml
    adb shell uiautomator dump /sdcard/tela.xml > /dev/null 2>&1 || true
    xml=$(adb shell cat /sdcard/tela.xml 2>/dev/null | tr '>' '\n' || true)
    # Mostra no registro o que mudou na tela: programa, textos e botões.
    vista=$( { adb shell dumpsys activity activities | grep -m1 -o 'topResumedActivity=.*' | cut -c1-120; grep -oE '(text|resource-id)="[^"]+"' <<< "$xml" | head -n 30 | paste -sd' '; } || true)
    if [ "$vista" != "$tela" ]; then tela=$vista; echo "Na tela: $vista"; fi
    botao=$(grep -E 'resource-id="[a-z.]*:id/(button1|ok_button|install_confirm_button)"|text="(Update|Atualizar|Install|Instalar)"' <<< "$xml" | grep 'clickable="true"' | tail -n 1 || true)
    ponto=$(grep -o 'bounds="[^"]*"' <<< "$botao" | grep -o '[0-9]*' | paste -sd' ' || true)
    if [ -n "$ponto" ]; then read -r x1 y1 x2 y2 <<< "$ponto"; adb shell input tap $(((x1 + x2) / 2)) $(((y1 + y2) / 2)); fi
    sleep 3
  done
else
  adb shell am force-stop "$PACOTE"
  adb install -r "$NOVO"
fi

[ "$(instalado)" = "$CODIGO" ] || erro "Instalado o versionCode $(instalado), esperado $CODIGO."
adb pull "$(adb shell pm path "$PACOTE" | head -n1 | tr -d '\r' | cut -d: -f2)" "$RUNNER_TEMP/instalado.apk" > /dev/null
cmp "$RUNNER_TEMP/instalado.apk" "$NOVO" || erro 'O pacote instalado não é o candidato.'
echo "versionCode $CODIGO, certificado $(certificado "$RUNNER_TEMP/instalado.apk")"
assentar
adb shell am force-stop "$PACOTE"
abrir
condutor conferir "$VERSAO" || {
  echo '--- por que não abriu ---'
  echo "pid $(adb shell pidof "$PACOTE")"; adb forward --list; adb shell cat /proc/net/unix | grep webview_devtools || true
  curl -s -m 10 "http://127.0.0.1:$PORTA/json" | cut -c1-900 || true
  adb shell dumpsys activity activities | grep -E 'topResumed|mFocusedApp|dorneles' | cut -c1-200 | head -n 12
  adb shell dumpsys window | grep -E 'mCurrentFocus|mAwake|ANR' | head
  adb logcat -d | grep -E "dorneles|chromium|Capacitor|AndroidRuntime|ANR in|WebView|lowmemory|am_kill" | cut -c1-260 | tail -n 90
  adb shell am force-stop "$PACOTE"; abrir
  condutor conferir "$VERSAO" && echo 'SEGUNDA ABERTURA: funcionou' || echo 'SEGUNDA ABERTURA: falhou também'
  exit 1
}

# A letra e a largura são as do sistema, como a pessoa escolhe em Configurações. Largura em dp: a da tela e a de um celular estreito.
if [ "$MODO" = por-cima ]; then
  for largura in inteira 320; do
    [ "$largura" = inteira ] || adb shell wm density $((1080 * 160 / largura))
    for letra in 1.0 1.15 1.3 1.5 2.0; do
      adb shell settings put system font_scale "$letra"
      sleep 2
      adb shell am force-stop "$PACOTE"
      abrir
      condutor letra "$(awk "BEGIN { print $letra * 100 }")"
      [ "$letra" != 2.0 ] || { mkdir -p saida; adb exec-out screencap -p > "saida/letra-200-$largura.png"; }
    done
  done
  adb shell settings put system font_scale 1.0; adb shell wm density reset
fi
