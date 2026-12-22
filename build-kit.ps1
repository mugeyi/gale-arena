param([ValidateSet('core','arena','research')][string]$Kind = 'core', [string]$ArchiveDir = '')
$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath $PSScriptRoot
$folder = Join-Path $PSScriptRoot ('.work/kit-' + [guid]::NewGuid().ToString('N'))
try {
  New-Item -ItemType Directory -Path $folder | Out-Null
  if ($Kind -eq 'research' -and !$ArchiveDir) { throw "Specify -ArchiveDir pointing to the output of kit/prepare-research.mjs" }
  $name = & node ./kit-manifest.mjs $folder $Kind $ArchiveDir
  if ($LASTEXITCODE -ne 0 -or $name -notmatch '^Gale-Strategy-Kit-v[\w-]+\.zip$') { throw 'Kit manifest failed' }
  $output = Join-Path $PSScriptRoot $name
  if (Test-Path -LiteralPath $output) { throw "Already exists: $name. Verify it or choose a new revision." }
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  [IO.Compression.ZipFile]::CreateFromDirectory($folder, $output)
  Get-FileHash -LiteralPath $output -Algorithm SHA256
} finally {
  Pop-Location
  if (Test-Path -LiteralPath $folder) {
    $dir = (Resolve-Path -LiteralPath $folder).Path
    if ((Split-Path -Parent $dir) -eq (Join-Path $PSScriptRoot '.work') -and (Split-Path -Leaf $dir) -match '^kit-[a-f0-9]{32}$') {
      Remove-Item -LiteralPath $dir -Recurse -Force
    }
  }
}
