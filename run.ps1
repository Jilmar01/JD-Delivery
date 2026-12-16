<#
  J&D Delivery - arranca TODO el proyecto con un solo comando.

  Uso:
    .\run.ps1              # instala lo que falte, asegura cuentas iniciales y levanta todo
    .\run.ps1 -Setup       # fuerza npm install + prisma generate
    .\run.ps1 -Migrate     # ademas corre prisma migrate deploy (solo si lo necesitas)
    .\run.ps1 -InitDb      # BD nuevas/vacias: crea las tablas con prisma db push (no borra datos)
    .\run.ps1 -Reconfigure # vuelve a pedir credenciales de PostgreSQL y regenera los .env

  Requisitos: Node.js, npm y PostgreSQL en ejecucion con las bases ya creadas.
#>
param(
  [switch]$Migrate,
  [switch]$InitDb,
  [switch]$Setup,
  [switch]$Reconfigure
)

$ErrorActionPreference = 'Stop'
$Root     = $PSScriptRoot
$Backend  = Join-Path $Root 'backend'
$Frontend = Join-Path $Root 'frontend'

# Orden de arranque: primero los servicios sin dependencias.
# Db = base de datos Prisma (o $null si el servicio no usa DB).
$Services = @(
  @{ Name = 'socket-service';       Db = $null;                      Port = 1234 },
  @{ Name = 'auth-service';         Db = 'delivery_auth_db';         Port = 3003 },
  @{ Name = 'order-service';        Db = 'delivery_order_db';        Port = 3001 },
  @{ Name = 'delivery-service';     Db = 'delivery_delivery_db';     Port = 3002 },
  @{ Name = 'notification-service'; Db = 'delivery_notification_db'; Port = 3004 },
  @{ Name = 'websocket-service';    Db = $null;                      Port = 4321 }
)

function Step($msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }
function Ok($msg)   { Write-Host "    $msg" -ForegroundColor Green }
function Warn($msg) { Write-Host "    $msg" -ForegroundColor Yellow }

# --- Prerrequisitos -----------------------------------------------------
foreach ($cmd in 'node', 'npm') {
  if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) {
    throw "No se encontro '$cmd'. Instala Node.js: https://nodejs.org"
  }
}

# --- Configuracion de .env ---------------------------------------------
$needEnv = $Reconfigure -or ($Services | Where-Object { -not (Test-Path (Join-Path $Backend "$($_.Name)\.env")) })
$cfg = $null
if ($needEnv) {
  Step 'Configuracion de PostgreSQL (se guarda solo en los .env locales, que Git ignora)'
  $pgUser = Read-Host 'Usuario [postgres]';   if (-not $pgUser) { $pgUser = 'postgres' }
  $pgPass = Read-Host 'Contrasena'
  $pgHost = Read-Host 'Host [localhost]';     if (-not $pgHost) { $pgHost = 'localhost' }
  $pgPort = Read-Host 'Puerto [5432]';        if (-not $pgPort) { $pgPort = '5432' }
  $jwt = -join ((48..57) + (65..90) + (97..122) | Get-Random -Count 40 | ForEach-Object { [char]$_ })
  $cfg = @{ User = [uri]::EscapeDataString($pgUser); Pass = [uri]::EscapeDataString($pgPass); Host = $pgHost; Port = $pgPort; Jwt = $jwt }
}

foreach ($s in $Services) {
  $dir     = Join-Path $Backend $s.Name
  $envFile = Join-Path $dir '.env'
  $example = Join-Path $dir '.env.example'
  if ((Test-Path $envFile) -and -not $Reconfigure) { continue }
  if (-not (Test-Path $example)) { Warn "$($s.Name): sin .env.example, se omite"; continue }

  $text = Get-Content $example -Raw
  if ($s.Db) {
    # Con -Reconfigure se conserva el nombre de base que ya tenia el .env (p. ej. auth_service)
    $db = $s.Db
    if (Test-Path $envFile) {
      $actual = Select-String -Path $envFile -Pattern '^DATABASE_URL=.*/([^/?"]+)\?' | Select-Object -First 1
      if ($actual) { $db = $actual.Matches[0].Groups[1].Value }
    }
    $url  = "postgresql://$($cfg.User):$($cfg.Pass)@$($cfg.Host):$($cfg.Port)/$($db)?schema=public"
    $text = $text -replace '(?m)^DATABASE_URL=.*$', "DATABASE_URL=`"$url`""
  }
  $text = $text -replace '(?m)^JWT_SECRET=.*$', "JWT_SECRET=$($cfg.Jwt)"
  Set-Content -Path $envFile -Value $text -Encoding utf8
  Ok "$($s.Name)/.env creado"
}

$feEnv = Join-Path $Frontend '.env'
if (-not (Test-Path $feEnv)) {
  Copy-Item (Join-Path $Frontend '.env.example') $feEnv
  Ok 'frontend/.env creado'
}

# --- Instalacion y migraciones -----------------------------------------
function Install-If-Needed($dir, $label) {
  # '.bin' solo existe si npm install termino bien (evita instalaciones a medias)
  # Tambien reinstala si falta winston (dependencia nueva del logger en los servicios backend)
  $incomplete = -not (Test-Path (Join-Path $dir 'node_modules\.bin')) -or
    ($dir -like '*backend*' -and -not (Test-Path (Join-Path $dir 'node_modules\winston')))
  if ($Setup -or $incomplete) {
    Step "npm install: $label"
    Push-Location $dir
    try { npm install; if ($LASTEXITCODE) { throw "npm install fallo en $label" } } finally { Pop-Location }
  }
}

foreach ($s in $Services) {
  $dir = Join-Path $Backend $s.Name
  Install-If-Needed $dir $s.Name
  if ($s.Db) {
    $needGen = $Setup -or $Migrate -or -not (Test-Path (Join-Path $dir 'node_modules\.prisma\client\schema.prisma'))
    if ($needGen -or $Migrate -or $InitDb) {
      Step "Prisma: $($s.Name)"
      Push-Location $dir
      try {
        # generate solo crea el cliente local; NO toca la base de datos.
        if ($needGen) { npx --no-install prisma generate; if ($LASTEXITCODE) { throw "prisma generate fallo en $($s.Name)" } }
        # Las migraciones SOLO corren si lo pides con -Migrate (pueden alterar tus datos).
        if ($InitDb) { npx --no-install prisma db push --skip-generate; if ($LASTEXITCODE) { throw "prisma db push fallo en $($s.Name)" } }
        if ($Migrate) { npx --no-install prisma migrate deploy; if ($LASTEXITCODE) { Warn "migrate fallo en $($s.Name) (se continua)" } }
      } finally { Pop-Location }
    }
  }
}

# --- Usuarios iniciales --------------------------------------------------
Step 'Comprobando las cuentas cliente, repartidor y admin'
$authDir = Join-Path $Backend 'auth-service'
$passwordAnterior = $env:INITIAL_USERS_PASSWORD
Push-Location $authDir
try {
  $salidaIniciales = npm run usuarios -- hay-iniciales
  if ($LASTEXITCODE -ne 0) { throw 'No se pudo consultar la base de datos de usuarios.' }
  $estadoIniciales = @($salidaIniciales) | Where-Object { "$_".Trim() -match '^(si|no)$' } | Select-Object -Last 1
  if (-not $estadoIniciales) { throw 'El servicio de usuarios devolvio una respuesta inesperada.' }

  if ("$estadoIniciales".Trim() -eq 'no') {
    $claveInicial = $passwordAnterior
    if (-not $claveInicial) {
      $claveInicial = Read-Host 'Contrasena comun para cliente, repartidor y admin (minimo 8 caracteres)'
    }
    if (-not $claveInicial) { throw 'Se requiere una contrasena para crear las cuentas iniciales.' }

    $env:INITIAL_USERS_PASSWORD = $claveInicial
    npm run usuarios -- crear-iniciales
    if ($LASTEXITCODE -ne 0) { throw 'No se pudieron crear las cuentas iniciales.' }
    Ok 'Cuentas iniciales listas (las cuentas existentes se conservan)'
  } else {
    Ok 'Las cuentas cliente, repartidor y admin ya existen'
  }
} finally {
  $env:INITIAL_USERS_PASSWORD = $passwordAnterior
  Pop-Location
}

Install-If-Needed $Frontend 'frontend'

# --- Arranque ----------------------------------------------------------
Step 'Levantando servicios (una ventana por servicio)'
$shell = if (Get-Command pwsh -ErrorAction SilentlyContinue) { 'pwsh' } else { 'powershell' }

function Start-Svc($name, $dir) {
  $title = "JD-Delivery | $name"
  $cmd   = "`$Host.UI.RawUI.WindowTitle='$title'; Set-Location '$dir'; npm run dev"
  Start-Process $shell -ArgumentList '-NoExit', '-Command', $cmd | Out-Null
  Ok "$name iniciado"
  Start-Sleep -Milliseconds 700
}

foreach ($s in $Services) { Start-Svc $s.Name (Join-Path $Backend $s.Name) }
Start-Svc 'frontend' $Frontend

Write-Host ''
Write-Host 'Todo en marcha:' -ForegroundColor Green
Write-Host '  Frontend      http://localhost:5173'
Write-Host '  Auth          http://localhost:3003/api/auth/health'
Write-Host '  Orders        http://localhost:3001/api/orders/health'
Write-Host '  Deliveries    http://localhost:3002/api/deliveries/health'
Write-Host '  Notifications http://localhost:3004/api/notifications/health'
Write-Host '  WebSocket     http://localhost:4321/api/websocket/health'
Write-Host 'Para detener todo: cierra las ventanas de cada servicio.'

Start-Sleep -Seconds 6
Start-Process 'http://localhost:5173'
