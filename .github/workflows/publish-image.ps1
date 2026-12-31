param(
    [Parameter(Mandatory)][ValidateSet('web','gateway','auth','study','quiz','class','payment','file')][string]$Service,
    [Parameter(Mandatory)][string]$Owner,
    [Parameter(Mandatory)][string]$Commit,
    [switch]$LocalOnly
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
$image = "ghcr.io/$($Owner.ToLowerInvariant())/hquizlet-platform-$Service"
$file = 'infra/docker/go-service.Dockerfile'
$argument = "SERVICE=$Service"
if ($Service -eq 'web') {
    $file = 'infra/docker/web-prod.Dockerfile'
    $argument = 'VITE_GATEWAY_URL=/api'
}
$flags = @('buildx','build','-f',$file,'--build-arg',$argument)
if ($LocalOnly) {
    docker @flags --load -t "local/hquizlet-$Service`:check" .
    if ($LASTEXITCODE -ne 0) { throw "Local build failed for $Service" }
    return
}
for ($attempt = 1; $attempt -le 4; $attempt++) {
    docker @flags --push -t "${image}:$Commit" -t "${image}:latest" .
    if ($LASTEXITCODE -eq 0) { return }
    if ($attempt -eq 4) { throw "Failed to publish ${image}:$Commit after $attempt attempts" }
    $delay = 10 * [math]::Pow(2, $attempt - 1)
    Write-Warning "Buildx failed for $Service (attempt $attempt). Retrying in $delay seconds."
    Start-Sleep -Seconds $delay
}
