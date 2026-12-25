@echo off
cd /d D:\LifeDrop\backend

:: Load secrets from local .env file (not committed to git)
call :load_env
if "%BETTER_AUTH_SECRET%"=="" (
  echo [ERROR] BETTER_AUTH_SECRET is not set. Add it to backend\.env
  exit /b 1
)

set "PORT=5000"
set "GROQ_MODEL=openai/gpt-oss-20b"

:: Override for local development
set "BETTER_AUTH_URL=http://localhost:5000"
set "CLIENT_URL=http://localhost:3000"
set "CORS_ORIGIN=http://localhost:3000"
set "NEXT_PUBLIC_APP_URL=http://localhost:3000"

echo Starting backend on http://localhost:5000 ...
node dist\server.js
goto :eof

:: Parse .env file and set environment variables (skips secrets already set)
:load_env
if not exist ".env" (
  echo [ERROR] .env file not found. Create backend\.env with your secrets.
  exit /b 1
)
for /f "tokens=1,* delims==" %%a in ('findstr /v "^#" .env') do (
  if "%%a" neq "" (
    if "%%b" neq "" (
      if "%%a"=="MONGODB_URI" set "MONGODB_URI=%%b"
      if "%%a"=="BETTER_AUTH_SECRET" set "BETTER_AUTH_SECRET=%%b"
      if "%%a"=="STRIPE_SECRET_KEY" set "STRIPE_SECRET_KEY=%%b"
      if "%%a"=="STRIPE_WEBHOOK_SECRET" set "STRIPE_WEBHOOK_SECRET=%%b"
      if "%%a"=="GROQ_API_KEY" set "GROQ_API_KEY=%%b"
    )
  )
)
goto :eof
