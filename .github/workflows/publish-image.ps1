param(
    [Parameter(Mandatory)][ValidateSet('web','gateway','auth','study','quiz','class','payment','file')][string]$Service,
    [Parameter(Mandatory)][string]$Owner,
    [Parameter(Mandatory)][string]$Commit,
    [switch]$LocalOnly
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
$engine = docker info --format '{{.OSType}}' 2>$null
if ($LASTEXITCODE -ne 0 -and $env:OS -eq 'Windows_NT' -and (docker context show) -eq 'desktop-linux') {
    Write-Host 'Waiting for Docker Desktop Linux Engine...'
    docker desktop start --timeout 120
    if ($LASTEXITCODE -ne 0) { throw 'Docker Desktop startup failed. Check Docker Desktop and WSL on the runner.' }
    $engine = docker info --format '{{.OSType}}'
}
if ($LASTEXITCODE -ne 0 -or $engine -ne 'linux') {
    throw 'Docker Linux Engine is unavailable. Check docker context show and docker info on the runner.'
}
$image = "ghcr.io/$($Owner.ToLowerInvariant())/hquizlet-platform-$Service"
$file = 'infra/docker/go-service.Dockerfile'
$argument = "SERVICE=$Service"
if ($Service -eq 'web') {
    $file = 'infra/docker/web-prod.Dockerfile'
    $argument = 'VITE_GATEWAY_URL=/api'
}
# This fleet is amd64 only. Publish one image manifest without an attestation index.
$flags = @('buildx','build','--platform=linux/amd64','--provenance=false','--sbom=false','-f',$file,'--build-arg',$argument)
if ($LocalOnly) {
    docker @flags --load -t "local/hquizlet-$Service`:check" .
    if ($LASTEXITCODE -ne 0) { throw "Local build failed for $Service" }
    return
}
for ($attempt = 1; $attempt -le 4; $attempt++) {
    docker @flags --push -t "${image}:$Commit" -t "${image}:latest" .
    if ($LASTEXITCODE -eq 0) {
        # Verify the SHA tag through the registry before allowing deploy-app.
        docker pull --platform=linux/amd64 "${image}:$Commit"
        if ($LASTEXITCODE -eq 0) { return }
    }
    if ($attempt -eq 4) { throw "Failed to publish ${image}:$Commit after $attempt attempts" }
    $delay = 10 * [math]::Pow(2, $attempt - 1)
    Write-Warning "Publish or pull verification failed for $Service (attempt $attempt). Retrying in $delay seconds."
    Start-Sleep -Seconds $delay
}
