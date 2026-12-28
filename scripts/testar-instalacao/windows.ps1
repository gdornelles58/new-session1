# Passos do teste de instalação no Windows. Usado por .github/workflows/testar-instalacao.yml, em máquina descartável.
$Porta = 9333
function Registro { Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Pedidos Dorneles' -ErrorAction SilentlyContinue }
function Programa {
  $pasta = (Registro).InstallLocation -replace '"', ''
  (Get-ChildItem "$pasta\*.exe" | Where-Object Name -ne 'uninstall.exe' | Select-Object -First 1).FullName
}
function EsperarVersao($versao) {
  foreach ($i in 1..90) { if ((Registro).DisplayVersion -eq $versao) { Write-Host "Instalada a versão $versao."; return }; Start-Sleep 2 }
  throw "A versão instalada é $((Registro).DisplayVersion), esperada $versao."
}
function Instalar($arquivo, $versao) {
  $p = Start-Process $arquivo -ArgumentList '/S' -Wait -PassThru
  if ($p.ExitCode) { throw "O instalador saiu com o código $($p.ExitCode)." }
  EsperarVersao $versao
}
function Abrir {
  # O WebView2 atual ignora a variável de ambiente num app com privilégio de administrador; a política da máquina vale.
  $chave = 'HKLM:\SOFTWARE\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments'
  New-Item -Path $chave -Force | Out-Null
  New-ItemProperty -Path $chave -Name (Split-Path (Programa) -Leaf) -Value "--remote-debugging-port=$Porta" -Force | Out-Null
  Start-Process (Programa)
}
function Fechar {
  $app = Get-Process | Where-Object Path -eq (Programa)
  if (!$app) { return }
  # Fecha como a pessoa fecharia, para o WebView gravar tudo em disco.
  $app | ForEach-Object { $_.CloseMainWindow() | Out-Null }
  if (!($app | Wait-Process -Timeout 20 -PassThru -ErrorAction SilentlyContinue)) { $app | Stop-Process -Force -ErrorAction SilentlyContinue }
  # O WebView2 ainda grava em disco depois que a janela some.
  foreach ($i in 1..30) { if (!(Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | Where-Object CommandLine -match 'com\.dornelesmango\.pedidos')) { break }; Start-Sleep 1 }
  Start-Sleep 1
}
# Depois de atualizar, o aplicativo novo abre sozinho, sem ninguém tocar em nada.
function EsperarReabrir {
  foreach ($i in 1..60) {
    if (Get-Process | Where-Object Path -eq (Programa)) { Write-Host 'O aplicativo reabriu sozinho.'; return }
    Start-Sleep 1
  }
  throw 'O aplicativo não reabriu depois de atualizar.'
}
function Condutor($acao, $arg) {
  node scripts/testar-instalacao/webview.mjs $Porta $acao $arg
  if ($LASTEXITCODE) { throw "Falhou: $acao" }
}
# Responde pelo endereço oficial do atualizador dentro desta máquina, com um certificado que só ela aceita.
function ServirLocal {
  $t = $env:RUNNER_TEMP
  $env:MSYS_NO_PATHCONV = '1'
  $ssl = 'C:\Program Files\Git\usr\bin\openssl.exe'
  'basicConstraints=critical,CA:FALSE', 'subjectAltName=DNS:raw.githubusercontent.com', 'extendedKeyUsage=serverAuth', 'keyUsage=digitalSignature' | Set-Content "$t\folha.txt" -Encoding ascii
  & $ssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj '/CN=Teste de instalacao' -keyout "$t\ac.key" -out "$t\ac.pem" -addext 'basicConstraints=critical,CA:TRUE' -addext 'keyUsage=critical,keyCertSign,cRLSign'
  & $ssl req -newkey rsa:2048 -nodes -subj '/CN=raw.githubusercontent.com' -keyout "$t\folha.key" -out "$t\folha.csr"
  & $ssl x509 -req -in "$t\folha.csr" -CA "$t\ac.pem" -CAkey "$t\ac.key" -CAcreateserial -days 2 -extfile "$t\folha.txt" -out "$t\folha.pem"
  if ($LASTEXITCODE) { throw 'Não deu para criar o certificado de teste.' }
  Import-Certificate -FilePath "$t\ac.pem" -CertStoreLocation Cert:\LocalMachine\Root | Out-Null
  $nome = Split-Path $env:NOVO -Leaf
  @{ version = $env:VERSAO; notes = 'Teste de instalação'; pub_date = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    platforms = @{ 'windows-x86_64' = @{ signature = (Get-Content "$($env:NOVO).sig" -Raw).Trim(); url = "https://raw.githubusercontent.com/gdornelles58/new-session1/main/dist/windows/$nome" } } } |
    ConvertTo-Json -Depth 5 | Set-Content "$t\windows.json" -Encoding utf8NoBOM
  Add-Content "$env:SystemRoot\System32\drivers\etc\hosts" "`r`n127.0.0.1 raw.githubusercontent.com"
  Start-Process node -ArgumentList 'scripts/testar-instalacao/servidor.mjs', "$t\folha.pem", "$t\folha.key", "$t\windows.json", "`"$($env:NOVO)`"" -RedirectStandardOutput "$t\servidor.txt" -RedirectStandardError "$t\servidor-erros.txt"
  foreach ($i in 1..20) { if ((Test-NetConnection 127.0.0.1 -Port 443 -WarningAction SilentlyContinue).TcpTestSucceeded) { return }; Start-Sleep 1 }
  throw "O servidor local não abriu: $(Get-Content "$t\servidor-erros.txt" -Raw)"
}
