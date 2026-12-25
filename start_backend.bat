@echo off
cd /d D:\LifeDrop\backend

:: Load .env into environment variables
for /f "usebackq tokens=1,* delims==" %%a in ("D:\LifeDrop\backend\.env") do (
    if not "%%a"=="" (
        if not "%%a"==":" (
            if not "%%a"~1,==":" set "%%a=%%b"
        )
    )
)

echo MONGODB_URI length: %MONGODB_URI%
echo PORT=%PORT%
echo BETTER_AUTH_SECRET=%BETTER_AUTH_SECRET%

set "CLIENT_URL=http://localhost:3000"
set "CORS_ORIGIN=http://localhost:3000"
set "BETTER_AUTH_URL=http://localhost:5000"
set "NEXT_PUBLIC_APP_URL=http://localhost:3000"

echo CLIENT_URL=%CLIENT_URL%
echo BETTER_AUTH_URL=%BETTER_AUTH_URL%

node dist\server.js
