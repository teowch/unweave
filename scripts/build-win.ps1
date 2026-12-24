param([switch]$Unpacked)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
$env:UNWEAVE_STAGE = 'stage-' + [Guid]::NewGuid().ToString('N')
$stage = "dist-electron/$env:UNWEAVE_STAGE"
New-Item -ItemType Directory -Path $stage -Force | Out-Null
$archive = 'dist-electron/python-3.12.16-20261215.tar.gz'
$sha = '51ce1061f62891598a63d3adefd55d4e6381ac82f2d2dbc7fe352511789831da'
if (!(Test-Path -LiteralPath $archive) -or (Get-FileHash $archive).Hash -ne $sha) {
    curl.exe --fail --silent --show-error --location --retry 3 -o $archive 'https://github.com/astral-sh/python-build-standalone/releases/download/20261215/cpython-3.12.16%2B20261215-x86_64-pc-windows-msvc-install_only_stripped.tar.gz'
    if ($LASTEXITCODE -or (Get-FileHash $archive).Hash -ne $sha) { throw 'Python archive verification failed.' }
}
tar.exe -xf $archive -C $stage
if ($LASTEXITCODE) { throw 'Python extraction failed.' }
npm.cmd --prefix frontend run build
if ($LASTEXITCODE) { throw 'Failed to build the frontend.' }
Set-Location electron
$builderArgs = @('--win', '--x64', '--publish', 'never')
if ($Unpacked) { $builderArgs += '--dir' }
& .\node_modules\.bin\electron-builder.cmd @builderArgs
if ($LASTEXITCODE) { throw 'Desktop packaging failed.' }
