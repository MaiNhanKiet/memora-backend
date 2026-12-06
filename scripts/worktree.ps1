<#
.SYNOPSIS
  Create or remove an agent worktree next to the repo (..\wt\<name>) that shares
  node_modules and the generated Prisma clients with the main repo through junctions.

.EXAMPLE
  powershell -File scripts/worktree.ps1 new claims-p2 feat/after-sales-claims-phase2
  powershell -File scripts/worktree.ps1 new hotfix fix/x -Base origin/main
  powershell -File scripts/worktree.ps1 remove claims-p2
  powershell -File scripts/worktree.ps1 remove claims-p2 -Force -DeleteBranch

.NOTES
  remove: junctions are deleted first (only the link, never the target), then the
  worktree. -Force is needed when the worktree has uncommitted changes. -DeleteBranch
  runs `git branch -d` (refuses an unmerged branch).
#>
param(
  [Parameter(Mandatory = $true, Position = 0)][ValidateSet('new', 'remove')] [string]$Action,
  [Parameter(Mandatory = $true, Position = 1)] [string]$Name,
  [Parameter(Position = 2)] [string]$Branch,
  [string]$Base = 'origin/dev',
  [switch]$Force,
  [switch]$DeleteBranch
)

$ErrorActionPreference = 'Stop'

if ($Name -notmatch '^[A-Za-z0-9][A-Za-z0-9._-]*$') {
  throw "Invalid worktree name '$Name' (letters, digits, . _ - only)."
}

$Repo = (git rev-parse --show-toplevel).Trim()
$WtRoot = Join-Path (Split-Path $Repo -Parent) 'wt'
$Wt = Join-Path $WtRoot $Name
$Services = @('iam-service', 'commerce-service', 'operations-service', 'experience-service')
$Links = @('node_modules') + ($Services | ForEach-Object { "apps/$_/generated" })

function Test-Junction([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path)) { return $false }
  $item = Get-Item -LiteralPath $Path -Force
  return [bool]($item.Attributes -band [IO.FileAttributes]::ReparsePoint)
}

if ($Action -eq 'new') {
  if (-not $Branch) { throw 'Usage: new <name> <branch> [-Base origin/dev]' }
  if (Test-Path -LiteralPath $Wt) { throw "Worktree folder already exists: $Wt" }
  git -C $Repo fetch -q origin
  if ($LASTEXITCODE -ne 0) { throw 'git fetch failed' }
  git -C $Repo worktree add -q -b $Branch $Wt $Base
  if ($LASTEXITCODE -ne 0) { throw 'git worktree add failed' }
  foreach ($link in $Links) {
    $target = Join-Path $Repo $link
    if (-not (Test-Path -LiteralPath $target)) { continue }
    New-Item -ItemType Junction -Path (Join-Path $Wt $link) -Target $target | Out-Null
  }
  $head = (git -C $Wt log --oneline -1).Trim()
  Write-Output "Created $Wt on $Branch from $Base ($head)"
  return
}

# remove
if (-not (Test-Path -LiteralPath $Wt)) { throw "No worktree at $Wt" }
foreach ($link in $Links) {
  $path = Join-Path $Wt $link
  if (Test-Junction $path) {
    # Deleting the junction object removes only the link, never the target folder.
    (Get-Item -LiteralPath $path -Force).Delete()
  }
}
foreach ($link in $Links) {
  $target = Join-Path $Repo $link
  if (($link -eq 'node_modules') -and -not (Test-Path -LiteralPath (Join-Path $target '.bin'))) {
    throw "Main repo node_modules looks damaged; stopping before removing the worktree."
  }
}
$branchName = (git -C $Wt rev-parse --abbrev-ref HEAD).Trim()
if ($Force) { git -C $Repo worktree remove --force $Wt } else { git -C $Repo worktree remove $Wt }
if ($LASTEXITCODE -ne 0) { throw 'git worktree remove failed (use -Force if it has uncommitted changes).' }
Write-Output "Removed $Wt"
if ($DeleteBranch) {
  git -C $Repo branch -d $branchName
  if ($LASTEXITCODE -ne 0) { throw "Branch $branchName not deleted (not merged?)." }
}
