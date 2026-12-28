param(
  [string]$InputJson = "",
  [string]$OutDir = "d:\googleplay\blocky-cars-offline\assets\textures",
  [string]$OutJs = "d:\googleplay\blocky-cars-offline\js\textures.js",
  [int]$TilePx = 128
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

if (-not $InputJson -or -not (Test-Path $InputJson)) {
  throw "Provide -InputJson pointing to JSON map of { id, key, name, src }"
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$entries = Get-Content -Raw -Path $InputJson -Encoding UTF8 | ConvertFrom-Json

$cols = 4
$rows = 4
$atlasW = $cols * $TilePx
$atlasH = $rows * $TilePx

$atlasBmp = New-Object System.Drawing.Bitmap($atlasW, $atlasH, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$atlasG = [System.Drawing.Graphics]::FromImage($atlasBmp)
$atlasG.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$atlasG.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
$atlasG.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
$atlasG.Clear([System.Drawing.Color]::FromArgb(255, 255, 255, 255))

$texDict = [ordered]@{ NONE = -1 }

foreach ($e in $entries) {
  $id = [int]$e.id
  $key = [string]$e.key
  $name = [string]$e.name
  $srcPath = [string]$e.src
  if (-not (Test-Path $srcPath)) {
    throw "Missing source texture for $key ($id): $srcPath"
  }

  $srcImg = [System.Drawing.Image]::FromFile($srcPath)
  try {
    # Crop centered square if source aspect ratio isn't 1:1
    $sw = $srcImg.Width
    $sh = $srcImg.Height
    $side = [Math]::Min($sw, $sh)
    $sx = [int](($sw - $side) / 2)
    $sy = [int](($sh - $side) / 2)
    $srcRect = New-Object System.Drawing.Rectangle($sx, $sy, $side, $side)

    # Save individual 128x128 tile PNG
    $tileBmp = New-Object System.Drawing.Bitmap($TilePx, $TilePx, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $tg = [System.Drawing.Graphics]::FromImage($tileBmp)
    $tg.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $tg.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
    $tg.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $dstTileRect = New-Object System.Drawing.Rectangle(0, 0, $TilePx, $TilePx)
    $tg.DrawImage($srcImg, $dstTileRect, $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
    $tg.Dispose()

    $tileOut = Join-Path $OutDir ("tile_{0:D2}_{1}.png" -f $id, $name)
    $tileBmp.Save($tileOut, [System.Drawing.Imaging.ImageFormat]::Png)

    # Composite into 4x4 atlas
    $col = $id % $cols
    $row = [Math]::Floor($id / $cols)
    $dstAtlasRect = New-Object System.Drawing.Rectangle(($col * $TilePx), ($row * $TilePx), $TilePx, $TilePx)
    $atlasG.DrawImage($tileBmp, $dstAtlasRect)
    $tileBmp.Dispose()

    $texDict[$key] = $id
  } finally {
    $srcImg.Dispose()
  }
}

$atlasG.Dispose()

$atlasPath = Join-Path $OutDir "block_atlas.png"
$atlasBmp.Save($atlasPath, [System.Drawing.Imaging.ImageFormat]::Png)
$atlasBmp.Dispose()

$bytes = [System.IO.File]::ReadAllBytes($atlasPath)
$b64 = [System.Convert]::ToBase64String($bytes)
$atlasUri = "data:image/png;base64,$b64"

$texLines = @()
foreach ($k in $texDict.Keys) {
  $texLines += ("    {0}: {1}" -f $k, $texDict[$k])
}
$texBody = $texLines -join ",`n"

$js = @"
/* Blocky Cars Offline v4.0 — Nano Banana AI-Generated 4x4 Texture Atlas
 * Auto-packed by tools/pack_textures.ps1 from assets/textures/tile_*.png
 * Base64 Data URI guarantees 100% offline file:// WebGL sampling with zero CORS errors.
 */
(function (global) {
  'use strict';

  var TEX = {
$texBody
  };

  var COLS = $cols;
  var ROWS = $rows;
  var TILE_PX = $TilePx;
  var ATLAS_URI = '$atlasUri';

  function getCssBgPosition(texId) {
    var tid = Math.max(0, Math.min(COLS * ROWS - 1, texId | 0));
    var col = tid % COLS;
    var row = Math.floor(tid / COLS);
    var px = (COLS > 1) ? (col * 100 / (COLS - 1)) : 0;
    var py = (ROWS > 1) ? (row * 100 / (ROWS - 1)) : 0;
    return px.toFixed(4) + '% ' + py.toFixed(4) + '%';
  }

  global.BC_TEXTURES = {
    COLS: COLS,
    ROWS: ROWS,
    TILE_PX: TILE_PX,
    TEX: TEX,
    ATLAS_URI: ATLAS_URI,
    getCssBgPosition: getCssBgPosition,
  };
})(window);
"@

[System.IO.File]::WriteAllText($OutJs, $js, (New-Object System.Text.UTF8Encoding($false)))

$kb = [Math]::Round($bytes.Length / 1024, 1)
$jsKb = [Math]::Round((Get-Item $OutJs).Length / 1024, 1)
Write-Output ("Packed {0} tiles -> {1} ({2} KB PNG) -> {3} ({4} KB JS)" -f $entries.Count, $atlasPath, $kb, $OutJs, $jsKb)
