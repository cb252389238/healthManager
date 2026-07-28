# 健康管家

Vanilla HTML/CSS/JS blood pressure tracking SPA wrapped as a Capacitor Android app.

## Setup & Dev

```sh
npm install              # no build step needed for web
npm run build            # copies {index.html,app.js,styles.css,blood_pressure.csv} -> dist/
npm run cap:copy         # build + npx cap copy (syncs web to native project)
npm run cap:sync         # build + npx cap sync (installs plugins too)
npm run android          # build + npx cap open android (opens Android Studio)
npm run release          # builds APK via scripts/release.sh (requires android/ dir + gradlew)
```

No test, lint, formatter, or typecheck commands exist.

## Architecture

- **Entrypoint**: `index.html` loads `app.js` as last script (CDN deps: Chart.js 4.4.1, Hammer.js 2.0.8, chartjs-plugin-zoom 2.0.1).
- **SPA routing**: hash-less — nav buttons toggle `active` class on `#page-{home,record,analysis,data}`.
- **State**: `records` array in global scope, persisted to either `localStorage[health_manager_records]` (browser) or Capacitor Filesystem at `{DataDir}/blood_pressure.csv` (native Android). Initial load fetches bundled CSV as fallback.
- **CSV format**: `date,diastolic,systolic,heartrate` with ISO-ish date strings. Always sorted by date ascending.
- **Pick widget**: custom touch/mouse scroller — values 90-250 (systolic), 30-140 (diastolic), 30-200 (heartrate).
- **Chart**: Chart.js line chart with zoom/pan plugins, time range buttons (week/month/halfyear/year/custom).

## Key Quirks

- Uses `window.AndroidFileSaver.saveToDownloads()` bridge for legacy native export before falling back to Capacitor Filesystem.
- CSV import creates a backup (`blood_pressure_backup_{timestamp}.csv`) before overwriting.
- Page size for record list: 50, with infinite scroll.
- `isCapacitor()` checks `window.Capacitor.isNative`; `isCapacitorFilesystemReady()` checks the plugin object exists.
- Version mismatch in package.json: `@capacitor/cli` v7.6.1 vs `@capacitor/core` + `@capacitor/android` v8.3.0.
- The `record` page applies `body.record-theme-active` class when active.
- `SPEC.md` has additional feature spec details, but code is the source of truth.
