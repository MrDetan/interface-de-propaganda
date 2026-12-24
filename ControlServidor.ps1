Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$script:serverProc = $null
$workDir = Split-Path -Parent $MyInvocation.MyCommand.Path

$form = New-Object System.Windows.Forms.Form
$form.Text = "Servidor Local · Interface de Propaganda"
$form.Size = New-Object System.Drawing.Size(380, 230)
$form.StartPosition = "CenterScreen"
$form.FormBorderStyle = "FixedDialog"
$form.MaximizeBox = $false

$lblStatus = New-Object System.Windows.Forms.Label
$lblStatus.Text = "Estado: APAGADO"
$lblStatus.Font = New-Object System.Drawing.Font("Segoe UI", 12, [System.Drawing.FontStyle]::Bold)
$lblStatus.ForeColor = [System.Drawing.Color]::DarkRed
$lblStatus.Location = New-Object System.Drawing.Point(20, 20)
$lblStatus.Size = New-Object System.Drawing.Size(330, 30)
$form.Controls.Add($lblStatus)

$lblInfo = New-Object System.Windows.Forms.Label
$lblInfo.Text = "Puerto local: http://localhost:3001`nDatos y fotos en: server\data\"
$lblInfo.Font = New-Object System.Drawing.Font("Segoe UI", 9)
$lblInfo.Location = New-Object System.Drawing.Point(20, 55)
$lblInfo.Size = New-Object System.Drawing.Size(330, 40)
$form.Controls.Add($lblInfo)

$btnStart = New-Object System.Windows.Forms.Button
$btnStart.Text = "ENCENDER SERVIDOR"
$btnStart.BackColor = [System.Drawing.Color]::FromArgb(22, 163, 74)
$btnStart.ForeColor = [System.Drawing.Color]::White
$btnStart.FlatStyle = "Flat"
$btnStart.Font = New-Object System.Drawing.Font("Segoe UI", 10, [System.Drawing.FontStyle]::Bold)
$btnStart.Location = New-Object System.Drawing.Point(20, 115)
$btnStart.Size = New-Object System.Drawing.Size(160, 48)
$form.Controls.Add($btnStart)

$btnStop = New-Object System.Windows.Forms.Button
$btnStop.Text = "APAGAR SERVIDOR"
$btnStop.BackColor = [System.Drawing.Color]::FromArgb(220, 38, 38)
$btnStop.ForeColor = [System.Drawing.Color]::White
$btnStop.FlatStyle = "Flat"
$btnStop.Enabled = $false
$btnStop.Font = New-Object System.Drawing.Font("Segoe UI", 10, [System.Drawing.FontStyle]::Bold)
$btnStop.Location = New-Object System.Drawing.Point(190, 115)
$btnStop.Size = New-Object System.Drawing.Size(160, 48)
$form.Controls.Add($btnStop)

$btnStart.Add_Click({
  if ($null -eq $script:serverProc -or $script:serverProc.HasExited) {
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = "node"
    $psi.Arguments = "server/index.mjs"
    $psi.WorkingDirectory = $workDir
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $script:serverProc = [System.Diagnostics.Process]::Start($psi)

    $lblStatus.Text = "Estado: ENCENDIDO (http://localhost:3001)"
    $lblStatus.ForeColor = [System.Drawing.Color]::DarkGreen
    $btnStart.Enabled = $false
    $btnStop.Enabled = $true
  }
})

$btnStop.Add_Click({
  if ($null -ne $script:serverProc -and -not $script:serverProc.HasExited) {
    $script:serverProc.Kill()
    $script:serverProc = $null
  }
  $lblStatus.Text = "Estado: APAGADO"
  $lblStatus.ForeColor = [System.Drawing.Color]::DarkRed
  $btnStart.Enabled = $true
  $btnStop.Enabled = $false
})

$form.Add_FormClosing({
  if ($null -ne $script:serverProc -and -not $script:serverProc.HasExited) {
    $script:serverProc.Kill()
  }
})

[void]$form.ShowDialog()
