# Golden Wishes offline generator (v2)

Creates 1–2 finished original, template-based animated greeting cards per day.
No AI API, web request, database credentials, external artwork, or paid subscription.
No products or Pins are uploaded or published. The assets remain local until reviewed.
The limited design/copy library is a first version, not a generative AI art model.

On Windows, start Docker Desktop. From the repo root, run:
```powershell
powershell -ExecutionPolicy Bypass -File ".\scripts\generator\run.ps1"
```
The initial Docker build downloads Debian packages; rendering itself runs without networking.
Each folder in %USERPROFILE%\GoldenWishes_Generated contains product.json with draft
metadata and three checksum-verified assets: cover PNG, preview MP4, product GIF.
No music; vertical 720x1080; 6 seconds; GIF loops. Version two uses detailed illustrated scenes, snow, twinkling lights and animated fireworks. Output folder names end in -v2, so earlier products are preserved. Existing dated folders are verified,
not overwritten. Product metadata is intended for a future Studio import feature.

To optionally register daily generation for 10:00 Windows local time while signed in:
```powershell
powershell -ExecutionPolicy Bypass -File ".\scripts\generator\run.ps1" -Schedule -Time 10:00 -Count 2
```
The script also runs immediately. Windows must be on, user signed in and Docker running.
Missed execution attempts run when available; days entirely missed are not backfilled.
Task Scheduler has the job's exit result. The scheduled scripts are copied outside the
worktree so branch switching does not break the job.
Disable through Windows Task Scheduler or:
```powershell
Disable-ScheduledTask -TaskName 'Golden Wishes Generator'
```
Use -Build to rebuild the local Docker image, -Date YYYY-MM-DD for a specific day.
No change to main, database, live website or Gumroad/Pinterest accounts is needed.

### New Year jewel collection (2026-12-27 through 2027-01-05)
The daily first slot uses a unique cloud-generated nighttime background, original reusable jewel lettering, locally animated launch trails, fireworks and metallic text highlights (12-second MP4/GIF). The second slot keeps its independent interactive/personalizable HTML experience. Both remain USD 1.49, with no extra artwork requests, and Gumroad drafts only. Seasonal jewel text/layout variants reuse the lettering asset; after January 5 the standard story recipes resume. Reinstall the full-flow scheduled task after fetching this commit. No additional Docker image build is required by the new renderer.
