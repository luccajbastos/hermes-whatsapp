# Instala a extensão "Hermes no WhatsApp" numa pasta fixa deste computador e abre a página de
# extensões do Chrome. Rodar de novo atualiza a extensão (as configurações continuam no Chrome).
$ErrorActionPreference = "Stop"
$origem = Join-Path $PSScriptRoot "extensao"
$destino = Join-Path $env:LOCALAPPDATA "HermesWhatsApp\extensao"

if (-not (Test-Path (Join-Path $origem "manifest.json"))) {
  Write-Host "Não achei a pasta 'extensao' ao lado deste arquivo. Extraia o .zip inteiro e rode de novo." -ForegroundColor Red
  Read-Host "Enter para fechar"
  exit 1
}

New-Item -ItemType Directory -Force $destino | Out-Null
Get-ChildItem $destino -Force | Remove-Item -Recurse -Force
Copy-Item (Join-Path $origem "*") $destino -Recurse -Force
try { Set-Clipboard -Value $destino } catch { }

Write-Host ""
Write-Host "Extensão copiada para:" -ForegroundColor Green
Write-Host "  $destino"
Write-Host "(o caminho já está copiado: cole na janela de 'Carregar sem compactação')"
Write-Host ""

$chrome = @(
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($chrome) { Start-Process $chrome "chrome://extensions" }
else { Write-Host "Não achei o Chrome. Abra o Chrome e digite chrome://extensions na barra de endereço." -ForegroundColor Yellow }

Write-Host "Primeira instalação: em chrome://extensions ligue 'Modo do desenvolvedor', clique em"
Write-Host "'Carregar sem compactação' e escolha a pasta acima (veja LEIA-ME.txt, passo 3)."
Write-Host "Atualização: em chrome://extensions clique em ↻ na extensão 'Hermes no WhatsApp'."
Write-Host ""
Read-Host "Enter para fechar"
