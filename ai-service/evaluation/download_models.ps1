param([string]$ModelDir = "$PSScriptRoot\models")
$ErrorActionPreference = 'Stop'
$commit = '48b10fa505aeb51fbd127fc60a5c660040e823b7'
$models = @{
  'face_detection_yunet_2023mar.onnx' = '8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4'
  'face_recognition_sface_2021dec.onnx' = '0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79'
}
New-Item -ItemType Directory -Force $ModelDir | Out-Null
foreach ($name in $models.Keys) {
  $target = Join-Path $ModelDir $name
  $url = "https://media.githubusercontent.com/media/opencv/opencv_zoo/$commit/models/$($(if ($name -like '*yunet*') { 'face_detection_yunet' } else { 'face_recognition_sface' }))/$name"
  Invoke-WebRequest -Uri $url -OutFile $target -UseBasicParsing
  $hash = (Get-FileHash $target -Algorithm SHA256).Hash.ToLowerInvariant()
  if ((Get-Item $target).Length -lt 256 -or $hash -ne $models[$name]) { Remove-Item -LiteralPath $target; throw "Invalid or mismatched artifact: $name" }
  if ((Get-Content -LiteralPath $target -AsByteStream -TotalCount 64 | ForEach-Object {[char]$_}) -join '' -match 'git-lfs.github.com/spec/v1') { Remove-Item -LiteralPath $target; throw "Git LFS pointer downloaded: $name" }
  Write-Output "$name $hash verified"
}
