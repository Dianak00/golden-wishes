param(
    [ValidateRange(1,2)][int]$Count = 2,
    [string]$OutputDir = "$env:USERPROFILE\GoldenWishes_Generated",
    [string]$Date = (Get-Date -Format 'yyyy-MM-dd'),
    [switch]$Build,
    [switch]$Schedule,
    [string]$Time = '10:00'
)
$ErrorActionPreference = 'Stop'
$Tag = 'golden-wishes-generator:v2'
docker info --format '{{.ServerVersion}}'
if ($LASTEXITCODE -ne 0) { throw 'Start Docker Desktop and try again.' }
$image = docker image ls --filter "reference=$Tag" --format '{{.Repository}}:{{.Tag}}'
if ($LASTEXITCODE -ne 0) { throw 'Could not inspect Docker images' }
if ($Build -or -not ($image -contains $Tag)) {
    docker build -t $Tag $PSScriptRoot
    if ($LASTEXITCODE -ne 0) { throw 'Generator image build failed' }
}
New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null
$OutputDir = (Resolve-Path $OutputDir).Path
docker run --rm --network none --mount "type=bind,source=$OutputDir,target=/out" $Tag --out /out --date $Date --count $Count
if ($LASTEXITCODE -ne 0) { throw 'Generation failed' }
Write-Host "Generated products: $OutputDir"
if ($Schedule) {
    $at = [datetime]::ParseExact($Time,'HH:mm',[Globalization.CultureInfo]::InvariantCulture)
    # The scheduled job uses the same pinned local image and never publishes.
    $installed = Join-Path $env:LOCALAPPDATA 'GoldenWishes\generator-v2'
    New-Item -ItemType Directory -Force -Path $installed | Out-Null
    if ($PSScriptRoot -ne $installed) {
        Copy-Item (Join-Path $PSScriptRoot 'run.ps1'),(Join-Path $PSScriptRoot 'generate.py'),(Join-Path $PSScriptRoot 'photo_render.py'),(Join-Path $PSScriptRoot 'Dockerfile') -Destination $installed -Force
    }
    $script = Join-Path $installed 'run.ps1'
    $arg = "-NoProfile -ExecutionPolicy Bypass -File `"$script`" -Count $Count -OutputDir `"$OutputDir`""
    $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arg
    $trigger = New-ScheduledTaskTrigger -Daily -At $at
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
    $principal = New-ScheduledTaskPrincipal -UserId ([System.Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
    Register-ScheduledTask -TaskName 'Golden Wishes Generator' -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
    Write-Host "Daily generation at $Time registered. Keep Docker Desktop running and Windows signed in."
}
