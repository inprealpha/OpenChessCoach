# Installs, updates or uninstalls the standalone bundle on Windows without admin rights.
# Save the script locally before running it. -Archive accepts a trusted local ZIP.
[CmdletBinding()]
param(
  [string]$Version = 'latest',
  [string]$InstallDir = (Join-Path $env:LOCALAPPDATA 'OpenChessCoach'),
  [string]$Archive = '',
  [switch]$NoPath,
  [switch]$NoShortcut,
  [switch]$NoStart,
  [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'
$Repo = 'inprealpha/OpenChessCoach'
$InstallDir = [IO.Path]::GetFullPath($InstallDir).TrimEnd('\')
$ParentDir = [IO.Path]::GetDirectoryName($InstallDir)
if (-not $ParentDir) { throw 'Choose a dedicated install folder.' }
$DataDir = Join-Path $env:APPDATA 'ai-chess-coach'
if ($env:CHESS_COACH_DATA_DIR -match '^(?:[A-Za-z]:\\|\\\\)') { $DataDir = $env:CHESS_COACH_DATA_DIR }
if (([IO.Path]::GetFullPath($DataDir) + '\').StartsWith("$InstallDir\", [StringComparison]::OrdinalIgnoreCase)) {
  throw 'Choose an install folder separate from your saved games.'
}
# Windows' own list, under Settings, Apps. Its button removes the app.
$ListedKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\OpenChessCoach'
if (-not $NoShortcut) { $ShortcutPath = Join-Path ([Environment]::GetFolderPath('Programs')) 'OpenChessCoach.lnk' }

function Remove-FromUserPath([string]$Dir) {
  $current = [Environment]::GetEnvironmentVariable('Path', 'User')
  if (-not $current) { return }
  $kept = @($current -split ';' | Where-Object { $_.TrimEnd('\') -ne $Dir })
  [Environment]::SetEnvironmentVariable('Path', ($kept -join ';'), 'User')
}

function Add-ToUserPath([string]$Dir) {
  $current = [Environment]::GetEnvironmentVariable('Path', 'User')
  $changed = -not ($current -split ';' | Where-Object { $_ -and $_.TrimEnd('\') -eq $Dir })
  if ($changed) {
    $next = if ($current) { "$current;$Dir" } else { $Dir }
    [Environment]::SetEnvironmentVariable('Path', $next, 'User')
  }
  if (-not ($env:PATH -split ';' | Where-Object { $_ -and $_.TrimEnd('\') -eq $Dir })) {
    $env:PATH = "$Dir;$env:PATH"
  }
  return $changed
}

function Get-AppVersion([string]$Dir) {
  $manifest = Join-Path $Dir 'app\package.json'
  if ((Test-Path -LiteralPath $manifest -PathType Leaf) -and
      (Test-Path -LiteralPath (Join-Path $Dir 'openchesscoach.cmd') -PathType Leaf)) {
    $pkg = Get-Content -Raw -LiteralPath $manifest | ConvertFrom-Json
    if ($pkg.name -eq 'openchesscoach' -and $pkg.version) { return $pkg.version }
  }
  throw 'Could not identify an OpenChessCoach install. Choose a dedicated folder or check the archive.'
}

function Stop-App {
  $exe = Join-Path $InstallDir 'runtime\node.exe'
  if (-not [IO.File]::Exists($exe)) { return }
  # Ask a running app to stop. An older version doesn't know how, and is refused below.
  $ErrorActionPreference = 'Continue'
  & (Join-Path $InstallDir 'openchesscoach.cmd') --stop 2>&1 | Out-Null
  $ErrorActionPreference = 'Stop'
  # Windows allows partial recursive deletion when just the running executable is locked.
  # Require exclusive write access before touching the app, its shortcut or PATH.
  if (Get-Process -Name node -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe }) {
    throw 'OpenChessCoach is running and could not be stopped from here. Press Ctrl+C in its terminal, then retry. No files were removed.'
  }
  # Windows can hold the file for a moment after the program that used it has ended.
  for ($attempt = 0; ; $attempt++) {
    try {
      $handle = [IO.File]::Open($exe, [IO.FileMode]::Open, [IO.FileAccess]::ReadWrite, [IO.FileShare]::None)
      $handle.Dispose()
      return
    } catch {
      if ($attempt -ge 20) { throw 'OpenChessCoach is running or locked. Press Ctrl+C in its terminal, close the app and retry. No files were removed.' }
      Start-Sleep -Milliseconds 250
    }
  }
}

function Invoke-OnceReleased([string]$What, [scriptblock]$Do) {
  # Windows, its search or a virus scanner can hold a file or folder briefly. Try for up to five seconds.
  for ($attempt = 0; ; $attempt++) {
    try {
      & $Do
      return
    } catch {
      # Win32 access denied, sharing violation, or lock violation.
      $code = $_.Exception.GetBaseException().HResult -band 0xffff
      if ($code -notin 5, 32, 33 -or $attempt -ge 20) { throw }
      if ($attempt -eq 0) { Write-Host "Waiting for Windows to release the $What..." }
      Start-Sleep -Milliseconds 250
    }
  }
}

function Move-AppFolder([string]$Source, [string]$Destination) {
  Invoke-OnceReleased 'folder' { [IO.Directory]::Move($Source, $Destination) }
}

function Move-ExistingInstall([string]$Destination) {
  Stop-App
  # A terminal can still hold the folder open after the desktop stops.
  try {
    Move-AppFolder $InstallDir $Destination
  } catch {
    throw 'Windows could not move the install folder. Close any terminal or File Explorer windows open in that folder and retry. Previous install unchanged.'
  }
}

$Old = $null
$PathMarker = Join-Path $InstallDir '.occ-added-path'
$OwnPath = Test-Path -LiteralPath $PathMarker
if (Test-Path -LiteralPath $InstallDir) {
  if ((Get-Item -LiteralPath $InstallDir -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {
    throw 'Choose a dedicated install folder instead of a symbolic link or junction.'
  }
  $Old = Get-AppVersion $InstallDir
}

if ($Uninstall) {
  if ($Old) {
    $removed = Join-Path $ParentDir ([IO.Path]::GetRandomFileName())
    Stop-App
    # A version that never starts at login doesn't know this option.
    $ErrorActionPreference = 'Continue'
    & (Join-Path $InstallDir 'openchesscoach.cmd') --not-at-login 2>&1 | Out-Null
    $ErrorActionPreference = 'Stop'
    Move-ExistingInstall $removed
    Remove-Item -LiteralPath $removed -Recurse -Force
    Write-Host "Removed OpenChessCoach $Old."
  } else {
    Write-Host 'OpenChessCoach is already removed from this folder.'
  }
  if (-not $NoShortcut -and (Test-Path -LiteralPath $ShortcutPath)) {
    $sc = (New-Object -ComObject WScript.Shell).CreateShortcut($ShortcutPath)
    if ($sc.WorkingDirectory -eq $InstallDir -and $sc.Description -eq 'OpenChessCoach') {
      try {
        Invoke-OnceReleased 'shortcut' { [IO.File]::Delete($ShortcutPath) }
        Write-Host 'Removed the Start Menu shortcut.'
      } catch {
        # The app is gone already: finish the rest.
        Write-Warning "Windows could not remove the Start Menu shortcut. Delete it yourself: $ShortcutPath"
      }
    }
  }
  if (-not $NoShortcut -and (Get-ItemProperty $ListedKey -ErrorAction SilentlyContinue).InstallLocation -eq $InstallDir) {
    Remove-Item $ListedKey -Recurse
  }
  if (-not $NoPath -and $OwnPath) {
    Remove-FromUserPath $InstallDir
    Write-Host 'Removed the OpenChessCoach PATH entry.'
  } else {
    Write-Host 'User PATH unchanged.'
  }
  Write-Host "Games and Player Profile kept in $DataDir, unless you chose another folder. To remove them too, delete that folder."
  return
}

# PowerShell 5.1's Expand-Archive can report success after skipping an overlong path.
# Extract and check each file in a short staging folder on the destination drive.
function Expand-CheckedZip([string]$File, [string]$Destination) {
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $zip = $null
  try {
    $zip = [IO.Compression.ZipFile]::OpenRead($File)
    $root = 'openchesscoach/'
    $count = 0
    foreach ($entry in $zip.Entries) {
      $name = $entry.FullName.Replace('\', '/')
      if (-not $name.StartsWith($root, [StringComparison]::Ordinal)) { throw 'Unexpected ZIP root.' }
      if ($name.EndsWith('/')) { continue }
      $relative = $name.Substring($root.Length)
      if ($relative -match '(^|/)\.\.(/|$)|:|^/') { throw 'Unexpected file path in ZIP.' }
      $path = [IO.Path]::GetFullPath([IO.Path]::Combine($Destination, $relative))
      if (-not $path.StartsWith("$Destination\", [StringComparison]::OrdinalIgnoreCase)) {
        throw 'Unexpected destination in ZIP.'
      }
      if ($PSVersionTable.PSVersion.Major -le 5 -and
          ($path.Length -ge 260 -or $InstallDir.Length + 1 + $relative.Length -ge 260)) {
        throw 'Windows path too long.'
      }
      [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($path)) | Out-Null
      [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $path, $false)
      if (([IO.FileInfo]::new($path)).Length -ne $entry.Length) { throw 'Incomplete extracted file.' }
      $count++
      if (($count % 2000) -eq 0) { Write-Host "Extracted and checked $count files..." }
    }
    Write-Host "Checked all $count files."
  } catch {
    if (-not $zip -or $_.Exception.GetBaseException() -is [IO.InvalidDataException]) {
      throw 'Could not read the ZIP. Download a fresh copy and retry. Previous install unchanged.'
    }
    throw 'Could not unpack the app. Try a shorter -InstallDir and check free space. Previous install unchanged.'
  } finally {
    if ($zip) { $zip.Dispose() }
  }
}

# Says how far it is. Invoke-WebRequest's own progress bar makes a download many times slower.
function Save-Download([string]$Url, [string]$File) {
  $response = [Net.WebRequest]::Create($Url).GetResponse()
  try {
    $from = $response.GetResponseStream()
    $to = [IO.File]::Create($File)
    try {
      $total = [Math]::Round($response.ContentLength / 1MB)
      $buffer = New-Object byte[] 1MB
      $next = 10MB
      while (($read = $from.Read($buffer, 0, $buffer.Length)) -gt 0) {
        $to.Write($buffer, 0, $read)
        if ($to.Length -ge $next) {
          Write-Host "Downloaded $([Math]::Floor($to.Length / 1MB)) of $total MB..."
          $next += 10MB
        }
      }
    } finally { $to.Dispose() }
  } finally { $response.Dispose() }
}

# Stock Windows 10 PowerShell 5.1 can default to TLS 1.0.
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$archRaw = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
switch -Regex ($archRaw) {
  '^(AMD64|x64)$' { $Target = 'win-x64' }
  '^ARM64$'       { $Target = 'win-arm64' }
  default         { throw "Unsupported Windows architecture: $archRaw. OpenChessCoach requires 64-bit Windows (x64 or ARM64)." }
}

$ArchiveName = "openchesscoach-$Target.zip"
[IO.Directory]::CreateDirectory($ParentDir) | Out-Null
$TempDir = Join-Path $ParentDir ([IO.Path]::GetRandomFileName())
$Stage = Join-Path $ParentDir ([IO.Path]::GetRandomFileName())
$BackupDir = Join-Path $ParentDir ([IO.Path]::GetRandomFileName())
[IO.Directory]::CreateDirectory($TempDir) | Out-Null

try {
  Write-Host "OpenChessCoach for $Target. Allow about 100 MB for the download and 400 MB for the new app, plus your saves."
  if ($Archive) {
    $ZipPath = (Resolve-Path -LiteralPath $Archive).Path
  } else {
    $BaseUrl = if ($Version -eq 'latest') {
      "https://github.com/$Repo/releases/latest/download"
    } else {
      $Tag = if ($Version.StartsWith('v')) { $Version } else { "v$Version" }
      "https://github.com/$Repo/releases/download/$Tag"
    }
    if ($env:OPENCHESSCOACH_DOWNLOAD_URL) { $BaseUrl = $env:OPENCHESSCOACH_DOWNLOAD_URL } # For the release checks, before there is a release.
    $ZipPath = Join-Path $TempDir $ArchiveName
    $SumsPath = Join-Path $TempDir 'SHA256SUMS.txt'
    Write-Host 'Downloading the release checksums and app...'
    $ProgressPreference = 'SilentlyContinue' # Its progress bar makes the download many times slower.
    try {
      Invoke-WebRequest -UseBasicParsing -Uri "$BaseUrl/SHA256SUMS.txt" -OutFile $SumsPath
      Save-Download "$BaseUrl/$ArchiveName" $ZipPath
    } catch {
      throw 'Download failed. Check your connection and the release tag, then retry.'
    }
    Write-Host "Verifying $(([IO.FileInfo]::new($ZipPath)).Length) bytes..."
    $expectedLine = Get-Content -LiteralPath $SumsPath | Where-Object { $_ -match ("^([a-fA-F0-9]{64})\s+\*?" + [Regex]::Escape($ArchiveName) + "$") } | Select-Object -First 1
    if (-not $expectedLine) { throw "Could not find checksum for $ArchiveName in SHA256SUMS.txt." }
    $expectedHash = ($expectedLine -split '\s+')[0]
    # Not Get-FileHash: Windows PowerShell can't find it when a program that PowerShell 7 started runs this.
    $sha = [Security.Cryptography.SHA256]::Create()
    $file = [IO.File]::OpenRead($ZipPath)
    try { $hash = [BitConverter]::ToString($sha.ComputeHash($file)) -replace '-' } finally { $file.Dispose() }
    if ($hash -ne $expectedHash) {
      throw "Checksum mismatch for $ArchiveName. Check the release and retry."
    }
  }

  Write-Host 'Unpacking the app. This can take several minutes...'
  Expand-CheckedZip $ZipPath $Stage
  $New = Get-AppVersion $Stage
  if ($Version -ne 'latest' -and $Version.TrimStart('v') -ne $New) { throw "Requested $Version but the download contains $New." }
  Write-Host 'Checking the launcher...'
  $reported = & (Join-Path $Stage 'openchesscoach.cmd') --version
  if ($LASTEXITCODE -ne 0 -or "$reported" -ne "OpenChessCoach $New") {
    throw 'The new launcher failed its startup check. Previous install unchanged.'
  }

  $installed = $false
  try {
    if ($Old) { Move-ExistingInstall $BackupDir }
    try {
      Move-AppFolder $Stage $InstallDir
      $installed = $true
    } catch {
      throw 'Windows could not put the new app in place. Close any open launcher windows and retry.'
    }
  } finally {
    # Restore the old app even if the user interrupts the wait.
    if (-not $installed -and [IO.Directory]::Exists($BackupDir)) {
      try {
        Move-AppFolder $BackupDir $InstallDir
        Write-Host 'Previous install restored.'
      } catch {
        throw "Windows could not restore the previous app. It is still in '$BackupDir'. Close any open launcher windows and move it back to '$InstallDir'."
      }
    }
  }
  if (Test-Path -LiteralPath $BackupDir) { Remove-Item -LiteralPath $BackupDir -Recurse -Force }

  if ($Old -eq $New) { Write-Host "Reinstalled OpenChessCoach $New in $InstallDir." }
  elseif ($Old) { Write-Host "Updated OpenChessCoach from $Old to $New in $InstallDir." }
  else { Write-Host "Installed OpenChessCoach $New in $InstallDir." }
  Write-Host "Games and Player Profile kept. Default data folder: $DataDir"

  if (-not $NoPath -and (Add-ToUserPath $InstallDir)) {
    $OwnPath = $true
    Write-Host 'Added OpenChessCoach to your PATH. Open a new terminal to use openchesscoach.'
  } else {
    Write-Host 'User PATH unchanged.'
  }
  if ($OwnPath) { [IO.File]::WriteAllText($PathMarker, '') }

  $cmdPath = Join-Path $InstallDir 'openchesscoach.cmd'
  $escapedCmdPath = $cmdPath -replace "'", "''"
  if (-not $NoShortcut) {
    try {
      $ws = New-Object -ComObject WScript.Shell
      $sc = $ws.CreateShortcut($ShortcutPath)
      if ((Test-Path -LiteralPath $ShortcutPath) -and $sc.WorkingDirectory -ne $InstallDir) {
        throw 'The shortcut belongs to another install.'
      }
      # Minimised: the app opens in the browser, and says there why it can't start.
      $sc.TargetPath = $cmdPath
      $sc.Arguments = '--icon'
      $sc.WindowStyle = 7
      $sc.IconLocation = Join-Path $InstallDir 'icon.ico'
      $sc.WorkingDirectory = $InstallDir
      $sc.Description = 'OpenChessCoach'
      $sc.Save()
      Write-Host 'Open it from the Start Menu: OpenChessCoach.'
    } catch {
      Write-Warning 'Could not create the Start Menu shortcut. Use the command below.'
    }
    # Versions before this list was used don't bring their own copy of this script.
    $remover = Join-Path $InstallDir 'install.ps1'
    if (Test-Path -LiteralPath $remover) {
      New-Item $ListedKey -Force | Out-Null
      foreach ($entry in @{
        DisplayName = 'OpenChessCoach'; DisplayVersion = "$New"; Publisher = 'OpenChessCoach'; InstallLocation = $InstallDir
        DisplayIcon = Join-Path $InstallDir 'icon.ico'
        UninstallString = "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$remover`" -Uninstall -InstallDir `"$InstallDir`""
      }.GetEnumerator()) { New-ItemProperty $ListedKey -Name $entry.Key -Value $entry.Value | Out-Null }
      foreach ($no in 'NoModify', 'NoRepair') { New-ItemProperty $ListedKey -Name $no -Value 1 -PropertyType DWord | Out-Null }
    }
  }
  if ($NoStart) {
    Write-Host "Start it, with no account needed:`n  & '$escapedCmdPath' --background"
  } else {
    # Started by the shell, as from its icon. A program started from here directly inherits this script's
    # output, and an agent that runs the script would then wait until the app, or the browser, ends.
    $start = Start-Process -FilePath $cmdPath -ArgumentList '--background' -WindowStyle Hidden -PassThru
    if (-not $start.WaitForExit(90000)) { Write-Warning 'The app is slow to start.' }
    # Says where it runs. If it didn't start, this says why.
    & $cmdPath --background --no-open
    if ($LASTEXITCODE -ne 0) { throw 'Installed, but the app did not start. The reason is above.' }
  }
} finally {
  # A locked staging folder must not mask the recovery instructions above.
  if (Test-Path -LiteralPath $Stage) {
    try { Remove-Item -LiteralPath $Stage -Recurse -Force }
    catch { Write-Warning "Windows could not remove the temporary files in '$Stage'." }
  }
  if (Test-Path -LiteralPath $TempDir) { Remove-Item -LiteralPath $TempDir -Recurse -Force }
}
