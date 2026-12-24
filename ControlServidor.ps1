Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$script:serverProc = $null
$script:tunnelProc = $null
$script:tunnelLog = Join-Path $env:TEMP "cloudflared_propaganda.log"
$script:gistId = "06c05ae97551ae8bead964a16730e223"
$workDir = Split-Path -Parent $MyInvocation.MyCommand.Path

$form = New-Object System.Windows.Forms.Form
$form.Text = "Servidor Local · Interface de Propaganda"
$form.Size = New-Object System.Drawing.Size(430, 300)
$form.StartPosition = "CenterScreen"
$form.FormBorderStyle = "FixedDialog"
$form.MaximizeBox = $false

$lblStatus = New-Object System.Windows.Forms.Label
$lblStatus.Text = "Estado: APAGADO"
$lblStatus.Font = New-Object System.Drawing.Font("Segoe UI", 12, [System.Drawing.FontStyle]::Bold)
$lblStatus.ForeColor = [System.Drawing.Color]::DarkRed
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
$lblInfo.Text = "Auto-conexion: Esperando encendido...`nDatos y fotos en: server\data\"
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
$btnStop.Enabled = $false
$btnStop.Font = New-Object System.Drawing.Font("Segoe UI", 10, [System.Drawing.FontStyle]::Bold)
$btnStop.Location = New-Object System.Drawing.Point(216, 175)
$btnStop.Size = New-Object System.Drawing.Size(182, 50)
$form.Controls.Add($btnStop)

$pollTimer = New-Object System.Windows.Forms.Timer
$pollTimer.Interval = 1000
$pollTimer.Add_Tick({
  if (Test-Path $script:tunnelLog) {
    $content = Get-Content $script:tunnelLog -Raw -ErrorAction SilentlyContinue
    if ($content -match 'https://[a-zA-Z0-9-]+\.trycloudflare\.com') {
      $tunnelUrl = $Matches[0]
      $pollTimer.Stop()
      $lblInfo.Text = "Publicando direccion automatica..."
      $jsonFile = Join-Path $env:TEMP "server.json"
      "{`"serverUrl`":`"$tunnelUrl`"}" | Out-File -FilePath $jsonFile -Encoding utf8 -NoNewline
      Start-Process -FilePath "gh" -ArgumentList "gist edit $($script:gistId) `"$jsonFile`"" -NoNewWindow -Wait
      $lblInfo.Text = "Auto-conexion lista: telefonos conectados automaticamente`nDatos y fotos en: server\data\"
    }
  }
})

$btnCopy.Add_Click({
  [System.Windows.Forms.Clipboard]::SetText($txtUrl.Text)
  [System.Windows.Forms.MessageBox]::Show("Enlace copiado: $($txtUrl.Text)", "Listo")
})

$btnStart.Add_Click({
  if ($null -eq $script:serverProc -or $script:serverProc.HasExited) {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = "node"
    $psi.Arguments = "server/index.mjs"
    $psi.WorkingDirectory = $workDir
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $script:serverProc = [System.Diagnostics.Process]::Start($psi)

    if (Test-Path $script:tunnelLog) { Remove-Item $script:tunnelLog -Force -ErrorAction SilentlyContinue }
    $cfCmd = Get-Command cloudflared -ErrorAction SilentlyContinue
    if ($null -ne $cfCmd) {
      $lblInfo.Text = "Iniciando tunel automatico..."
      $tPsi = New-Object System.Diagnostics.ProcessStartInfo
      $tPsi.FileName = "cmd.exe"
      $tPsi.Arguments = "/c cloudflared tunnel --url http://localhost:3001 > `"$($script:tunnelLog)`" 2>&1"
      $tPsi.WorkingDirectory = $workDir
      $tPsi.UseShellExecute = $false
      $tPsi.CreateNoWindow = $true
      $script:tunnelProc = [System.Diagnostics.Process]::Start($tPsi)
      $pollTimer.Start()
    } else {
      $lblInfo.Text = "cloudflared no encontrado (solo red local http://localhost:3001)"
    }

    $lblStatus.Text = "Estado: ENCENDIDO"
    $lblStatus.ForeColor = [System.Drawing.Color]::DarkGreen
    $btnStart.Enabled = $false
    $btnStop.Enabled = $true
  }
})

function Stop-All {
  $pollTimer.Stop()
  if ($null -ne $script:serverProc -and -not $script:serverProc.HasExited) {
    $script:serverProc.Kill()
    $script:serverProc = $null
  }
  if ($null -ne $script:tunnelProc -and -not $script:tunnelProc.HasExited) {
    taskkill /PID $script:tunnelProc.Id /T /F | Out-Null
    $script:tunnelProc = $null
  }
}

$btnStop.Add_Click({
  Stop-All
  $lblStatus.Text = "Estado: APAGADO"
  $lblStatus.ForeColor = [System.Drawing.Color]::DarkRed
  $lblInfo.Text = "Auto-conexion: Servidor apagado`nDatos y fotos en: server\data\"
  $btnStart.Enabled = $true
  $btnStop.Enabled = $false
})

$form.Add_FormClosing({
  Stop-All
})

[void]$form.ShowDialog()
