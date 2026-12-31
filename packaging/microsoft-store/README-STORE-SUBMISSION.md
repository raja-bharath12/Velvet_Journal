# Velvet Journal — Windows PC & Microsoft Store Packaging

## Option A: Native Windows PC Desktop App (Electron + Built-in SQLite)
Install Electron dev tooling once:
```powershell
npm install -D electron electron-builder
```
Run on your PC directly:
```powershell
npm run build
npm run desktop
```
Build Windows `.exe` installer, Portable `.exe`, and **Microsoft Store `.appx` / MSIX**:
```powershell
npm run build
npm run build:win
```
Outputs are created inside `release/`.

## Option B: Microsoft Store Submission Checklist (Partner Center)
1. Register/open your developer account in **Microsoft Partner Center**.
2. Reserve the app name **Velvet Journal** (or your chosen name).
3. Copy your real **Package/Identity/Name**, **Publisher**, and **PublisherDisplayName** from Partner Center → Product management → Product identity.
4. Update those 3 fields inside `electron-builder.json` under `"appx"`.
5. Run `npm run build && npm run build:store` to produce the `.appx` bundle.
6. Upload the `.appx` package in Partner Center and attach screenshots from the running app.

## Option C: Fast Microsoft Store PWA Package (PWABuilder)
Because Velvet Journal includes `public/manifest.json`, `public/sw.js`, and PNG icons (`192`, `512`, `maskable`), you can also deploy the web app to HTTPS and paste the URL into **pwabuilder.com** to download a ready-to-upload signed **MSIX** package for the Microsoft Store with zero Electron binary size.

Generated Store icon assets live in `packaging/microsoft-store/assets/`:
- `StoreLogo.png` (50×50)
- `Square44x44Logo.png` (44×44)
- `Square150x150Logo.png` (150×150)
- `Square310x310Logo.png` (310×310)
