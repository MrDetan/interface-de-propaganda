$pidFile = Join-Path $env:TEMP "propaganda_server_pids.json"
$gistId = "06c05ae97551ae8bead964a16730e223"
$workDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$failCount = 0

function Save-Pids($obj) {
  $obj | ConvertTo-Json | Out-File -FilePath $pidFile -Encoding utf8
}

function Start-NewTunnel($pidsObj) {
  Get-Process -Name "cloudflared" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 400
  $cfCmd = Get-Command cloudflared -ErrorAction SilentlyContinue
  if ($null -eq $cfCmd) { return $pidsObj }

  $logPath = Join-Path $env:TEMP ("cloudflared_propaganda_" + (Get-Date -Format "yyyyMMddHHmmss") + ".log")
  $startupInfo = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ ShowWindow = [uint16]0 }
  $cfRes = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
    CommandLine = "`"$($cfCmd.Source)`" tunnel --url http://localhost:3001 --logfile `"$logPath`""
    CurrentDirectory = $workDir
    ProcessStartupInformation = $startupInfo
  }
  $newTunnelPid = $cfRes.ProcessId
  $newUrl = $null

  for ($i = 0; $i -lt 50; $i++) {
    Start-Sleep -Milliseconds 500
    if (-not (Test-Path $pidFile)) { return $pidsObj }
    if (Test-Path $logPath) {
      $content = Get-Content $logPath -Raw -ErrorAction SilentlyContinue
      if ($content -match 'https://[a-zA-Z0-9.-]+\.trycloudflare\.com') {
        $newUrl = $Matches[0]
        break
      }
    }
  }

  if ($newUrl) {
    $jsonFile = Join-Path $env:TEMP "server.json"
    "{`"serverUrl`":`"$newUrl`"}" | Out-File -FilePath $jsonFile -Encoding utf8 -NoNewline
    Start-Process -FilePath "gh" -ArgumentList "gist edit $gistId `"$jsonFile`"" -NoNewWindow -Wait
  }

  $updated = @{
    serverPid = $pidsObj.serverPid
    tunnelPid = $newTunnelPid
    watchdogPid = $pidsObj.watchdogPid
    tunnelUrl = if ($newUrl) { $newUrl } else { $pidsObj.tunnelUrl }
  }
  Save-Pids $updated
  return $updated
}

Start-Sleep -Seconds 20

while (Test-Path $pidFile) {
  try {
    $pids = Get-Content $pidFile -Raw | ConvertFrom-Json
  } catch {
    Start-Sleep -Seconds 10
    continue
  }

  if (-not $pids.serverPid) { break }
  $srvProc = Get-Process -Id $pids.serverPid -ErrorAction SilentlyContinue
  if ($null -eq $srvProc) { break }

  $localOk = $false
  try {
    $rLocal = Invoke-WebRequest -Uri "http://localhost:3001/api/health" -TimeoutSec 3 -UseBasicParsing -ErrorAction Stop
    $localOk = ($rLocal.StatusCode -eq 200)
  } catch {
    $localOk = $false
  }

  $tunnelAlive = $false
  if ($pids.tunnelPid) {
    $tProc = Get-Process -Id $pids.tunnelPid -ErrorAction SilentlyContinue
    if ($null -ne $tProc) { $tunnelAlive = $true }
  }

  $remoteOk = $true
  if ($tunnelAlive -and $pids.tunnelUrl) {
    try {
      $rRemote = Invoke-WebRequest -Uri "$($pids.tunnelUrl)/api/health" -TimeoutSec 6 -UseBasicParsing -ErrorAction Stop
      $remoteOk = ($rRemote.StatusCode -eq 200)
    } catch {
      $remoteOk = $false
    }
  }

  if ($localOk -and (-not $tunnelAlive -or -not $remoteOk)) {
    $failCount++
    if (-not $tunnelAlive -or $failCount -ge 2) {
      $failCount = 0
      $pids = Start-NewTunnel $pids
    }
  } else {
    $failCount = 0
  }

  Start-Sleep -Seconds 25
}
