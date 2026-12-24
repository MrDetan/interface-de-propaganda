Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$script:pidFile = Join-Path $env:TEMP "propaganda_server_pids.json"
$script:tunnelLog = Join-Path $env:TEMP "cloudflared_propaganda.log"
$script:gistId = "06c05ae97551ae8bead964a16730e223"
$workDir = Split-Path -Parent $MyInvocation.MyCommand.Path

function Get-SavedPids {
  if (Test-Path $script:pidFile) {
    try { return Get-Content $script:pidFile -Raw | ConvertFrom-Json } catch {}
  }
  return $null
}

function Test-ServerAlive {
  $pids = Get-SavedPids
  if ($null -ne $pids -and $pids.serverPid) {
    $proc = Get-Process -Id $pids.serverPid -ErrorAction SilentlyContinue
    if ($null -ne $proc) { return $true }
  }
  try {
    $resp = Invoke-WebRequest -Uri "http://localhost:3001/api/health" -TimeoutSec 1 -UseBasicParsing -ErrorAction Stop
    return ($resp.StatusCode -eq 200)
  } catch {
    return $false
  }
}

$form = New-Object System.Windows.Forms.Form
$form.Text = "Servidor Local · Interface de Propaganda"
$form.Size = New-Object System.Drawing.Size(430, 345)
$form.StartPosition = "CenterScreen"
$form.FormBorderStyle = "FixedDialog"
$form.MaximizeBox = $false

$lblStatus = New-Object System.Windows.Forms.Label
$lblStatus.Font = New-Object System.Drawing.Font("Segoe UI", 12, [System.Drawing.FontStyle]::Bold)
$lblStatus.Location = New-Object System.Drawing.Point(20, 18)
$lblStatus.Size = New-Object System.Drawing.Size(380, 28)
$form.Controls.Add($lblStatus)

$lblUrl = New-Object System.Windows.Forms.Label
$lblUrl.Text = "Enlace permanente de la app (siempre el mismo):"
$lblUrl.Font = New-Object System.Drawing.Font("Segoe UI", 9, [System.Drawing.FontStyle]::Bold)
$lblUrl.Location = New-Object System.Drawing.Point(20, 56)
$lblUrl.Size = New-Object System.Drawing.Size(380, 20)
$form.Controls.Add($lblUrl)

$txtUrl = New-Object System.Windows.Forms.TextBox
$txtUrl.Text = "https://mrdetan.github.io/interface-de-propaganda/"
$txtUrl.ReadOnly = $true
$txtUrl.Font = New-Object System.Drawing.Font("Segoe UI", 9)
$txtUrl.Location = New-Object System.Drawing.Point(20, 80)
$txtUrl.Size = New-Object System.Drawing.Size(280, 26)
$form.Controls.Add($txtUrl)

$btnCopy = New-Object System.Windows.Forms.Button
$btnCopy.Text = "Copiar"
$btnCopy.Location = New-Object System.Drawing.Point(308, 79)
$btnCopy.Size = New-Object System.Drawing.Size(90, 26)
$form.Controls.Add($btnCopy)

$lblInfo = New-Object System.Windows.Forms.Label
$lblInfo.Font = New-Object System.Drawing.Font("Segoe UI", 8.5)
$lblInfo.ForeColor = [System.Drawing.Color]::DimGray
$lblInfo.Location = New-Object System.Drawing.Point(20, 118)
$lblInfo.Size = New-Object System.Drawing.Size(380, 38)
$form.Controls.Add($lblInfo)

$btnStart = New-Object System.Windows.Forms.Button
$btnStart.Text = "ENCENDER SERVIDOR"
$btnStart.BackColor = [System.Drawing.Color]::FromArgb(22, 163, 74)
$btnStart.ForeColor = [System.Drawing.Color]::White
$btnStart.FlatStyle = "Flat"
$btnStart.Font = New-Object System.Drawing.Font("Segoe UI", 10, [System.Drawing.FontStyle]::Bold)
$btnStart.Location = New-Object System.Drawing.Point(20, 175)
$btnStart.Size = New-Object System.Drawing.Size(182, 50)
$form.Controls.Add($btnStart)

$btnStop = New-Object System.Windows.Forms.Button
$btnStop.Text = "APAGAR SERVIDOR"
$btnStop.BackColor = [System.Drawing.Color]::FromArgb(220, 38, 38)
$btnStop.ForeColor = [System.Drawing.Color]::White
$btnStop.FlatStyle = "Flat"
$btnStop.Font = New-Object System.Drawing.Font("Segoe UI", 10, [System.Drawing.FontStyle]::Bold)
$btnStop.Location = New-Object System.Drawing.Point(216, 175)
$btnStop.Size = New-Object System.Drawing.Size(182, 50)
$form.Controls.Add($btnStop)

$btnBackup = New-Object System.Windows.Forms.Button
$btnBackup.Text = "CREAR RESPALDO ZIP AHORA (Auto 9:00 PM)"
$btnBackup.BackColor = [System.Drawing.Color]::FromArgb(124, 25, 49)
$btnBackup.ForeColor = [System.Drawing.Color]::White
$btnBackup.FlatStyle = "Flat"
$btnBackup.Font = New-Object System.Drawing.Font("Segoe UI", 9, [System.Drawing.FontStyle]::Bold)
$btnBackup.Location = New-Object System.Drawing.Point(20, 238)
$btnBackup.Size = New-Object System.Drawing.Size(378, 40)
$form.Controls.Add($btnBackup)

$btnBackup.Add_Click({
  try {
    $r = Invoke-RestMethod -Uri "http://localhost:3001/api/backup" -Method Post -TimeoutSec 15
    if ($r.ok) {
      [System.Windows.Forms.MessageBox]::Show("Respaldo guardado en:`n$($r.file)", "Respaldo listo")
    } else {
      [System.Windows.Forms.MessageBox]::Show("Error al respaldar: $($r.error)", "Error")
    }
  } catch {
    [System.Windows.Forms.MessageBox]::Show("Enciende el servidor primero para crear el respaldo.", "Aviso")
  }
})

function Sync-UiState {
  if (Test-ServerAlive) {
    $lblStatus.Text = "Estado: ENCENDIDO"
    $lblStatus.ForeColor = [System.Drawing.Color]::DarkGreen
    $lblInfo.Text = "DB: Propuestas\BaseDatos_Propaganda`nRespaldo auto 9:00 PM: Propuestas\Respaldos_Propaganda"
    $btnStart.Enabled = $false
    $btnStop.Enabled = $true
  } else {
    $lblStatus.Text = "Estado: APAGADO"
    $lblStatus.ForeColor = [System.Drawing.Color]::DarkRed
    $lblInfo.Text = "DB: Propuestas\BaseDatos_Propaganda`nRespaldo auto 9:00 PM: Propuestas\Respaldos_Propaganda"
    $btnStart.Enabled = $true
    $btnStop.Enabled = $false
  }
}

$pollTimer = New-Object System.Windows.Forms.Timer
$pollTimer.Interval = 400
$pollTimer.Add_Tick({
  if (Test-Path $script:tunnelLog) {
    $content = Get-Content $script:tunnelLog -Raw -ErrorAction SilentlyContinue
    if ($content -match 'https://[a-zA-Z0-9.-]+\.trycloudflare\.com') {
      $tunnelUrl = $Matches[0]
      $pollTimer.Stop()
      $lblInfo.Text = "Publicando direccion automatica..."
      $jsonFile = Join-Path $env:TEMP "server.json"
      "{`"serverUrl`":`"$tunnelUrl`"}" | Out-File -FilePath $jsonFile -Encoding utf8 -NoNewline
      Start-Process -FilePath "gh" -ArgumentList "gist edit $($script:gistId) `"$jsonFile`"" -NoNewWindow -Wait
      $pidsNow = Get-SavedPids
      if ($null -ne $pidsNow) {
        @{
          serverPid = $pidsNow.serverPid
          tunnelPid = $pidsNow.tunnelPid
          watchdogPid = $pidsNow.watchdogPid
          tunnelUrl = $tunnelUrl
        } | ConvertTo-Json | Out-File -FilePath $script:pidFile -Encoding utf8
      }
      $lblStatus.Text = "Estado: ENCENDIDO"
      $lblStatus.ForeColor = [System.Drawing.Color]::DarkGreen
      $lblInfo.Text = "Servidor y vigilante activos en segundo plano (puedes cerrar esta ventana)`nBaseDatos_Propaganda | Respaldo auto 9:00 PM"
      $btnStart.Enabled = $false
      $btnStop.Enabled = $true
    }
  }
})

$btnCopy.Add_Click({
  [System.Windows.Forms.Clipboard]::SetText($txtUrl.Text)
  [System.Windows.Forms.MessageBox]::Show("Enlace copiado: $($txtUrl.Text)", "Listo")
})

$btnStart.Add_Click({
  if (-not (Test-ServerAlive)) {
    Get-Process -Name "cloudflared" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    $startupInfo = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{
      ShowWindow = [uint16]0
    }

    $nodeExe = (Get-Command node).Source
    $nodeRes = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
      CommandLine = "`"$nodeExe`" `"$workDir\server\index.mjs`""
      CurrentDirectory = $workDir
      ProcessStartupInformation = $startupInfo
    }
    $serverPid = $nodeRes.ProcessId

    $tunnelPid = $null
    $script:tunnelLog = Join-Path $env:TEMP ("cloudflared_propaganda_" + (Get-Date -Format "yyyyMMddHHmmss") + ".log")
    $cfCmd = Get-Command cloudflared -ErrorAction SilentlyContinue
    if ($null -ne $cfCmd) {
      $lblInfo.Text = "Iniciando tunel automatico..."
      $cfRes = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
        CommandLine = "`"$($cfCmd.Source)`" tunnel --url http://localhost:3001 --logfile `"$($script:tunnelLog)`""
        CurrentDirectory = $workDir
        ProcessStartupInformation = $startupInfo
      }
      $tunnelPid = $cfRes.ProcessId
      $pollTimer.Start()
    } else {
      $lblInfo.Text = "cloudflared no encontrado (solo red local http://localhost:3001)"
    }

    $watchdogPid = $null
    if (Test-Path "$workDir\tunnel_watchdog.ps1") {
      $wdRes = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
        CommandLine = "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$workDir\tunnel_watchdog.ps1`""
        CurrentDirectory = $workDir
        ProcessStartupInformation = $startupInfo
      }
      $watchdogPid = $wdRes.ProcessId
    }

    @{ serverPid = $serverPid; tunnelPid = $tunnelPid; watchdogPid = $watchdogPid; tunnelUrl = $null } | ConvertTo-Json | Out-File -FilePath $script:pidFile -Encoding utf8
    $lblStatus.Text = "Estado: ENCENDIDO"
    $lblStatus.ForeColor = [System.Drawing.Color]::DarkGreen
    $btnStart.Enabled = $false
    $btnStop.Enabled = $true
  }
})

$btnStop.Add_Click({
  $pollTimer.Stop()
  $pids = Get-SavedPids
  if (Test-Path $script:pidFile) { Remove-Item $script:pidFile -Force -ErrorAction SilentlyContinue }
  if ($null -ne $pids) {
    if ($pids.watchdogPid) { taskkill /PID $pids.watchdogPid /T /F 2>$null | Out-Null }
    if ($pids.serverPid) { taskkill /PID $pids.serverPid /T /F 2>$null | Out-Null }
    if ($pids.tunnelPid) { taskkill /PID $pids.tunnelPid /T /F 2>$null | Out-Null }
  }
  # Respaldo por si se inicio antes de guardar PID
  Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -like "*server/index.mjs*" } |
    ForEach-Object { taskkill /PID $_.ProcessId /T /F 2>$null | Out-Null }
  Get-Process -Name "cloudflared" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

  if (Test-Path $script:pidFile) { Remove-Item $script:pidFile -Force -ErrorAction SilentlyContinue }
  Sync-UiState
})

Sync-UiState
[void]$form.ShowDialog()
