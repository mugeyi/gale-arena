$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$folder = Join-Path $PSScriptRoot ('kit-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $folder | Out-Null
$files = @('ARENA.md','STRATEGY.md','cup.js','cup-demo.json','cup-small.json',
'arena.js','program.js','orders.js','terrain.js','local.js','classic.js','sim.js',
'conditions.js','cavalry.js','mounts.js','mount-contact.js','mount-summary.js','mount-plan.json','mount-cup.json','ride-plan.json','bow-plan.json','bow-cup.json','debrief.js','returns.js','replay.js','example.json','league.js')
$files += [regex]::Matches((Get-Content -Encoding UTF8 -Raw STRATEGY.md),'\]\(([\w-]+\.json)\)') | ForEach-Object {$_.Groups[1].Value}
Copy-Item -LiteralPath ($files | Sort-Object -Unique) -Destination $folder
'{"name":"gale-strategy-kit","private":true,"type":"module","version":"24.0.0"}' | Set-Content -Encoding ascii (Join-Path $folder 'package.json')
Compress-Archive -Path (Join-Path $folder '*') -DestinationPath 'Gale-Strategy-Kit.zip' -Force
$resolved = (Resolve-Path -LiteralPath $folder).Path
if ((Split-Path -Parent $resolved) -eq $PSScriptRoot -and (Split-Path -Leaf $resolved) -match '^kit-[a-f0-9]{32}$') {
  Remove-Item -LiteralPath $resolved -Recurse -Force
}
