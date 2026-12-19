param(
    [ValidateSet("christmas","new-year")][string]$Theme = "christmas",
    [ValidateRange(12,30)][int]$Steps = 20,
    [ValidateSet(1,2)][int]$Slot = 1,
    [string]$Date = (Get-Date -Format 'yyyy-MM-dd'),
    [switch]$Build
)
$ErrorActionPreference = 'Stop'
$Tag = 'golden-wishes-ai:v1'
$base = "$env:USERPROFILE\GoldenWishes_AI"
$models = Join-Path $base 'models'
$backgrounds = Join-Path $base 'backgrounds'
$out = "$env:USERPROFILE\GoldenWishes_Generated"
foreach ($dir in @($models,$backgrounds,$out)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }

docker info --format '{{.ServerVersion}}'
if ($LASTEXITCODE -ne 0) { throw 'Start Docker Desktop and try again.' }
$image = docker image ls --filter "reference=$Tag" --format '{{.Repository}}:{{.Tag}}'
if ($LASTEXITCODE -ne 0) { throw 'Could not inspect Docker images' }
if ($Build -or -not ($image -contains $Tag)) {
    docker build -f (Join-Path $PSScriptRoot 'Dockerfile.ai') -t $Tag $PSScriptRoot
    if ($LASTEXITCODE -ne 0) { throw 'AI image build failed' }
}
# Download model files only; subsequent creative generation is network-isolated.
docker run --rm --mount "type=bind,source=$models,target=/models" $Tag --prepare
if ($LASTEXITCODE -ne 0) { throw 'Model download failed' }
docker run --rm --network none --mount "type=bind,source=$models,target=/models,readonly" --mount "type=bind,source=$backgrounds,target=/backgrounds" --mount "type=bind,source=$out,target=/out" $Tag --theme $Theme --steps $Steps --slot $Slot --date $Date
if ($LASTEXITCODE -ne 0) { throw 'AI generation failed. Nothing published.' }
Write-Host "AI test complete. Private products: $out"
explorer.exe $out
