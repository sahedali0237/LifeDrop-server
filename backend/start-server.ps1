$env:MONGODB_URI = (Select-String -Pattern "^MONGODB_URI=" -Path ".env" | ForEach-Object { $_.Line.Substring($_.Line.IndexOf('=')+1) })
$env:BETTER_AUTH_SECRET = (Select-String -Pattern "^BETTER_AUTH_SECRET=" -Path ".env" | ForEach-Object { $_.Line.Substring($_.Line.IndexOf('=')+1) })
$env:BETTER_AUTH_URL = (Select-String -Pattern "^BETTER_AUTH_URL=" -Path ".env" | ForEach-Object { $_.Line.Substring($_.Line.IndexOf('=')+1) })
$env:CORS_ORIGIN = (Select-String -Pattern "^CORS_ORIGIN=" -Path ".env" | ForEach-Object { $_.Line.Substring($_.Line.IndexOf('=')+1) })
$env:PORT = (Select-String -Pattern "^PORT=" -Path ".env" | ForEach-Object { $_.Line.Substring($_.Line.IndexOf('=')+1) })
npx tsx src/server.ts
