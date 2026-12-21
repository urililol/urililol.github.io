param(
    [int]$Port = 8080
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$prefix = "http://localhost:$Port/"

$mimeTypes = @{
    '.html' = 'text/html; charset=utf-8'
    '.js'   = 'application/javascript; charset=utf-8'
    '.mjs'  = 'application/javascript; charset=utf-8'
    '.css'  = 'text/css; charset=utf-8'
    '.json' = 'application/json; charset=utf-8'
    '.svg'  = 'image/svg+xml'
    '.png'  = 'image/png'
    '.jpg'  = 'image/jpeg'
    '.ico'  = 'image/x-icon'
    '.woff2'= 'font/woff2'
}

$listener = $null
$boundPort = $Port
for ($p = $Port; $p -lt ($Port + 20); $p++) {
    $tryListener = New-Object System.Net.HttpListener
    $tryPrefix = "http://localhost:$p/"
    $tryListener.Prefixes.Add($tryPrefix)
    try {
        $tryListener.Start()
        $listener = $tryListener
        $boundPort = $p
        $prefix = $tryPrefix
        break
    } catch {
        try { $tryListener.Close() } catch {}
    }
}

if (-not $listener) {
    throw "Could not bind any port between $Port and $($Port + 19)."
}

Write-Host "Aigues Braves Catalunya server listening on $prefix"
Write-Host "Serving directory: $root"

try {
    while ($listener.IsListening) {
        $context = $listener.GetContext()
        $request = $context.Request
        $response = $context.Response

        $rawPath = $request.Url.AbsolutePath
        if ($rawPath -eq '/') { $rawPath = '/index.html' }

        $relPath = [uri]::UnescapeDataString($rawPath).TrimStart('/') -replace '/', '\'
        $fullPath = [System.IO.Path]::GetFullPath((Join-Path $root $relPath))
        $rootFull = [System.IO.Path]::GetFullPath($root)

        if (-not $fullPath.StartsWith($rootFull, [System.StringComparison]::OrdinalIgnoreCase)) {
            $response.StatusCode = 403
            $response.Close()
            continue
        }

        if ((Test-Path -LiteralPath $fullPath) -and -not (Get-Item -LiteralPath $fullPath).PSIsContainer) {
            $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
            $contentType = if ($mimeTypes.ContainsKey($ext)) { $mimeTypes[$ext] } else { 'application/octet-stream' }
            $bytes = [System.IO.File]::ReadAllBytes($fullPath)

            $response.StatusCode = 200
            $response.ContentType = $contentType
            $response.Headers['Cache-Control'] = 'no-cache, no-store, must-revalidate'
            $response.ContentLength64 = $bytes.Length
            $response.OutputStream.Write($bytes, 0, $bytes.Length)
        } else {
            $response.StatusCode = 404
            $msg = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found: $rawPath")
            $response.ContentType = 'text/plain; charset=utf-8'
            $response.ContentLength64 = $msg.Length
            $response.OutputStream.Write($msg, 0, $msg.Length)
        }

        $response.Close()
    }
} finally {
    $listener.Stop()
    $listener.Close()
}
