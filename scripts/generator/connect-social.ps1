param(
    [Parameter(Mandatory=$true)][ValidateSet('YouTube','Instagram')][string]$Platform,
    [string]$ClientJson,
    [string]$ExpectedChannelId
)
$ErrorActionPreference='Stop'
$dir=Join-Path $env:LOCALAPPDATA 'GoldenWishes\social-connection'
$script=Join-Path $PSScriptRoot 'social-auth.mjs'
Get-Command node -ErrorAction Stop | Out-Null
# Do not run this wizard in a transcript or share the Google client/token.
$mode=$Platform.ToLowerInvariant()
$dest=Join-Path $dir "$mode.dpapi"
if(Test-Path -LiteralPath $dest){
    if((Read-Host "Replace existing $Platform connection? Type RECONNECT") -cne 'RECONNECT'){throw 'Cancelled.'}
}
if($Platform -eq 'YouTube'){
    if(!$ExpectedChannelId){$ExpectedChannelId=(Read-Host 'Exact Golden Wishes Channel ID (UC...) from YouTube advanced settings').Trim()}
    if($ExpectedChannelId -cnotmatch '^UC[A-Za-z0-9_-]{22}{$ClientJson=(Read-Host 'Full path to downloaded Google Desktop OAuth JSON').Trim('"')}
    if(!(Test-Path -LiteralPath $ClientJson -PathType Leaf)){throw 'OAuth JSON file not found.'}
    Write-Host 'Authorize the Golden Wishes YouTube channel in the browser; only read and upload permissions are requested.'
    $output = node $script youtube $ClientJson $ExpectedChannelId
    if($LASTEXITCODE -ne 0){throw 'YouTube authorization failed. Nothing saved.'}
}else{
    $username=(Read-Host 'Instagram Golden Wishes username, without @').Trim()
    $version=(Read-Host 'Graph API version displayed in your Meta app (for example v25.0)').Trim()
    $secret=Read-Host 'Instagram access token (hidden)' -AsSecureString
    $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
    try{
        $token=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
        $inputJson=@{username=$username;version=$version;token=$token}|ConvertTo-Json -Compress
        $output=$inputJson | node $script instagram
        if($LASTEXITCODE -ne 0){throw 'Instagram authorization failed. Nothing saved.'}
    }finally{
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
        $token=$null;$inputJson=$null
    }
}
$raw=$output -join "`n"
$data=$raw|ConvertFrom-Json
if($data.provider -ne $mode -or !$data.account.id){throw 'Invalid authorization response.'}
if($Platform -eq 'YouTube'){
    if($data.account.id -cne $ExpectedChannelId){throw 'Unexpected channel. Nothing saved.'}
    Write-Host ('Connected channel: '+$data.account.title+' | '+$data.account.id)
}else{
    Write-Host ('Connected Instagram profile: @'+$data.account.username+' | '+$data.account.id)
}
if((Read-Host 'Confirm this is the Golden Wishes account. Type CONNECT') -cne 'CONNECT'){throw 'Cancelled. Credentials not saved locally.'}
New-Item -ItemType Directory -Force -Path $dir|Out-Null
$protected=ConvertTo-SecureString $raw -AsPlainText -Force | ConvertFrom-SecureString
$temp=Join-Path $dir ("$mode-"+[guid]::NewGuid().ToString('N')+'.tmp')
try{
    Set-Content -LiteralPath $temp -Value $protected -Encoding ASCII
    if(Test-Path -LiteralPath $dest){[IO.File]::Replace($temp,$dest,$null)}else{[IO.File]::Move($temp,$dest)}
}finally{if(Test-Path -LiteralPath $temp){Remove-Item -LiteralPath $temp -Force}}
$raw=$null;$output=$null;$data=$null;$protected=$null
Write-Host "$Platform authorization verified and encrypted locally. No post or video uploaded."
){throw 'Invalid YouTube channel ID.'}
    if(!$ClientJson){$ClientJson=(Read-Host 'Full path to downloaded Google Desktop OAuth JSON').Trim('"')}
    if(!(Test-Path -LiteralPath $ClientJson -PathType Leaf)){throw 'OAuth JSON file not found.'}
    Write-Host 'Authorize the Golden Wishes YouTube channel in the browser; only read and upload permissions are requested.'
    $output = node $script youtube $ClientJson
    if($LASTEXITCODE -ne 0){throw 'YouTube authorization failed. Nothing saved.'}
}else{
    $username=(Read-Host 'Instagram Golden Wishes username, without @').Trim()
    $version=(Read-Host 'Graph API version displayed in your Meta app (for example v25.0)').Trim()
    $secret=Read-Host 'Instagram access token (hidden)' -AsSecureString
    $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
    try{
        $token=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
        $inputJson=@{username=$username;version=$version;token=$token}|ConvertTo-Json -Compress
        $output=$inputJson | node $script instagram
        if($LASTEXITCODE -ne 0){throw 'Instagram authorization failed. Nothing saved.'}
    }finally{
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
        $token=$null;$inputJson=$null
    }
}
$raw=$output -join "`n"
$data=$raw|ConvertFrom-Json
if($data.provider -ne $mode -or !$data.account.id){throw 'Invalid authorization response.'}
if($Platform -eq 'YouTube'){
    Write-Host ('Connected channel: '+$data.account.title+' | '+$data.account.id)
}else{
    Write-Host ('Connected Instagram profile: @'+$data.account.username+' | '+$data.account.id)
}
if((Read-Host 'Confirm this is the Golden Wishes account. Type CONNECT') -cne 'CONNECT'){throw 'Cancelled. Credentials not saved locally.'}
New-Item -ItemType Directory -Force -Path $dir|Out-Null
$protected=ConvertTo-SecureString $raw -AsPlainText -Force | ConvertFrom-SecureString
$temp=Join-Path $dir ("$mode-"+[guid]::NewGuid().ToString('N')+'.tmp')
try{
    Set-Content -LiteralPath $temp -Value $protected -Encoding ASCII
    if(Test-Path -LiteralPath $dest){[IO.File]::Replace($temp,$dest,$null)}else{[IO.File]::Move($temp,$dest)}
}finally{if(Test-Path -LiteralPath $temp){Remove-Item -LiteralPath $temp -Force}}
$raw=$null;$output=$null;$data=$null;$protected=$null
Write-Host "$Platform authorization verified and encrypted locally. No post or video uploaded."
