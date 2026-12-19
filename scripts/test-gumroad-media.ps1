# Local rollback tests only; no production changes.
$ErrorActionPreference='Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
 $container='supabase_db_golden-wishes-test'
 docker exec $container pg_isready -h /run/postgresql
 if ($LASTEXITCODE -ne 0) { throw 'Start Docker Desktop and the local Supabase test database.' }
 $base=(Get-Content '.\supabase\review\pinterest-planning.sql' -Raw) -replace '(?i)COMMIT;\s*$',''
 $migration=(Get-Content '.\supabase\review\gumroad-pin-planning.sql' -Raw) -replace '(?im)^BEGIN;\s*','' -replace '(?i)COMMIT;\s*$',''
 $oldTest=(Get-Content '.\supabase\review\pinterest-planning-local-test.sql' -Raw) -replace '(?i)ROLLBACK;\s*$',''
 $newTest=(Get-Content '.\supabase\review\gumroad-pin-planning-local-test.sql' -Raw) -replace '(?i)ROLLBACK;\s*$',''
 $media=(Get-Content '.\supabase\review\gumroad-pin-media.sql' -Raw) -replace '(?im)^BEGIN;\s*','' -replace '(?i)COMMIT;\s*$',''
 $mediaTest=Get-Content '.\supabase\review\gumroad-pin-media-local-test.sql' -Raw
 ($base+"`n"+$migration+"`n"+$media+"`n"+$oldTest+"`n"+$newTest+"`n"+$mediaTest) | docker exec -i $container psql -h /run/postgresql -U postgres -d postgres -v ON_ERROR_STOP=1
 if ($LASTEXITCODE -ne 0) { throw 'Local SQL test failed.' }
 node --test src/admin/pinPlanning.test.js supabase/functions/gw-gumroad-products/catalog.test.mjs
 if ($LASTEXITCODE -ne 0) { throw 'Helper tests failed.' }
 if (!(Test-Path '.\node_modules\vite')) { npm.cmd ci; if ($LASTEXITCODE -ne 0) { throw 'Install failed.' } }
 $env:VITE_ASSET_MANAGEMENT_MODE='enabled'
 $env:VITE_ASSET_MANAGEMENT_SMOKE_PRODUCT_IDS=''
 $env:VITE_PRODUCT_REVIEW_MODE='enabled'
 $env:VITE_PRODUCT_UNPUBLISH_MODE='enabled'
 $env:VITE_PINTEREST_PLANNING_MODE='enabled'
 $env:VITE_GUMROAD_READ_MODE='enabled'
 npm.cmd run build
 if ($LASTEXITCODE -ne 0) { throw 'Build failed.' }
 Write-Host 'PASS: Gumroad media and batch planning, local SQL rollback and candidate build. Nothing deployed.'
} finally { Pop-Location }
