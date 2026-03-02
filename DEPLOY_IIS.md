IIS Deployment Guide — Invoice App
=================================

This document describes how to self-host the frontend (React) and backend (FastAPI/uvicorn) on Windows IIS + ARR. It includes exact commands, `web.config`, URL‑Rewrite instructions, and NSSM commands to run the backend as a Windows service.

Prerequisites
-------------
- Windows Server (or Windows 10/11) with Administrator access
- Node.js + Yarn (to build frontend)
- Python 3.11+ and virtualenv
- IIS installed, plus URL Rewrite and Application Request Routing (ARR)
- NSSM (Non‑Sucking Service Manager) to run uvicorn as a service
- MongoDB accessible (local or Atlas)

Quick overview
--------------
1. Build the React app and copy `frontend/build` to an IIS site root.
2. Configure IIS to serve static files and rewrite SPA routes via `web.config`.
3. Run the FastAPI backend locally (127.0.0.1:8000) as a Windows service using NSSM.
4. Use IIS URL Rewrite / ARR to proxy `/api/*` requests to the backend.
5. Add HTTPS certificate in IIS (recommended) and test.

1) Build frontend
------------------
On your server or build machine:

```powershell
cd C:\Learning\GitHub\invoice\frontend
# install once
yarn install
# build production bundle
yarn build
# output: frontend\build
```

Copy or publish the contents of `frontend\build` to the IIS site physical path (example `C:\inetpub\wwwroot\invoice-frontend`).

2) `web.config` for SPA (place in `frontend\build`)
--------------------------------------------------
Create a file at `frontend\build\web.config` with the following content. It serves static files and rewrites non-file/non-dir requests (except `/api/*`) to `index.html`.

```xml
<?xml version="1.0" encoding="utf-8"?>
<configuration>
  <system.webServer>
    <rewrite>
      <rules>
        <rule name="SPA Routes" stopProcessing="true">
          <match url=".*" />
          <conditions logicalGrouping="MatchAll">
            <add input="{REQUEST_FILENAME}" matchType="IsFile" negate="true" />
            <add input="{REQUEST_FILENAME}" matchType="IsDirectory" negate="true" />
            <add input="{REQUEST_URI}" pattern="^/api" negate="true" />
          </conditions>
          <action type="Rewrite" url="/index.html" />
        </rule>
      </rules>
    </rewrite>
    <staticContent>
      <remove fileExtension=".json" />
      <mimeMap fileExtension=".json" mimeType="application/json" />
    </staticContent>
  </system.webServer>
</configuration>
```

3) Prepare and test backend locally
-----------------------------------
On the server:

```powershell
cd C:\Learning\GitHub\invoice\backend
python -m venv .venv
# PowerShell activation
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
. .venv\Scripts\Activate.ps1
pip install --upgrade pip
pip install -r requirements.txt
# create backend\.env with values (MONGO_URL, DB_NAME, SECRET_KEY)
# quick local test (bind to localhost only)
python -m uvicorn server:app --host 127.0.0.1 --port 8000
# verify: http://127.0.0.1:8000/api/
```

If the app responds locally, stop the process; we'll run it as a service next.

4) Install IIS and required modules
----------------------------------
Install IIS (GUI or PowerShell):

```powershell
Install-WindowsFeature -name Web-Server -IncludeManagementTools
```

Install these on the server (download installers):
- URL Rewrite Module: https://www.iis.net/downloads/microsoft/url-rewrite
- Application Request Routing (ARR): https://www.iis.net/downloads/microsoft/application-request-routing

After installing ARR: open IIS Manager > server node > "Application Request Routing Cache" > "Server Proxy Settings" and check "Enable proxy".

5) Create IIS site for frontend
-------------------------------
- In IIS Manager: Right click Sites > Add Website
  - Site name: `InvoiceFrontend`
  - Physical path: `C:\inetpub\wwwroot\invoice-frontend` (copy `build` here)
  - Host name / binding: your domain or server IP

Confirm static files load by browsing `http://<server>/`.

6) Configure reverse proxy for `/api` to backend
------------------------------------------------
Use URL Rewrite on the site to proxy `/api/*` to the local backend service on 127.0.0.1:8000.

Inbound rule example (manual creation):
- Name: ProxyAPI
- Match URL: `Pattern: ^api/(.*)`
- Action: `Rewrite` to `http://127.0.0.1:8000/api/{R:1}` (append query string)

If you have the ARR reverse proxy template available, you can use "Reverse Proxy" and enter `127.0.0.1:8000` as the destination.

Important: Ensure `Authorization` header is forwarded. In ARR proxy settings make sure request headers are preserved.

7) Run backend as Windows Service using NSSM
-------------------------------------------
Download NSSM: https://nssm.cc/download and extract `nssm.exe` (example `C:\tools\nssm\nssm.exe`).

Install service via command line (example):

```powershell
# install the service – adjust paths to your environment
C:\tools\nssm\nssm.exe install InvoiceBackend "C:\Learning\GitHub\invoice\backend\.venv\Scripts\python.exe" -m uvicorn server:app --host 127.0.0.1 --port 8000
# set working directory
C:\tools\nssm\nssm.exe set InvoiceBackend AppDirectory C:\Learning\GitHub\invoice\backend
# set env vars (optional) - AppEnvironmentExtra supports newline-separated VAR=VALUE
C:\tools\nssm\nssm.exe set InvoiceBackend AppEnvironmentExtra "MONGO_URL=mongodb://localhost:27017
DB_NAME=invoicedb
SECRET_KEY=supersecret"
# start service
C:\tools\nssm\nssm.exe start InvoiceBackend
```

Alternatively, use the NSSM GUI: `nssm install InvoiceBackend` and fill Path/Arguments/AppDirectory/Environment.

Verify the service is running and listening on 127.0.0.1:8000:

```powershell
netstat -ano | findstr ":8000"
# or curl
curl http://127.0.0.1:8000/api/
```

8) Test end-to-end in browser
----------------------------
- Open `http://<server-host>/` (frontend). SPA should load.
- Log in (frontend will call `/api/login` which is proxied to the backend).
- Confirm subsequent XHR calls to `/api/*` are proxied and return 200.

9) Enable HTTPS (recommended)
------------------------------
- Add an SSL binding in IIS for the site (create or import a cert).
- For automatic certificates, use win‑acme: https://www.win-acme.com/ (ACME client for Windows).
- After HTTPS enabled, set `REACT_APP_BACKEND_URL` in `frontend/.env` to use `https://your-domain` and rebuild if necessary.

10) Troubleshooting
-------------------
- 404 on `/api/*`: ensure the URL Rewrite rule targets `http://127.0.0.1:8000` and that the backend service is running.
- Missing Authorization header: ensure ARR proxy preserves headers and no rewrite rule removes them.
- Env vars not loaded in service: set them via NSSM `AppEnvironmentExtra` or global Windows system environment vars.
- Check IIS logs (default `%SystemDrive%\inetpub\logs\LogFiles`), and backend logs (NSSM service stdout redirected location configurable in NSSM settings).

Optional: Alternate non-IIS approaches
------------------------------------
- Use Azure App Service (Linux/Windows) to run backend and Azure Static Web Apps for frontend.
- Use Docker + Docker Desktop + Azure Web App for Containers or Azure Container Instances.

Files created/edited locally
---------------------------
- `frontend\build\web.config` — SPA rewrite rule (create this file after `yarn build`).
- NSSM service configuration (via commands above).

That's it — a repeatable recipe to host the app with IIS as frontend host and ARR proxy to a uvicorn backend running as a Windows service. If you want, I can generate:

- A ready‑to‑paste `web.config` (already above),
- A PowerShell script to perform common setup tasks (create service, set env, start),
- Or a small `README_IIS_QUICKSTART.md` with one‑click commands.

Tell me which of those you'd like next.