param(
    [Parameter(Mandatory)][string]$Audio,
    [ValidateSet('auto','ja','en','vi')][string]$Language = 'auto'
)
$ErrorActionPreference = 'Stop'
$models = Join-Path $PSScriptRoot 'windows'
$inputPath = (Resolve-Path -LiteralPath $Audio).Path
$work = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString()))
$pcm = Join-Path $work.FullName 'input.pcm'
$srt = Join-Path $work.FullName 'output.srt'
try {
    & ffmpeg -nostdin -v error -protocol_whitelist file,pipe -i $inputPath -vn -t 1200 -ar 16000 -ac 1 -f s16le $pcm
    if ($LASTEXITCODE) { throw 'Audio conversion failed' }
    & (Join-Path $models 'hq-tinyasr.exe') $models $Language $pcm $srt
    if ($LASTEXITCODE) { throw 'TinyASR failed' }
    Get-Content -LiteralPath $srt -Raw -Encoding utf8
} finally {
    foreach ($file in $pcm, $srt) {
        if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file }
    }
    Remove-Item -LiteralPath $work.FullName
}
