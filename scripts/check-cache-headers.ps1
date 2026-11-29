# Lee C:\Users\pablo\Proyectos\medicion-cache\sample-50-for-cache-check.txt
# (50 slugs de comercio, archivo fuera del repo), hace una request HEAD contra
# el preview de Vercel por cada uno, con 1s de pausa entre requests, y al
# final tabula x-vercel-cache (HIT/MISS/STALE/PRERENDER/otros) + el header Age
# cuando lo informa.
#
# -Part 1 usa los primeros 25 slugs de la lista, -Part 2 los últimos 25.
# Sin -Part, usa todos los slugs del archivo.
#
# -BaseUrl y -SlugsFile son opcionales: sin pasarlos, usa los valores de
# siempre (preview viejo + sample-50-for-cache-check.txt).
#
# Uso:
#   powershell -ExecutionPolicy Bypass -File scripts\check-cache-headers.ps1 -Part 1
#   powershell -ExecutionPolicy Bypass -File scripts\check-cache-headers.ps1 -Part 2
#   powershell -ExecutionPolicy Bypass -File scripts\check-cache-headers.ps1 -BaseUrl "https://<preview>.vercel.app/comercios" -SlugsFile "C:\ruta\slugs.txt"

param(
    [ValidateSet(1, 2)]
    [int]$Part,

    [string]$BaseUrl,

    [string]$SlugsFile
)

$ErrorActionPreference = 'Stop'

$baseUrl = if ($BaseUrl) { $BaseUrl } else { 'https://promoardesa-fm29zbdm8-estacionmascotera.vercel.app/comercios' }
$slugsFile = if ($SlugsFile) { $SlugsFile } else { 'C:\Users\pablo\Proyectos\medicion-cache\sample-50-for-cache-check.txt' }
$userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

$allSlugs = @(Get-Content $slugsFile | Where-Object { $_.Trim() -ne '' })

if ($Part -eq 1) {
    $slugs = $allSlugs[0..24]
} elseif ($Part -eq 2) {
    $slugs = $allSlugs[-25..-1]
} else {
    $slugs = $allSlugs
}

$counts = @{ HIT = 0; MISS = 0; STALE = 0; PRERENDER = 0; OTHER = 0 }
$results = @()

foreach ($slug in $slugs) {
    $url = "$baseUrl/$slug"
    try {
        $resp = Invoke-WebRequest -Uri $url -Method Head -UserAgent $userAgent -UseBasicParsing -TimeoutSec 15
        $cacheStatus = $resp.Headers['x-vercel-cache']
        if (-not $cacheStatus) { $cacheStatus = $resp.Headers['X-Vercel-Cache'] }
        $age = $resp.Headers['Age']
        $httpStatus = $resp.StatusCode
    } catch {
        $cacheStatus = $null
        $age = $null
        $httpStatus = if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { 'ERROR' }
    }

    if (-not $cacheStatus) { $cacheStatus = '(sin header)' }

    $key = $cacheStatus.ToString().ToUpper()
    if ($counts.ContainsKey($key)) {
        $counts[$key]++
    } else {
        $counts.OTHER++
    }

    $ageStr = if ($age) { $age } else { '-' }
    Write-Host ("{0,-45} status={1,-6} cache={2,-12} age={3}" -f $slug, $httpStatus, $cacheStatus, $ageStr)

    $results += [PSCustomObject]@{ Slug = $slug; HttpStatus = $httpStatus; CacheStatus = $cacheStatus; Age = $ageStr }

    Start-Sleep -Seconds 1
}

Write-Host ""
Write-Host "=== Resumen (total $($slugs.Count)) ==="
Write-Host ("HIT:       {0}" -f $counts.HIT)
Write-Host ("MISS:      {0}" -f $counts.MISS)
Write-Host ("STALE:     {0}" -f $counts.STALE)
Write-Host ("PRERENDER: {0}" -f $counts.PRERENDER)
Write-Host ("OTHER:     {0}" -f $counts.OTHER)

$withAge = $results | Where-Object { $_.Age -ne '-' }
if ($withAge.Count -gt 0) {
    Write-Host ""
    Write-Host "=== Age informado ($($withAge.Count) de $($slugs.Count)) ==="
    $withAge | ForEach-Object { Write-Host ("{0,-45} age={1}" -f $_.Slug, $_.Age) }
}
