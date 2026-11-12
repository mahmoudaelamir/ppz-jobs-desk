# PPZ Jobs Desk

Windows desktop app for ProPilotZone jobs requests (vacancies, candidates, flight school students):
review, approve / close / reject, and contact by WhatsApp, phone or email.

- Data: Magento module `Ppz_Jobs` REST API (`/rest/V1/ppz-jobs/...`), integration token with the
  "PPZ Jobs → Jobs Requests" resource. The token is stored encrypted on the PC (Electron safeStorage).
- Updates: installed copies check this repo's GitHub Releases every 4 hours (electron-updater).

## Release a new version
1. Bump `version` in `package.json`, commit and push to `main`.
2. GitHub Actions (`.github/workflows/release.yml`) builds the Windows installer on
   `windows-latest` and publishes the release; installed apps update themselves.
