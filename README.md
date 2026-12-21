# MI Adventurer | Guernsey Watch

## Publish from a browser

1. Extract the ZIP. Create a new empty private repository at https://github.com/new using a personal account authorised for Netlify.
2. Click uploading an existing file. Drag the extracted public and functions folders plus package.json, netlify.toml and README.md together into GitHub. Commit. The two folders must appear at the repository root.
3. At https://app.netlify.com/ choose Add new project, Import an existing project, GitHub. Authorise this repository and choose it. Leave base directory empty. Publish directory is public. Use the supplied netlify.toml. No build command, keys or Python required. Deploy as a new site.
4. Open the published production URL. A preview or static drag and drop will only show the saved track. The first scheduled collection should start within about five minutes. Reload after that or open Functions → collect → Run now on production. Check logs for GPS checked and Forecast saved. The dashboard checks for results every three minutes and responses may be cached for two more. Share the production URL once live.
5. Check /data for a timestamped JSON snapshot. If GPS unavailable, check collect logs for HTTP failures or a changed track format. With stale GPS over 24 hours or inactive tracker, projections pause. Open-Meteo needs both wind and current data. If the site has no functions, check the two folders and root configuration in GitHub. Check Netlify usage and plan limits. Disable or delete the project to stop monitoring.

## Scope

Public read-only page and /data. No credentials. Netlify Blobs stores snapshots, fix history and archived forecasts under the site. Scheduled function checks due times every five minutes, GPS every 35 minutes, conditions hourly or on new position. Browser alerts require a supported browser with the page open. No subscription service. Public map tiles and forecasts require internet. For personal noncommercial use. Credit Educational Passages, OpenStreetMap contributors and Open-Meteo providers as shown on the page.

Seed from 21 December 2026. Only the last point is timed. The forecast uses hourly winds and combined surface flow at the GPS location. Waves and tides already contribute to flow. A simplified island outline estimates first contact, ignoring reefs, other coasts and refloating. Model counts are not probabilities. Lead time starts at GPS time. Errors compare untruncated predictions issued before each observation. No navigation or recovery use.
