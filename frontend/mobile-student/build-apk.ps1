$ErrorActionPreference = "Stop"

# Redirect every download, cache, temp, and config directory away from C: to E:
$dirs = @(
  "E:\npm-cache",
  "E:\.expo",
  "E:\.gradle",
  "E:\MovedFolders\.android",
  "E:\dotnet-cache\temp",
  "E:\dotnet-cache\localappdata",
  "E:\dotnet-cache\appdata",
  "E:\dotnet-cache\eas-build",
  "E:\dotnet-cache\xdg-cache",
  "E:\dotnet-cache\xdg-data",
  "E:\dotnet-cache\xdg-config",
  "E:\dotnet-cache\expo-check"
)
foreach ($d in $dirs) { New-Item -ItemType Directory -Force -Path $d | Out-Null }

$env:NPM_CONFIG_CACHE           = "E:\npm-cache"
$env:NPM_CONFIG_TMP             = "E:\dotnet-cache\temp"
$env:npm_config_cache           = "E:\npm-cache"
$env:EXPO_HOME                  = "E:\.expo"
$env:EAS_LOCAL_BUILD_WORKINGDIR = "E:\dotnet-cache\eas-build"
$env:GRADLE_USER_HOME           = "E:\.gradle"
$env:ANDROID_HOME               = "E:\AndroidSDK"
$env:ANDROID_SDK_ROOT           = "E:\AndroidSDK"
$env:ANDROID_USER_HOME          = "E:\MovedFolders\.android"
$env:LOCALAPPDATA               = "E:\dotnet-cache\localappdata"
$env:APPDATA                    = "E:\dotnet-cache\appdata"
$env:TEMP                       = "E:\dotnet-cache\temp"
$env:TMP                        = "E:\dotnet-cache\temp"
$env:XDG_CACHE_HOME             = "E:\dotnet-cache\xdg-cache"
$env:XDG_DATA_HOME              = "E:\dotnet-cache\xdg-data"
$env:XDG_CONFIG_HOME            = "E:\dotnet-cache\xdg-config"

Set-Location -Path $PSScriptRoot

Write-Host "[1/4] Installing Expo SDK 55 compatible dependencies (cache -> E:\npm-cache)..." -ForegroundColor Cyan
npm install
if ($LASTEXITCODE -ne 0) { throw "npm install failed." }

Write-Host "[2/4] Running TypeScript typecheck..." -ForegroundColor Cyan
& "$PSScriptRoot\node_modules\.bin\tsc.cmd" --noEmit --pretty false
if ($LASTEXITCODE -ne 0) { throw "TypeScript check failed." }

Write-Host "[3/4] Testing Android JS bundle export (output -> E:\dotnet-cache\expo-check)..." -ForegroundColor Cyan
npx expo export --platform android --output-dir "E:\dotnet-cache\expo-check" --clear
if ($LASTEXITCODE -ne 0) { throw "Expo bundle export failed." }

Write-Host "[4/4] Starting EAS cloud APK build (preview profile, state -> E:\.expo)..." -ForegroundColor Green
npx eas-cli build -p android --profile preview
