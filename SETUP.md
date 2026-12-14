# Mindtag — Complete Setup & Run Guide

This guide takes you from a fresh clone to a running system: ASP.NET Core API,
React web dashboard for doctors/admins, and the Expo/React Native student app
(with the native Android TTS reader and PDF viewer included in this repo).

> **Two ways to run the backend**
>
> 1. **Full local setup (recommended):** SQL Server + Redis via Docker, data persists.
> 2. **Quick demo:** no database at all — the API falls back to an in-memory
>    database and in-memory cache in Development. Data is lost on restart.
>    See [Option B](#option-b--quick-demo-no-database).

---

## 1. Prerequisites

| Tool | Version | Needed for |
|---|---|---|
| Git | any recent | cloning |
| .NET SDK | **10.0.404** (pinned in [`global.json`](global.json), `latestPatch` roll-forward) | backend |
| Docker Desktop / Docker Engine + Compose | any recent | SQL Server + Redis (Option A) |
| Node.js | **22 LTS** recommended (20.19+ also works) + npm | web dashboard, mobile app |
| JDK | **17** (Temurin/OpenJDK) | Android build only |
| Android Studio / Android SDK | SDK Platform 35+, build-tools, platform-tools | Android build only |
| A physical Android phone or emulator | — | mobile app testing |

You do **not** need a local SQL Server or Redis install if you use the bundled
[`docker-compose.yml`](docker-compose.yml).

Check your versions:

```bash
git --version
dotnet --version        # should resolve to 10.0.4xx inside this repo
node --version
npm --version
docker --version
java -version           # Android only, expect 17
```

---

## 2. Clone

```bash
git clone https://github.com/waledlagmy00991/Mindtag.git
cd Mindtag
```

---

## 3. Backend configuration

The API refuses to start without two signing secrets of at least 32 bytes
(`Jwt:AccessSecret` and `QrSecurity:HmacSecret`). The committed
`appsettings.json` intentionally contains placeholders/empty values only —
never commit real secrets.

Copy the example over your local settings and fill in your values:

```bash
# macOS / Linux
cp backend/Mindtag.API/appsettings.Example.json backend/Mindtag.API/appsettings.json

# Windows PowerShell
Copy-Item backend\Mindtag.API\appsettings.Example.json backend\Mindtag.API\appsettings.json
```

Key values to set in `backend/Mindtag.API/appsettings.json`:

| Key | What to put |
|---|---|
| `ConnectionStrings:DefaultConnection` | Your SQL Server connection string. The example matches the bundled Docker Compose setup. Leave it **empty** only for the in-memory quick demo. |
| `ConnectionStrings:Redis` | `localhost:6379` for the bundled Docker Redis. May be empty in Development (falls back to in-memory cache); **required in Production**. |
| `Jwt:AccessSecret` | Random secret, ≥ 32 bytes. |
| `Jwt:RefreshSecret` | Random secret, ≥ 32 bytes, different from the access secret. |
| `QrSecurity:HmacSecret` | Random secret, ≥ 32 bytes, different from both JWT secrets. |
| `Email:*` | Optional. Provider is `Disabled` by default; fill SMTP/Resend only if you need real email. |
| `AiAssistant:ApiKey` | Optional. Only needed for the AI assistant feature. |
| `ObjectStorage:*` / `Azure:BlobStorageConnectionString` | Optional. Defaults to local file storage. |
| `Firebase:*` | Optional. Only needed for push notifications. |

Generate strong secrets (run three times, use a different value each time):

```bash
# macOS / Linux
openssl rand -base64 48

# Windows PowerShell
[Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Maximum 256 }))
```

> Secrets starting with `dev-only-` are accepted in Development but rejected
> in Production — exactly what you want.
>
> Prefer environment variables over editing the file? ASP.NET Core reads them
> with double underscores, e.g. `Jwt__AccessSecret`, `QrSecurity__HmacSecret`,
> `ConnectionStrings__DefaultConnection`, `ConnectionStrings__Redis`.

---

## 4. Option A — Full setup with Docker (SQL Server + Redis)

### 4.1 Start the infrastructure

From the repo root:

```bash
docker compose up -d
docker compose ps        # wait until both services are healthy
```

This starts:

- **SQL Server 2022** on `localhost:1433` (user `sa`, password from
  `docker-compose.yml` — change it there **and** in your
  `appsettings.json` if you change it at all).
- **Redis 7** on `localhost:6379`.

### 4.2 Create the database schema (EF Core migrations)

The API **does not** auto-migrate: on startup it checks for pending
migrations and refuses to start if the schema is behind. Apply migrations
first. Migrations live in `backend/Mindtag.Infrastructure/Data/Migrations`.

Install the EF Core CLI once, then apply:

```bash
dotnet tool install --global dotnet-ef

# macOS / Linux
export ConnectionStrings__DefaultConnection="Server=localhost,1433;Database=Mindtag;User Id=sa;Password=CHANGE_ME_StrongPassword1!;TrustServerCertificate=True"

# Windows PowerShell
$env:ConnectionStrings__DefaultConnection = "Server=localhost,1433;Database=Mindtag;User Id=sa;Password=CHANGE_ME_StrongPassword1!;TrustServerCertificate=True"

dotnet ef database update \
  --project backend/Mindtag.Infrastructure \
  --startup-project backend/Mindtag.API
```

This creates the `Mindtag` database and applies every migration.

### 4.3 Run the API

```bash
cd backend/Mindtag.API
dotnet run
```

In Development the API binds to **`http://0.0.0.0:5000`**, so phones on your
LAN can reach it. Verify:

```bash
curl http://localhost:5000/health
curl http://localhost:5000/health/ready
```

`/health/ready` reports database, Redis, and storage status. On first run
with an empty database, Development seed data is created automatically
(see [Seed accounts](#7-seed-accounts-development-only)).

---

## 5. Option B — Quick demo (no database)

For a fast look without Docker/SQL Server:

1. In `backend/Mindtag.API/appsettings.json`, set
   `"ConnectionStrings": { "DefaultConnection": "", "Redis": "" }`
   (keep the two signing secrets filled in).
2. Run the API:

   ```bash
   cd backend/Mindtag.API
   dotnet run
   ```

The API uses an in-memory database (`Mindtag_DevDB`) and in-memory cache,
seeds the same Development accounts, and everything works — but **all data
disappears when the API stops**. In Production this mode is refused.

---

## 6. Web dashboard (doctors / admins)

React + Vite app in `frontend/web-doctor`. In development it proxies
`/api`, `/hubs` (SignalR), and `/uploads` to `http://localhost:5000`
(see `vite.config.ts`), so no environment variables are needed — just make
sure the API is running first.

```bash
cd frontend/web-doctor
npm install
npm run dev
```

Open the URL Vite prints (default **http://localhost:5173**) and sign in
with a seed account below.

Other scripts: `npm run build` (production build), `npm run preview`,
`npm run lint`.

---

## 7. Seed accounts (Development only)

When the API starts in **Development** with an empty `Users` table, it seeds
demo data: faculties/years/departments/groups, course **CS101**, folders, and
these accounts (passwords are the dev defaults defined in `Program.cs` —
change/remove them before any real deployment; seeding never runs in
Production):

| Role | Email | Password |
|---|---|---|
| Admin | `admin@mindtag.edu` | `Admin123!` |
| Doctor | `doctor@university.edu` | `Password123!` |
| Teaching Assistant | `ta@university.edu` | `Password123!` |
| Student | `student@university.edu` | `Password123!` |
| Student | `student2@university.edu` | `Password123!` |

Notes:

- The first student login **binds that phone** to the account. Logging a
  second student account in on the same phone suspends both accounts pending
  admin review (device-binding protection). Use different devices/emulators
  per student, or reset bindings from the admin dashboard.
- To re-seed from scratch, stop the API, drop the `Mindtag` database (or
  `docker compose down -v`), re-apply migrations, and start again.

---

## 8. Mobile student app

Expo SDK 55 / React Native 0.83 app in `frontend/mobile-student`. It contains
native Android code (on-device Arabic/English TTS, PDF reader assets), so it
needs a **development build** — Expo Go will not work.

### 8.1 Install and point it at your API

```bash
cd frontend/mobile-student
npm install
cp .env.example .env.local     # Windows: Copy-Item .env.example .env.local
```

Edit `.env.local` and set `EXPO_PUBLIC_API_URL` to your PC's LAN IP, e.g.
`http://192.168.1.10:5000`. Find the IP with `ipconfig` (Windows) or
`ifconfig` / `ip addr` (macOS/Linux). The phone and PC must be on the
**same Wi-Fi network**, and the API must be running (Development binds
`0.0.0.0:5000`). On the Android emulator you can use `http://10.0.2.2:5000`
instead. You can also change the server URL later from the app's login screen.

### 8.2 Build and run on Android

Requirements: JDK 17 (`JAVA_HOME` set), Android SDK (`ANDROID_HOME` /
`ANDROID_SDK_ROOT` set, platform-tools on PATH), USB debugging enabled or an
emulator running.

```bash
npm run android        # expo run:android — builds the native app and installs it
```

For subsequent JS-only changes, start the bundler and reload the installed
dev build:

```bash
npm start              # expo start
```

To produce a release APK directly with Gradle (wrapper is committed in
`frontend/mobile-student/android`):

```bash
cd frontend/mobile-student/android
./gradlew assembleRelease        # Windows: gradlew.bat assembleRelease
# APK: app/build/outputs/apk/release/
```

Release builds are signed with the debug keystore by default — fine for
direct installation/testing, not for Play Store distribution. Remember the
API URL is baked in at build time from `EXPO_PUBLIC_API_URL`, so set it
before building an APK you hand to someone else.

### 8.3 iOS

`npm run ios` works on macOS with Xcode, but the native TTS module is
Android-only; expect reduced functionality on iOS.

---

## 9. Ports at a glance

| Service | Port |
|---|---|
| API (Development) | `5000` (`0.0.0.0`) |
| Web dashboard (Vite dev) | `5173` |
| SQL Server (Docker) | `1433` |
| Redis (Docker) | `6379` |
| Expo Metro bundler | `8081` |

Health checks: `GET /health` (liveness), `GET /health/ready` (DB + Redis + storage).
Hangfire dashboard: `/hangfire` (auth required by default).

---

## 10. Project structure

```text
Mindtag/
├── backend/
│   ├── Mindtag.API/              # ASP.NET Core API: controllers, hubs, Program.cs, appsettings
│   ├── Mindtag.Core/             # Domain: entities, enums, settings, DTOs
│   ├── Mindtag.Infrastructure/   # EF Core DbContext, Data/Migrations, repositories, jobs
│   ├── Mindtag.Tests/            # Backend tests
│   └── Mindtag.sln
├── frontend/
│   ├── web-doctor/               # React + Vite dashboard (doctors/admins)
│   └── mobile-student/           # Expo / React Native student app
│       └── android/              # Native Android: TTS module, ONNX models, PDF reader
├── docker-compose.yml            # Dev SQL Server + Redis
├── global.json                   # Pinned .NET SDK 10.0.404
├── SETUP.md                      # This guide
└── README.md
```

---

## 11. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `Jwt:AccessSecret must be configured with at least 32 bytes` (or `QrSecurity:HmacSecret`) | Fill both secrets in `appsettings.json` or env vars (Section 3). |
| `Database schema is not ready. Apply migrations...` | Run `dotnet ef database update` (Section 4.2) before starting the API. |
| `SQL Server is unavailable. Refusing to start...` | Docker containers not up/healthy, wrong password, or port 1433 taken. Check `docker compose ps` and that the password matches in both `docker-compose.yml` and `appsettings.json`. |
| `Redis unavailable... Falling back to MemoryCache` | Harmless in Development. Start Redis (`docker compose up -d redis`) if you want real caching/rate limiting. Production refuses to start without Redis. |
| Port 5000 already in use | Another API instance is running. Stop it, or find it with `netstat -ano \| findstr :5000` (Windows) / `lsof -i :5000` (macOS/Linux). |
| Web dashboard loads but API calls fail | API not running on `localhost:5000`, or you opened the built files without the Vite proxy. Use `npm run dev` for local development. |
| Phone can't reach the API | Same Wi-Fi? Correct LAN IP in `.env.local` (not `localhost`)? Windows Firewall allowing port 5000? API running in Development (binds `0.0.0.0:5000`)? Test `http://<PC-IP>:5000/health` in the phone browser. |
| Student login says device mismatch / account suspended | Device binding: the account is bound to another phone, or two student accounts were used on one phone. Reset the binding from the admin dashboard. |
| Android build fails on Gradle/JDK | Use JDK 17 exactly, set `JAVA_HOME` and `ANDROID_HOME`, accept SDK licenses (`sdkmanager --licenses`), and make sure `npm install` completed (native build needs `node_modules`). |
| `dotnet` uses the wrong SDK / `global.json` error | Install .NET SDK 10.0.404+ (10.0.4xx band). `dotnet --list-sdks` shows what's installed. |
| Seed accounts don't exist | Seeding only runs in Development with an empty `Users` table. Check `ASPNETCORE_ENVIRONMENT` isn't set to Production, and reset the DB if it already has users. |

---

## 12. Production notes (brief)

- Set `ASPNETCORE_ENVIRONMENT=Production`; the API then **requires** SQL
  Server and Redis, rejects `dev-only-` secrets, and never seeds demo data.
- Apply migrations as a reviewed deployment step before starting the new API
  version; startup fails fast if the schema is behind.
- Supply every secret via environment variables / a secret manager, never via
  committed files. Rotate any secret that was ever committed.
- Serve the web dashboard build behind the same origin as the API (the
  production build calls relative paths), and give the mobile app an HTTPS
  `EXPO_PUBLIC_API_URL`.
