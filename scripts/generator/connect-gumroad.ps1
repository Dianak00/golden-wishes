param(
    [switch]$Setup,
    [switch]$CreateDrafts,
    [switch]$RecoverMissing,
    [switch]$ThumbnailPlan,
    [switch]$AddThumbnails,
    [string]$Store='dseller',
    [string]$OutputDir="$env:USERPROFILE\GoldenWishes_Generated"
)
$ErrorActionPreference='Stop'
$dir=Join-Path $env:LOCALAPPDATA 'GoldenWishes\gumroad-cli'
$exe=Join-Path $dir 'gumroad.exe'
if(!(Test-Path -LiteralPath $exe)){
    if(!$Setup){throw 'Run with -Setup first.'}
    if([Environment]::Is64BitOperatingSystem -ne $true){throw '64-bit Windows required.'}
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
    $arch=if($env:PROCESSOR_ARCHITECTURE -eq 'ARM64'){'arm64'}else{'amd64'}
    $zip=Join-Path $dir 'gumroad-cli.zip'
    Write-Host 'Downloading the official Gumroad CLI...'
    $release=Invoke-RestMethod -Uri 'https://api.github.com/repos/antiwork/gumroad-cli/releases/latest' -Headers @{'User-Agent'='Golden-Wishes-Studio'}
    $asset=@($release.assets | Where-Object {$_.name -eq "gumroad-cli_windows_$arch.zip"})
    if($asset.Count -ne 1 -or $asset[0].browser_download_url -notlike 'https://github.com/antiwork/gumroad-cli/releases/download/*'){throw 'Official release asset not found.'}
    Invoke-WebRequest -UseBasicParsing -Uri $asset[0].browser_download_url -OutFile $zip
    if($asset[0].digest -match '^sha256:([0-9a-fA-F]{64})$'){
        if((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $Matches[1]){throw 'Gumroad CLI checksum mismatch.'}
    }else{throw 'Official release has no SHA256 digest; installation stopped.'}
    Expand-Archive -LiteralPath $zip -DestinationPath $dir -Force
    Remove-Item -LiteralPath $zip
}
if(!(Test-Path -LiteralPath $exe)){throw 'Official gumroad.exe is missing.'}
if($Setup){
    Write-Host 'Sign in to DSeller in the official Gumroad authorization page and review its permissions.'
    & $exe auth login
    if($LASTEXITCODE -ne 0){throw 'Gumroad sign-in failed.'}
}
if(($ThumbnailPlan -or $AddThumbnails) -and ($CreateDrafts -or $RecoverMissing -or $Setup)){throw 'Thumbnail mode must run separately from draft creation.'}
if($ThumbnailPlan -or $AddThumbnails){
    node (Join-Path $PSScriptRoot 'gumroad-drafts.mjs') $exe $OutputDir $Store '--thumbnail-plan'
    if($LASTEXITCODE -ne 0){throw 'Thumbnail plan stopped; nothing uploaded.'}
    if(!$AddThumbnails){return}
    $confirm=Read-Host 'Type THUMBNAILS to add only missing thumbnails listed above; no product publication or price changes'
    if($confirm -cne 'THUMBNAILS'){throw 'Stopped without changes.'}
    node (Join-Path $PSScriptRoot 'gumroad-drafts.mjs') $exe $OutputDir $Store '--apply-thumbnails'
    if($LASTEXITCODE -ne 0){throw 'Some thumbnail checks failed; inspect results above.'}
    return
}
$mode=if($CreateDrafts){'--create-drafts'}else{'--dry-run'}
$recovery=@()
if($RecoverMissing){
    if(!$CreateDrafts){throw 'Recovery requires -CreateDrafts.'}
    $confirm=Read-Host 'Only after checking Gumroad Products and confirming the failed Christmas draft is absent, type RETRY'
    if($confirm -cne 'RETRY'){throw 'Stopped without changes.'}
    $recovery=@('--recover-missing')
}
node (Join-Path $PSScriptRoot 'gumroad-drafts.mjs') $exe $OutputDir $Store $mode @recovery
if($LASTEXITCODE -ne 0){throw 'Gumroad draft preparation stopped. No automatic retry.'}

