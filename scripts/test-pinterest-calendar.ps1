# LOCAL ONLY: tests Pinterest planning and builds the candidate. Never deploys or posts.
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    $container = 'supabase_db_golden-wishes-test'
    docker exec $container pg_isready -h /run/postgresql
    if ($LASTEXITCODE -ne 0) { throw 'Start Docker Desktop and the existing local Supabase test database.' }
    $migration = Get-Content '.\supabase\review\pinterest-planning.sql' -Raw
    $test = Get-Content '.\supabase\review\pinterest-planning-local-test.sql' -Raw
    $sql = ($migration -replace '(?i)COMMIT;\s*$', '') + "`n" + $test
    $sql | docker exec -i $container psql -h /run/postgresql -U postgres -d postgres -v ON_ERROR_STOP=1
    if ($LASTEXITCODE -ne 0) { throw 'Local planning SQL test failed.' }
    if (!(Test-Path '.\node_modules\vite')) {
      npm.cmd ci
      if ($LASTEXITCODE -ne 0) { throw 'Dependency install failed.' }
    }
    node --test src/admin/pinPlanning.test.js
    if ($LASTEXITCODE -ne 0) { throw 'Calendar helper tests failed.' }
    $env:VITE_ASSET_MANAGEMENT_MODE='enabled'
    $env:VITE_ASSET_MANAGEMENT_SMOKE_PRODUCT_IDS=''
    $env:VITE_PRODUCT_REVIEW_MODE='enabled'
    $env:VITE_PRODUCT_UNPUBLISH_MODE='enabled'
    $env:VITE_PINTEREST_PLANNING_MODE='enabled'
    npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw 'Build failed.' }
    Write-Host 'PASS: private Pinterest calendar tested and candidate built. No production changes or Pins sent.'
} finally { Pop-Location }
