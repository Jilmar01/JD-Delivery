<#
  J&D Delivery - arranca TODO el proyecto con Docker (alternativa a run.ps1).

  Uso:
    .\run-docker.ps1             # enciende Docker Desktop si hace falta, construye y levanta todo,
                                 # asegura las cuentas iniciales la primera vez y abre la app
    .\run-docker.ps1 -Detener    # apaga los contenedores (los datos de Docker se conservan)
    .\run-docker.ps1 -Logs       # muestra los logs de todos los contenedores en vivo
    .\run-docker.ps1 -Borrar     # apaga y BORRA la base de Docker (pide confirmacion)

  No usa tu PostgreSQL local: Docker trae su propio PostgreSQL (puerto 5434) con bases nuevas.
  No se puede correr a la vez que run.ps1: usan los mismos puertos.
#>
param(
  [switch]$Detener,
  [switch]$Logs,
  [switch]$Borrar
)

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$Puertos = @(5173, 3001, 3002, 3003, 3004, 4321, 1234)
$Url = 'http://localhost:5173'

function Step($msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }
function Ok($msg)   { Write-Host "    $msg" -ForegroundColor Green }
function Warn($msg) { Write-Host "    $msg" -ForegroundColor Yellow }

# Ejecuta un comando externo sin que su salida de error detenga el script
# (en PowerShell 5.1, con ErrorActionPreference=Stop, stderr se vuelve un error).
function Invoke-Tolerante([scriptblock]$Comando) {
  $previo = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { & $Comando 2>$null } finally { $ErrorActionPreference = $previo }
}

function Test-Docker {
  Invoke-Tolerante { docker info --format '{{.ServerVersion}}' } | Out-Null
  return $LASTEXITCODE -eq 0
}

# --- Docker instalado y encendido ---------------------------------------
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
  throw "No se encontro Docker. Instala Docker Desktop: https://www.docker.com/products/docker-desktop/"
}

if (-not (Test-Docker)) {
  Step 'Docker Desktop no esta encendido: abriendolo'
  $desktop = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
  if (-not (Test-Path $desktop)) { throw "Abre Docker Desktop a mano y vuelve a ejecutar este script." }
  Start-Process $desktop
  $limite = (Get-Date).AddMinutes(3)
  while (-not (Test-Docker)) {
    if ((Get-Date) -gt $limite) { throw "Docker Desktop no respondio en 3 minutos. Revisa que haya terminado de abrir." }
    Write-Host '.' -NoNewline
    Start-Sleep -Seconds 3
  }
  Write-Host ''
  Ok 'Docker listo'
}

# --- Comandos simples ----------------------------------------------------
if ($Logs) {
  docker compose logs -f --tail 50
  exit
}

if ($Detener) {
  Step 'Apagando los contenedores (los datos se conservan)'
  docker compose down
  exit
}

if ($Borrar) {
  $respuesta = Read-Host 'Esto BORRA la base de datos de Docker (usuarios y pedidos de Docker, no los de tu PostgreSQL local). Escribe SI para continuar'
  if ($respuesta -ne 'SI') { Warn 'Cancelado.'; exit }
  docker compose down -v
  Ok 'Contenedores apagados y base de Docker borrada.'
  exit
}

# --- Puertos libres (run.ps1 usa los mismos) -----------------------------
$enUso = @()
foreach ($p in $Puertos) {
  $conexion = Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($conexion) {
    $proceso = Get-Process -Id $conexion.OwningProcess -ErrorAction SilentlyContinue
    # Los puertos que ya ocupa Docker (de una ejecucion anterior) no son problema
    if ($proceso -and $proceso.ProcessName -notmatch 'docker|com.docker|wslrelay|vpnkit') {
      $enUso += "$p ($($proceso.ProcessName))"
    }
  }
}
if ($enUso.Count -gt 0) {
  Warn "Estos puertos estan ocupados: $($enUso -join ', ')"
  Warn 'Probablemente esta corriendo run.ps1: cierra sus ventanas y vuelve a ejecutar este script.'
  exit 1
}

# --- Construir y levantar ------------------------------------------------
Step 'Construyendo y levantando los contenedores (la primera vez tarda unos minutos)'
# Recien abierto, Docker Desktop tarda unos segundos en tener internet
# (error "no such host" al bajar imagenes): se reintenta antes de rendirse.
for ($intento = 1; $intento -le 3; $intento++) {
  docker compose up --build -d
  if ($LASTEXITCODE -eq 0) { break }
  if ($intento -eq 3) {
    throw 'docker compose up fallo. Revisa el mensaje de arriba (si dice "no such host", revisa tu internet o la VPN/proxy).'
  }
  Warn "Fallo el intento $intento (puede ser la red de Docker que aun arranca). Reintento en 20 s..."
  Start-Sleep -Seconds 20
}
Ok 'Contenedores en marcha'

# --- Usuarios iniciales --------------------------------------------------
Step 'Esperando al servicio de usuarios'
$hayAdmin = $null
$limite = (Get-Date).AddMinutes(3)
while (-not $hayAdmin) {
  $salida = Invoke-Tolerante { docker compose exec -T auth-service node scripts/usuarios.js hay-admin }
  $respuesta = @($salida) | Where-Object { "$_".Trim() -match '^(si|no)$' } | Select-Object -Last 1
  if ($LASTEXITCODE -eq 0 -and $respuesta) { $hayAdmin = "$respuesta".Trim() }
  elseif ((Get-Date) -gt $limite) { throw 'El auth-service no respondio en 3 minutos. Mira los logs con: .\run-docker.ps1 -Logs' }
  else { Write-Host '.' -NoNewline; Start-Sleep -Seconds 3 }
}
Write-Host ''

$iniciales = Invoke-Tolerante { docker compose exec -T auth-service node scripts/usuarios.js hay-iniciales }
$estadoIniciales = @($iniciales) | Where-Object { "$_".Trim() -match '^(si|no)$' } | Select-Object -Last 1
if ($LASTEXITCODE -ne 0 -or -not $estadoIniciales) {
  throw 'No se pudo consultar el estado de las cuentas iniciales.'
}

if ("$estadoIniciales".Trim() -eq 'no') {
  $clave = $env:INITIAL_USERS_PASSWORD
  if (-not $clave) { $clave = Read-Host 'Contrasena comun para cliente, repartidor y admin (minimo 8 caracteres)' }
  if (-not $clave) { throw 'Se requiere una contrasena para crear las cuentas iniciales.' }

  Step 'Asegurando las cuentas cliente, repartidor y admin'
  docker compose exec -T -e "INITIAL_USERS_PASSWORD=$clave" auth-service node scripts/usuarios.js crear-iniciales
  if ($LASTEXITCODE -ne 0) {
    throw 'No se pudieron asegurar las cuentas iniciales. Revisa la contrasena y los logs del auth-service.'
  }
  Ok 'Cuentas iniciales listas (las cuentas existentes se conservan)'
} else {
  Ok 'Las cuentas cliente, repartidor y admin ya existen'
}

# --- Listo -----------------------------------------------------------------
Step 'J&D Delivery corriendo en Docker'
Ok "Aplicacion: $Url"
Ok 'Logs:       .\run-docker.ps1 -Logs'
Ok 'Apagar:     .\run-docker.ps1 -Detener'
Start-Process $Url
