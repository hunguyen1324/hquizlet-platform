# Keep the token out of arguments and generated runner scripts.
function Invoke-GhcrLogin {
    param([Parameter(Mandatory)][scriptblock]$Login)
    if ([string]::IsNullOrWhiteSpace($env:GHCR_TOKEN)) { throw 'Missing GHCR_TOKEN' }
    $PSNativeCommandUseErrorActionPreference = $false
    for ($attempt = 1; $attempt -le 5; $attempt++) {
        $output = & $Login 2>&1
        $status = $LASTEXITCODE
        if ($status -eq 0) {
            Write-Host 'GHCR login succeeded'
            return
        }
        $message = $output -join ' '
        if ($message -match 'unauthorized|denied|forbidden|invalid credentials|authentication failed') {
            throw 'GHCR login rejected. Check token permissions and username.'
        }
        if ($message -notmatch 'timeout|timed out|connection reset|connection refused|temporary failure|no such host|unexpected EOF|network is unreachable|context deadline|too many requests|bad gateway|service unavailable|\b(429|50[0234])\b') {
            throw "GHCR login failed (exit $status). Check Docker, SSH and network configuration."
        }
        if ($attempt -eq 5) { throw "GHCR unavailable after $attempt login attempts (exit $status)" }
        $delay = 5 * [math]::Pow(2, $attempt - 1)
        Write-Warning "GHCR connection failed on attempt $attempt. Retrying in $delay seconds."
        Start-Sleep -Seconds $delay
    }
}
