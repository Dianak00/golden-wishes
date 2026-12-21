param(
    [ValidateSet('Install','Daily','Sync')][string]$Mode='Install',
    [string]$OutputDir="$env:USERPROFILE\GoldenWishes_Generated",
    [string]$Board='Golden Wishes'
)
$ErrorActionPreference='Stop'
$State=Join-Path $env:LOCALAPPDATA 'GoldenWishes\full-flow'
New-Item -ItemType Directory -Force -Path $State,$OutputDir | Out-Null
$OutputDir=(Resolve-Path -LiteralPath $OutputDir).Path
$Repo=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..')).Path
$Exe=Join-Path $env:LOCALAPPDATA 'GoldenWishes\gumroad-cli\gumroad.exe'
function Check-Setup {
    foreach($f in @(
        $Exe,
        (Join-Path $env:LOCALAPPDATA 'GoldenWishes\cloud-art\account.txt'),
        (Join-Path $env:LOCALAPPDATA 'GoldenWishes\cloud-art\token.dpapi'),
        (Join-Path $env:LOCALAPPDATA 'GoldenWishes\studio-connection\refresh.dpapi')
    )){if(!(Test-Path -LiteralPath $f)){throw "Existing connection missing: $f. Reconnect before scheduling."}}
    foreach($cmd in @('node','npm.cmd','git','docker')){Get-Command $cmd -ErrorAction Stop | Out-Null}
}
function Register-FlowTask($Name,$TaskMode,$Triggers,$Minutes){
    $script=Join-Path $PSScriptRoot 'run-full-flow.ps1'
    $taskArguments="-NoProfile -NonInteractive -ExecutionPolicy Bypass -File `"$script`" -Mode $TaskMode -OutputDir `"$OutputDir`" -Board `"$Board`""
    $action=New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $taskArguments -WorkingDirectory $Repo
    if($TaskMode -eq 'Sync'){
        $settings=New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes $Minutes)
    }else{
        $settings=New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes $Minutes)
    }
    $principal=New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
    Register-ScheduledTask -TaskName $Name -Action $action -Trigger $Triggers -Settings $settings -Principal $principal -Force | Out-Null
}
if($Board -match '["\r\n]' -or !$Board.Trim()){throw 'Invalid board.'}
if($Mode -eq 'Install'){
    Check-Setup
    foreach($name in @('Golden Wishes Generator','Golden Wishes Sync')){
        $old=Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
        if($old -and $old.State -eq 'Running'){throw "Wait for the running task to finish: $name"}
    }
    # Replace the original scheduled task rather than adding another artwork job.
    $daily=New-ScheduledTaskTrigger -Daily -At 10:00
    $sync=@(11,13,15,17,19,21,23 | ForEach-Object {New-ScheduledTaskTrigger -Daily -At ((Get-Date).Date.AddHours($_))})
    # Pin the reviewed source revision; re-install after an intentional code upgrade.
    $rev=git -C $Repo rev-parse HEAD
    if($LASTEXITCODE -ne 0 -or $rev -notmatch '^[a-f0-9]{40}$'){throw 'Cannot verify repository revision.'}
    Set-Content -LiteralPath (Join-Path $State 'revision.txt') -Value $rev -Encoding ASCII
    Register-FlowTask 'Golden Wishes Generator' 'Daily' $daily 60
    Register-FlowTask 'Golden Wishes Sync' 'Sync' $sync 60
    $desktop=[Environment]::GetFolderPath('Desktop')
    $shell=New-Object -ComObject WScript.Shell
    $shortcut=$shell.CreateShortcut((Join-Path $desktop 'Golden Wishes - Sync.lnk'))
    $shortcut.TargetPath=(Get-Command powershell.exe).Source
    $shortcut.Arguments="-NoExit -NoProfile -ExecutionPolicy Bypass -File `"$(Join-Path $PSScriptRoot 'run-full-flow.ps1')`" -Mode Sync -OutputDir `"$OutputDir`" -Board `"$Board`""
    $shortcut.WorkingDirectory=$Repo
    $shortcut.Save()
    Write-Host 'Installed: daily generation 10:00; sync every two hours 11:00-23:00; desktop sync shortcut.'
    Write-Host "Logs: $State"
    return
}
$lock=$null
try{$lock=[IO.File]::Open((Join-Path $State 'flow.lock'),[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)}catch [IO.IOException]{Write-Host 'Another Golden Wishes run is active; skipped.';return}
$transcript=$false
try {
    Start-Transcript -LiteralPath (Join-Path $State "latest-$($Mode.ToLowerInvariant()).log") -Force | Out-Null
    $transcript=$true
    Check-Setup
    $expected=(Get-Content -LiteralPath (Join-Path $State 'revision.txt') -Raw).Trim()
    $actual=git -C $Repo rev-parse HEAD
    if($LASTEXITCODE -ne 0 -or $expected -ne $actual){throw 'Repository revision changed. Re-run Install on the reviewed revision.'}
    $changes=git -C $Repo status --porcelain --untracked-files=no
    if($LASTEXITCODE -ne 0 -or $changes){throw 'Tracked source has local changes. No automated run.'}
    if($Mode -eq 'Daily'){
        # Conservative cap for generated assets, not an account-wide quota reading.
        $bytes=(Get-ChildItem -LiteralPath $OutputDir -Directory | Where-Object {$_.Name -match '^premium-.*-motion-v2$'} | ForEach-Object {
            Get-ChildItem -LiteralPath $_.FullName -File | Where-Object {$_.Name -in @('buyer.zip','cover.png','preview.mp4')}
        } | Measure-Object Length -Sum).Sum
        if($bytes -ge 650000000){throw 'Local generated asset budget reached 650 MB. Review Supabase storage quota before generating more.'}
        & (Join-Path $PSScriptRoot 'run-cloud-studio.ps1') -Count 2 -OutputDir $OutputDir
        if($LASTEXITCODE -ne 0){throw 'Generation or private import failed.'}
        & (Join-Path $PSScriptRoot 'connect-gumroad.ps1') -CreateDrafts -OutputDir $OutputDir
        if($LASTEXITCODE -ne 0){throw 'Gumroad private draft creation stopped.'}
        Write-Host 'Review your new private drafts on Gumroad. No product or Pin was published.'
    } else {
        $json=node (Join-Path $PSScriptRoot 'plan-approved-sync.mjs') $Exe $OutputDir
        if($LASTEXITCODE -ne 0){throw 'Read-only catalog check failed; nothing deployed.'}
        $plan=($json -join "`n")|ConvertFrom-Json
        $pending=Join-Path $State 'pending-deploy.json'
        if(Test-Path -LiteralPath $pending){
            $p=Get-Content -LiteralPath $pending -Raw|ConvertFrom-Json
            $missing=@($p.ids | Where-Object {$_ -notin $plan.current})
            if($missing.Count){
                Write-Host 'Prior deployment pending; wait for the public catalog, without redeploying.'
                node (Join-Path $PSScriptRoot 'export-pinterest.mjs') (Join-Path $OutputDir 'Pinterest') $Board $pending
                if($LASTEXITCODE -eq 2){return}
                if($LASTEXITCODE -ne 0){throw 'Pinterest export failed; pending receipt retained.'}
                Remove-Item -LiteralPath $pending
                return
            }
            Remove-Item -LiteralPath $pending
        }
        if(@($plan.added).Count -gt 0){
            $all=[string[]]@($plan.candidates)
            & (Join-Path $PSScriptRoot 'publish-premium-site.ps1') -ApprovedSlugs $all -OutputDir $OutputDir
            if($LASTEXITCODE -ne 0){throw 'Website deployment failed.'}
            @{ids=$all;created=(Get-Date).ToUniversalTime().ToString('o')} | ConvertTo-Json -Compress | Set-Content -LiteralPath $pending -Encoding UTF8
            Write-Host 'Site deployed. Preparing Pinterest CSV as soon as the new public catalog becomes available.'
            node (Join-Path $PSScriptRoot 'export-pinterest.mjs') (Join-Path $OutputDir 'Pinterest') $Board $pending
            if($LASTEXITCODE -eq 2){return}
            if($LASTEXITCODE -ne 0){throw 'Pinterest export failed; pending receipt retained.'}
            Remove-Item -LiteralPath $pending
            Write-Host 'Website and Pinterest export synchronized.'
        }else{
            node (Join-Path $PSScriptRoot 'export-pinterest.mjs') (Join-Path $OutputDir 'Pinterest') $Board
            if($LASTEXITCODE -ne 0){throw 'Pinterest export failed.'}
            Write-Host 'Site is up to date. No publication to Pinterest performed.'
        }
    }
}finally{
    if($transcript){Stop-Transcript | Out-Null}
    if($lock){$lock.Dispose()}
}
