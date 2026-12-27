param(
    [string]$PackPath,
    [ValidateRange(1,10)][int]$Count = 2,
    [string]$QueueDir = "$env:USERPROFILE\GoldenWishes_Premium_Queue",
    [string]$OutputDir = "$env:USERPROFILE\GoldenWishes_Generated",
    [switch]$Schedule,
    [string]$Time = '10:00'
)
$ErrorActionPreference = 'Stop'
$Tag = 'golden-wishes-generator:v1'
New-Item -ItemType Directory -Force -Path $QueueDir,$OutputDir | Out-Null
$QueueDir = (Resolve-Path $QueueDir).Path
$OutputDir = (Resolve-Path $OutputDir).Path
if ($PackPath) {
    $pack = (Resolve-Path -LiteralPath $PackPath).Path
    $hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $pack).Hash
    $target = Join-Path $QueueDir $hash
    if (-not (Test-Path $target)) {
        $temp = Join-Path ([System.IO.Path]::GetTempPath()) ("gw-pack-" + [guid]::NewGuid().ToString())
        try {
            Expand-Archive -LiteralPath $pack -DestinationPath $temp
            Move-Item -LiteralPath $temp -Destination $target
        } finally { if (Test-Path $temp) { Remove-Item -LiteralPath $temp -Recurse -Force } }
    }
}
docker image inspect $Tag --format '{{.Id}}'
if ($LASTEXITCODE -ne 0) { throw 'Start Docker Desktop; the existing generator image is required.' }
docker run --rm --network none --entrypoint python3 --mount "type=bind,source=$PSScriptRoot,target=/app,readonly" --mount "type=bind,source=$QueueDir,target=/queue,readonly" --mount "type=bind,source=$OutputDir,target=/out" $Tag /app/commercial_render.py --queue /queue --out /out --count $Count
if ($LASTEXITCODE -ne 0) { throw 'Premium generation failed.' }
Write-Host "Generated products: $OutputDir"
if ($Schedule) {
    $at = [datetime]::ParseExact($Time,'HH:mm',[Globalization.CultureInfo]::InvariantCulture)
    $installed = Join-Path $env:LOCALAPPDATA 'GoldenWishes\commercial-v1'
    New-Item -ItemType Directory -Force -Path $installed | Out-Null
    if ($PSScriptRoot -ne $installed) {
        Copy-Item (Join-Path $PSScriptRoot 'run-commercial.ps1'),(Join-Path $PSScriptRoot 'commercial_render.py'),(Join-Path $PSScriptRoot 'jewel_motion.py'),(Join-Path $PSScriptRoot 'jewel-2027.webp'),(Join-Path $PSScriptRoot 'gift_motion.py'),(Join-Path $PSScriptRoot 'stardust_motion.py'),(Join-Path $PSScriptRoot 'gift_open_motion.py'),(Join-Path $PSScriptRoot 'gift-stage-v6.webp'),(Join-Path $PSScriptRoot 'gift-lid-v6.webp'),(Join-Path $PSScriptRoot 'gift-body.webp'),(Join-Path $PSScriptRoot 'gift-lid.webp'),(Join-Path $PSScriptRoot 'gift-butterfly.webp'),(Join-Path $PSScriptRoot 'gift-title.ttf'),(Join-Path $PSScriptRoot 'gift-font-OFL.txt') -Destination $installed -Force
    }
    $script = Join-Path $installed 'run-commercial.ps1'
    $arg = "-NoProfile -ExecutionPolicy Bypass -File `"$script`" -Count $Count -QueueDir `"$QueueDir`" -OutputDir `"$OutputDir`""
    $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arg
    $trigger = New-ScheduledTaskTrigger -Daily -At $at
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
    $principal = New-ScheduledTaskPrincipal -UserId ([System.Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
    Register-ScheduledTask -TaskName 'Golden Wishes Generator' -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
    Write-Host "Premium queue scheduled at $Time; no publication. Empty queue produces nothing."
}
