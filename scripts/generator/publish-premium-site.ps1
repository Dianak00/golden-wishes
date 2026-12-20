param(
    [string[]]$ApprovedSlugs=@('gw-generated-cloud-2026-12-20-1-christmas-motion-v2','gw-generated-cloud-2026-12-20-2-birthday-motion-v2'),
    [string]$OutputDir="$env:USERPROFILE\GoldenWishes_Generated"
)
$ErrorActionPreference='Stop'
Push-Location (Join-Path $PSScriptRoot '..\..')
try{
    $exe=Join-Path $env:LOCALAPPDATA 'GoldenWishes\gumroad-cli\gumroad.exe'
    if(!(Test-Path -LiteralPath $exe)){throw 'Gumroad CLI is missing.'}
    if(!(Test-Path 'node_modules\vite')){npm.cmd ci;if($LASTEXITCODE -ne 0){throw 'Install failed.'}}
    $env:VITE_ASSET_MANAGEMENT_MODE='enabled'
    $env:VITE_PRODUCT_REVIEW_MODE='enabled'
    $env:VITE_PINTEREST_PLANNING_MODE='enabled'
    $env:VITE_GUMROAD_READ_MODE='enabled'
    $env:VITE_PRODUCT_UNPUBLISH_MODE='enabled'
    npm.cmd run build
    if($LASTEXITCODE -ne 0){throw 'Build failed.'}
    node (Join-Path $PSScriptRoot 'publish-premium-site.mjs') $exe $OutputDir @ApprovedSlugs
    if($LASTEXITCODE -ne 0){throw 'Verification failed; site has not been deployed.'}
    npm.cmd run deploy
    if($LASTEXITCODE -ne 0){throw 'Deployment failed.'}
    Write-Host 'Published website catalog with verified Gumroad purchase links. No buyer ZIPs or new Gumroad listings published.'
}finally{Pop-Location}
