param(
    [string]$PackPath,
    [string]$OutputDir = "$env:USERPROFILE\GoldenWishes_Generated",
    [switch]$Connect,
    [switch]$Schedule,
    [switch]$Generate,
    [ValidateRange(1,10)][int]$Count = 2,
    [string]$Time = '10:00'
)
$ErrorActionPreference='Stop'
$Url='https://qgqtfagmcgrcefcfhwra.supabase.co'
$Key='sb_publishable__8qCCItarLtnoDrHY9YN9Q_wvW8Ehdo'
$State=Join-Path $env:LOCALAPPDATA 'GoldenWishes\studio-connection'
New-Item -ItemType Directory -Force -Path $State,$OutputDir | Out-Null
$OutputDir=(Resolve-Path $OutputDir).Path
$SessionFile=Join-Path $State 'refresh.dpapi'
$next=Join-Path $State 'refresh.next'
function Commit-RefreshFile {
    # Windows PowerShell 5.1 can marshal a null backup path as an empty string.
    # Use a real backup path on the same volume for atomic replacement.
    if(Test-Path -LiteralPath $SessionFile){
        $backup=Join-Path $State ('refresh-backup-'+[guid]::NewGuid().ToString('N')+'.dpapi')
        [IO.File]::Replace($next,$SessionFile,$backup)
        Remove-Item -LiteralPath $backup -Force -ErrorAction SilentlyContinue
    }else{[IO.File]::Move($next,$SessionFile)}
}
# Avoid simultaneous scheduled/manual refresh and import.
$lock=[System.IO.File]::Open((Join-Path $State 'run.lock'),[System.IO.FileMode]::OpenOrCreate,[System.IO.FileAccess]::ReadWrite,[System.IO.FileShare]::None)
try {
    if ($PackPath) {
        $temp=Join-Path ([IO.Path]::GetTempPath()) ('gw-studio-'+[guid]::NewGuid())
        try {
            Expand-Archive -LiteralPath (Resolve-Path -LiteralPath $PackPath).Path -DestinationPath $temp
            Get-ChildItem -LiteralPath $temp -Directory | Where-Object { $_.Name -match '^premium-[a-z0-9-]+-motion-v2$' } | ForEach-Object {
                $target=Join-Path $OutputDir $_.Name
                if (-not (Test-Path -LiteralPath $target)) { Move-Item -LiteralPath $_.FullName -Destination $target }
            }
        } finally { if(Test-Path -LiteralPath $temp){Remove-Item -LiteralPath $temp -Recurse -Force} }
    }
    if ($Generate) {
        & (Join-Path $PSScriptRoot 'run-commercial.ps1') -Count $Count -OutputDir $OutputDir
        if ($LASTEXITCODE -ne 0) { throw 'Generator failed; nothing imported.' }
    }
    node (Join-Path $PSScriptRoot 'studio-import.mjs') $OutputDir --dry-run
    if ($LASTEXITCODE -ne 0) { throw 'Package validation failed; nothing imported.' }
    $headers=@{apikey=$Key}
    # A previous failed atomic replace may have left the already rotated token.
    # Restore the newer DPAPI-encrypted session before contacting Supabase again.
    if(-not $Connect -and (Test-Path -LiteralPath $next)){
        $pendingSecure=Get-Content -LiteralPath $next -Raw | ConvertTo-SecureString
        if($pendingSecure.Length -eq 0){throw 'Pending session is empty; reconnect with -Connect.'}
        $pendingSecure=$null
        Commit-RefreshFile
        Write-Host 'Recovered pending encrypted Studio session.'
    }
    if ($Connect -or -not (Test-Path -LiteralPath $SessionFile)) {
        if (-not $Connect) { throw 'Connect once with -Connect in an interactive PowerShell.' }
        Write-Host 'Connect your existing Golden Wishes Studio administrator account.'
        $email=(Read-Host 'Studio admin email').Trim()
        $password=Read-Host 'Studio admin password (hidden)' -AsSecureString
        if(!$email -or $password.Length -eq 0){throw 'Sign-in cancelled.'}
        $payload=@{email=$email;password=[Net.NetworkCredential]::new('',$password).Password}|ConvertTo-Json -Compress
        try { $session=Invoke-RestMethod -Uri "$Url/auth/v1/token?grant_type=password" -Headers $headers -Method Post -ContentType 'application/json' -Body $payload }
        finally { $payload=$null;$password=$null }
    }else{
        $secure=Get-Content -LiteralPath $SessionFile -Raw | ConvertTo-SecureString
        $refresh=[System.Net.NetworkCredential]::new('',$secure).Password
        try { $session=Invoke-RestMethod -Uri "$Url/auth/v1/token?grant_type=refresh_token" -Headers $headers -Method Post -ContentType 'application/json' -Body (@{refresh_token=$refresh}|ConvertTo-Json -Compress) }
        finally { $refresh=$null;$secure=$null }
    }
    if(-not $session.access_token -or -not $session.refresh_token){throw 'No authenticated session returned.'}
    # Check admin identity before saving a session. No password is saved.
    $admin=Invoke-RestMethod -Uri "$Url/rest/v1/rpc/is_admin" -Headers @{apikey=$Key;Authorization="Bearer $($session.access_token)"} -Method Post -ContentType 'application/json' -Body '{}'
    if($admin -ne $true){throw 'Account is not a Studio administrator.'}
    $encrypted=ConvertFrom-SecureString (ConvertTo-SecureString $session.refresh_token -AsPlainText -Force)
    Set-Content -LiteralPath $next -Value $encrypted -Encoding ASCII -NoNewline
    Commit-RefreshFile
    # JWT supplied on stdin only, never as an argument or stored as plaintext.
    $session.access_token | node (Join-Path $PSScriptRoot 'studio-import.mjs') $OutputDir
    if($LASTEXITCODE -ne 0){throw 'Import incomplete. Existing drafts remain private. Rerun after checking the error.'}
    $session=$null
    if ($Schedule) {
        $at=[datetime]::ParseExact($Time,'HH:mm',[Globalization.CultureInfo]::InvariantCulture)
        $installed=Join-Path $State 'runner'
        New-Item -ItemType Directory -Force -Path $installed | Out-Null
        Copy-Item (Join-Path $PSScriptRoot 'connect-studio.ps1'),(Join-Path $PSScriptRoot 'studio-import.mjs'),(Join-Path $PSScriptRoot 'run-commercial.ps1'),(Join-Path $PSScriptRoot 'commercial_render.py') -Destination $installed -Force
        $script=Join-Path $installed 'connect-studio.ps1'
        $arg="-NoProfile -ExecutionPolicy Bypass -File `"$script`" -Generate -Count $Count -OutputDir `"$OutputDir`""
        $action=New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arg
        $trigger=New-ScheduledTaskTrigger -Daily -At $at
        $settings=New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
        $principal=New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
        Register-ScheduledTask -TaskName 'Golden Wishes Generator' -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
        Write-Host "Daily private draft generation/import at $Time. No publication. Replenish original artwork queue."
    }
    Write-Host 'Done. Open Golden Wishes Studio and refresh.'
}finally{$session=$null;$lock.Dispose()}
