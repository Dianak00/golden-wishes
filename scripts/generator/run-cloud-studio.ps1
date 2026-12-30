param(
    [switch]$Setup,
    [switch]$Schedule,
    [switch]$ConnectStudio,
    [ValidateSet(1,2)][int]$Count=2,
    [string]$Time='10:00',
    [string]$OutputDir="$env:USERPROFILE\GoldenWishes_Generated"
)
$ErrorActionPreference='Stop'
$state=Join-Path $env:LOCALAPPDATA 'GoldenWishes\cloud-art'
$queue="$env:USERPROFILE\GoldenWishes_Premium_Queue"
New-Item -ItemType Directory -Force -Path $state,$queue,$OutputDir | Out-Null
$OutputDir=(Resolve-Path -LiteralPath $OutputDir).Path
$lock=[IO.File]::Open((Join-Path $state 'run.lock'),[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
try {
    docker image inspect golden-wishes-generator:v1 --format '{{.Id}}'
    if($LASTEXITCODE -ne 0){throw 'Start Docker Desktop. The existing Golden Wishes generator image is required.'}
    # Ensure offline quality gate is installed before any cloud quota is consumed.
    docker run --rm --network none --entrypoint tesseract golden-wishes-generator:v1 --version | Out-Null
    if($LASTEXITCODE -ne 0){throw 'Artwork quality checker missing. Rebuild the generator Docker image first; no AI requests made.'}
    $accountFile=Join-Path $state 'account.txt'
    $tokenFile=Join-Path $state 'token.dpapi'
    if($Setup){
        $plan=Read-Host 'Confirm that your Cloudflare account is on Workers Free (type FREE)'
        if($plan -cne 'FREE'){throw 'Stopped: no paid-plan usage is authorized.'}
        $account=(Read-Host 'Cloudflare Account ID').Trim()
        if($account -notmatch '^[0-9a-fA-F]{32}$'){throw 'Invalid Cloudflare Account ID.'}
        $token=Read-Host 'Cloudflare Workers AI API token (hidden)' -AsSecureString
        if($token.Length -eq 0){throw 'Empty token.'}
        Set-Content -LiteralPath $accountFile -Value $account -Encoding ASCII -NoNewline
        Set-Content -LiteralPath $tokenFile -Value (ConvertFrom-SecureString $token) -Encoding ASCII -NoNewline
        $token=$null
    }
    if(!(Test-Path -LiteralPath $accountFile) -or !(Test-Path -LiteralPath $tokenFile)){throw 'Run with -Setup once.'}
    $account=(Get-Content -LiteralPath $accountFile -Raw).Trim()
    $secure=Get-Content -LiteralPath $tokenFile -Raw | ConvertTo-SecureString
    try {
        $plain=[Net.NetworkCredential]::new('',$secure).Password
        $inputJson=@{account=$account;token=$plain;freePlanConfirmed=$true}|ConvertTo-Json -Compress
        $inputJson | node (Join-Path $PSScriptRoot 'cloud-art.mjs') $queue (Get-Date -Format 'yyyy-MM-dd') $Count
        if($LASTEXITCODE -ne 0){throw 'Cloud artwork generation failed. Nothing published; no automatic API retry.'}
    }finally{$plain=$null;$inputJson=$null;$secure=$null}
    # Existing renderer creates the full commercial bundle; existing importer
    # imports only private premium drafts under the administrator's session.
    & (Join-Path $PSScriptRoot 'connect-studio.ps1') -Generate -Count $Count -OutputDir $OutputDir -Connect:($Setup -or $ConnectStudio)
    if($LASTEXITCODE -ne 0){throw 'Private Studio import failed.'}
    if($Schedule){
        $at=[datetime]::ParseExact($Time,'HH:mm',[Globalization.CultureInfo]::InvariantCulture)
        $installed=Join-Path $state 'runner'
        New-Item -ItemType Directory -Force -Path $installed | Out-Null
        if($PSScriptRoot -ne $installed){
            foreach($f in @('run-cloud-studio.ps1','cloud-art.mjs','connect-studio.ps1','studio-import.mjs','run-commercial.ps1','commercial_render.py','jewel_motion.py','jewel-2027.webp','gift_motion.py','stardust_motion.py','gift_open_motion.py','gift-stage-v6.webp','gift-lid-v6.webp','gift-body.webp','gift-lid.webp','gift-butterfly.webp','gift-title.ttf','gift-font-OFL.txt')){
                Copy-Item -LiteralPath (Join-Path $PSScriptRoot $f) -Destination $installed -Force
            }
        }
        $script=Join-Path $installed 'run-cloud-studio.ps1'
        $arg="-NoProfile -ExecutionPolicy Bypass -File `"$script`" -Count $Count -OutputDir `"$OutputDir`""
        $action=New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arg
        $trigger=New-ScheduledTaskTrigger -Daily -At $at
        $settings=New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
        $principal=New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
        Register-ScheduledTask -TaskName 'Golden Wishes Generator' -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
        Write-Host "Daily cloud artwork and private Studio import scheduled at $Time. Max $Count requests per day. No publication."
    }
}finally{$lock.Dispose()}
