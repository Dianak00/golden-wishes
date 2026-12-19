# Local only: tests the complete publish / withdraw / republish sequence and builds a candidate.
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    $container = 'supabase_db_golden-wishes-test'
    docker inspect $container --format '{{.State.Running}}'
    if ($LASTEXITCODE -ne 0) { throw 'Start Docker Desktop and the existing local Supabase test stack first.' }
    $ready = docker exec $container pg_isready -h /run/postgresql
    if ($LASTEXITCODE -ne 0) { throw 'The local Supabase database is not ready.' }
    $parts = @(
        ((Get-Content '.\supabase\review\website-publishing.sql' -Raw) -replace '(?im)^\s*(BEGIN|COMMIT);\s*$', ''),
        ((Get-Content '.\supabase\review\website-unpublishing.sql' -Raw) -replace '(?im)^\s*(BEGIN|COMMIT);\s*$', ''),
        ((Get-Content '.\supabase\review\website-publishing-local-test.sql' -Raw) -replace '(?i)ROLLBACK;\s*$', ''),
        (Get-Content '.\supabase\review\website-unpublishing-local-test.sql' -Raw)
    )
    $sql = "BEGIN;`n" + ($parts -join "`n")
    $sql | docker exec -i $container psql -h /run/postgresql -U postgres -d postgres -v ON_ERROR_STOP=1
    if ($LASTEXITCODE -ne 0) { throw 'Local SQL test failed; no production operation was attempted.' }
    npm.cmd ci
    if ($LASTEXITCODE -ne 0) { throw 'Dependency install failed.' }
    node --test src/admin/marketingPreparation.test.js src/admin/assetOperationLabels.test.js
    if ($LASTEXITCODE -ne 0) { throw 'UI helper tests failed.' }
    $env:VITE_ASSET_MANAGEMENT_MODE = 'enabled'
    $env:VITE_ASSET_MANAGEMENT_SMOKE_PRODUCT_IDS = ''
    $env:VITE_PRODUCT_REVIEW_MODE = 'enabled'
    $env:VITE_PRODUCT_UNPUBLISH_MODE = 'enabled'
    npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw 'Build failed.' }
    Write-Host 'PASS: SQL rollback test, helper tests and candidate build. Nothing deployed.'
} finally {
    Pop-Location
}
