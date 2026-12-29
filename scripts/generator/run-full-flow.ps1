param(
    [ValidateSet('Install','Daily','Sync','CatalogUpgrade','RefreshGallery')][string]$Mode='Install',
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
    # Both jobs must start and continue on battery, including missed-run recovery.
    $settings=New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes $Minutes)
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
    # A logon/unlock catches a missed morning immediately; half-hour checks catch
    # resume without unlocking, a busy flow lock, or a temporarily unavailable engine.
    $user=[Security.Principal.WindowsIdentity]::GetCurrent().Name
    $daily=@(0..27 | ForEach-Object {New-ScheduledTaskTrigger -Daily -At ((Get-Date).Date.AddHours(10).AddMinutes(30*$_))})
    $daily+=New-ScheduledTaskTrigger -AtLogOn -User $user
    try {
        $class=Get-CimClass -Namespace 'ROOT\Microsoft\Windows\TaskScheduler' -ClassName 'MSFT_TaskSessionStateChangeTrigger'
        $daily+=New-CimInstance -CimClass $class -ClientOnly -Property @{StateChange=[uint32]8;UserId=$user;Enabled=$true}
    } catch {
        Write-Warning 'Unlock trigger unavailable; logon and half-hour recovery remain enabled.'
    }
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
    Write-Host 'Installed: daily generation 10:00, catch-up at logon/unlock and every 30 minutes until 23:30; battery allowed; sync every two hours 11:00-23:00.'
    Write-Host "Logs: $State"
    return
}
# A successful run is recorded only after both private import and Gumroad draft
# preparation complete. Do not overwrite useful logs on a no-op trigger.
function Get-DailyReceipt([string]$Day){
    Join-Path $State "daily-success-$Day.txt"
}
function Test-DailyDone([string]$Day){
    $receipt=Get-DailyReceipt $Day
    if(!(Test-Path -LiteralPath $receipt)){return $false}
    return ((Get-Content -LiteralPath $receipt -Raw).Trim() -eq $OutputDir)
}
function Test-DockerReady {
    # A hung Docker CLI must not block the entire scheduled task.
    $p=New-Object System.Diagnostics.Process
    try{
        $p.StartInfo.FileName=(Get-Command docker -ErrorAction Stop).Source
        $p.StartInfo.Arguments='info --format "{{.ServerVersion}}"'
        $p.StartInfo.UseShellExecute=$false
        $p.StartInfo.CreateNoWindow=$true
        $p.StartInfo.RedirectStandardOutput=$true
        $p.StartInfo.RedirectStandardError=$true
        [void]$p.Start()
        if(!$p.WaitForExit(10000)){
            try{$p.Kill()}catch{}
            return $false
        }
        return ($p.ExitCode -eq 0)
    }catch{return $false}finally{$p.Dispose()}
}
function Wait-DockerReady {
    if(Test-DockerReady){return}
    $desktop=Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
    if((Test-Path -LiteralPath $desktop) -and !(Get-Process -Name 'Docker Desktop' -ErrorAction SilentlyContinue)){
        Write-Host 'Starting Docker Desktop for the missed daily run.'
        Start-Process -FilePath $desktop
    }
    $deadline=(Get-Date).AddMinutes(5)
    do{
        Write-Host 'Waiting for Docker engine readiness...'
        Start-Sleep -Seconds 15
        if(Test-DockerReady){return}
    }while((Get-Date) -lt $deadline)
    throw 'Docker engine unavailable after five minutes. The next scheduled check can recover.'
}
$lock=$null
try{$lock=[IO.File]::Open((Join-Path $State 'flow.lock'),[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)}catch [IO.IOException]{Write-Host 'Another Golden Wishes run is active; skipped.';return}
$transcript=$false
try {
    if($Mode -eq 'Daily'){
        $now=Get-Date
        if($now.Hour -lt 10){
            Write-Host 'Daily generation is due from 10:00; no work before then.'
            return
        }
        if(Test-DailyDone ($now.ToString('yyyy-MM-dd'))){
            Write-Host 'Today already completed; no duplicate generation.'
            return
        }
    }
    Start-Transcript -LiteralPath (Join-Path $State "latest-$($Mode.ToLowerInvariant()).log") -Force | Out-Null
    $transcript=$true
    Check-Setup
    $expected=(Get-Content -LiteralPath (Join-Path $State 'revision.txt') -Raw).Trim()
    $actual=git -C $Repo rev-parse HEAD
    if($LASTEXITCODE -ne 0 -or $expected -ne $actual){throw 'Repository revision changed. Re-run Install on the reviewed revision.'}
    $changes=git -C $Repo status --porcelain --untracked-files=no
    if($LASTEXITCODE -ne 0 -or $changes){throw 'Tracked source has local changes. No automated run.'}
    if($Mode -eq 'Daily'){
        Wait-DockerReady
        $day=(Get-Date).ToString('yyyy-MM-dd')
        if(Test-DailyDone $day){return}
        # Conservative cap for generated assets, not an account-wide quota reading.
        $bytes=(Get-ChildItem -LiteralPath $OutputDir -Directory | Where-Object {$_.Name -match '^premium-.*-motion-v2$'} | ForEach-Object {
            Get-ChildItem -LiteralPath $_.FullName -File | Where-Object {$_.Name -in @('buyer.zip','cover.png','preview.mp4')}
        } | Measure-Object Length -Sum).Sum
        if($bytes -ge 650000000){throw 'Local generated asset budget reached 650 MB. Review Supabase storage quota before generating more.'}
        # Scope daily draft work to today's two non-bonus packages. Historical
        # import conflicts must not block a new day; manual imports remain unscoped.
        $previousDailyScope=$env:GOLDEN_WISHES_DAILY_DATE
        try{
            $env:GOLDEN_WISHES_DAILY_DATE=$day
            & (Join-Path $PSScriptRoot 'run-cloud-studio.ps1') -Count 2 -OutputDir $OutputDir
            if($LASTEXITCODE -ne 0){throw 'Generation or private import failed.'}
            & (Join-Path $PSScriptRoot 'connect-gumroad.ps1') -CreateDrafts -OutputDir $OutputDir
            if($LASTEXITCODE -ne 0){throw 'Gumroad private draft creation stopped.'}
        }finally{
            if($null -eq $previousDailyScope){Remove-Item Env:GOLDEN_WISHES_DAILY_DATE -ErrorAction SilentlyContinue}
            else{$env:GOLDEN_WISHES_DAILY_DATE=$previousDailyScope}
        }
        # Do not record a successful day when upstream skipped an earlier failed
        # attempt or the catalog contains only products from previous dates.
        foreach($slot in 1,2){
            # Bonus packs are separate manually requested products, not daily slots.
            $pattern="^premium-cloud-$day-$slot-(?!bonus-)[a-z0-9-]+-motion-v2$"
            $packages=@(Get-ChildItem -LiteralPath $OutputDir -Directory | Where-Object {$_.Name -match $pattern})
            if($packages.Count -ne 1){throw "Today's slot $slot is missing or ambiguous; inspect the daily log."}
            $journal=Join-Path $packages[0].FullName 'gumroad-draft.json'
            if(!(Test-Path -LiteralPath $journal)){throw "Gumroad draft not confirmed for today's slot $slot."}
            $entry=Get-Content -LiteralPath $journal -Raw | ConvertFrom-Json
            if($entry.status -ne 'created'){throw "Gumroad draft unresolved for today's slot $slot; inspect Gumroad before retrying."}
        }
        Set-Content -LiteralPath (Get-DailyReceipt $day) -Value $OutputDir -Encoding UTF8
        Write-Host "Daily completed: $day. Review your new private drafts on Gumroad. No product or Pin was published."
    } elseif($Mode -eq 'RefreshGallery'){
        # Refresh the interface while retaining exactly the verified live products.
        $json=node (Join-Path $PSScriptRoot 'plan-approved-sync.mjs') $Exe $OutputDir
        if($LASTEXITCODE -ne 0){throw 'Cannot verify existing website catalog; no changes.'}
        $plan=($json -join "`n")|ConvertFrom-Json
        $pending=Join-Path $State 'pending-deploy.json'
        if(Test-Path -LiteralPath $pending){
            $p=Get-Content -LiteralPath $pending -Raw|ConvertFrom-Json
            if(@($p.ids | Where-Object {$_ -notin $plan.current}).Count){throw 'Previous website deployment still pending; retry after it is visible.'}
        }
        & (Join-Path $PSScriptRoot 'publish-premium-site.ps1') -ApprovedSlugs ([string[]]@($plan.current)) -OutputDir $OutputDir
        if($LASTEXITCODE -ne 0){throw 'Website refresh failed.'}
        Write-Host 'Gallery refreshed. Existing catalog retained; no new products, prices or Pins changed.'
    } elseif($Mode -eq 'CatalogUpgrade'){
        # Explicit one-time maintenance. Do not add or publish any additional products.
        $json=node (Join-Path $PSScriptRoot 'plan-approved-sync.mjs') $Exe $OutputDir
        if($LASTEXITCODE -ne 0){throw 'Cannot verify existing website catalog; no changes.'}
        $plan=($json -join "`n")|ConvertFrom-Json
        $pending=Join-Path $State 'pending-deploy.json'
        if(Test-Path -LiteralPath $pending){
            $p=Get-Content -LiteralPath $pending -Raw|ConvertFrom-Json
            if(@($p.ids | Where-Object {$_ -notin $plan.current}).Count){throw 'Previous website deployment still pending; retry after it is visible.'}
        }
        node (Join-Path $PSScriptRoot 'gumroad-drafts.mjs') $Exe $OutputDir 'dseller' '--reprice-plan'
        if($LASTEXITCODE -ne 0){throw 'Price plan not verified; nothing changed.'}
        $confirm=Read-Host 'Type PRICE149 to change only the listed generated single-card products to USD 1.49 and refresh the website'
        if($confirm -cne 'PRICE149'){throw 'Cancelled without changes.'}
        node (Join-Path $PSScriptRoot 'gumroad-drafts.mjs') $Exe $OutputDir 'dseller' '--apply-prices'
        if($LASTEXITCODE -ne 0){throw 'Some prices could not be verified; inspect results and rerun maintenance before refreshing the site.'}
        $all=[string[]]@($plan.current)
        & (Join-Path $PSScriptRoot 'publish-premium-site.ps1') -ApprovedSlugs $all -OutputDir $OutputDir
        if($LASTEXITCODE -ne 0){throw 'Website refresh failed; rerun maintenance.'}
        Write-Host 'Catalog refreshed: newest first, categories, verified prices. No new product or Pin published.'
        & (Join-Path $PSScriptRoot 'connect-studio.ps1') -OutputDir $OutputDir
        if($LASTEXITCODE -ne 0){throw 'Website updated; Studio draft synchronization failed. Inspect before rerunning.'}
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
