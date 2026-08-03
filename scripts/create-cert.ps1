$ErrorActionPreference = "Stop"

$cert = New-SelfSignedCertificate `
  -Type CodeSigningCert `
  -Subject "CN=Trading Tracker, O=Trading Tracker Team" `
  -KeyUsage DigitalSignature `
  -KeySpec Signature `
  -KeyLength 2048 `
  -KeyAlgorithm RSA `
  -HashAlgorithm SHA256 `
  -CertStoreLocation "Cert:\CurrentUser\My" `
  -NotAfter (Get-Date).AddYears(5)

Write-Output "Certificate created. Thumbprint: $($cert.Thumbprint)"
$cert | Select-Object Thumbprint, Subject, NotAfter | Format-List

# Export to .pfx file
$pfxPath = Join-Path $PSScriptRoot ".." "app" "trading-tracker-cert.pfx"
$pfxPassword = "tradingtracker2026" | ConvertTo-SecureString -AsPlainText -Force

Export-PfxCertificate `
  -Cert $cert `
  -FilePath $pfxPath `
  -Password $pfxPassword

Write-Output "PFX exported to: $pfxPath"
Write-Output "Certificate password: tradingtracker2026"

# Also export the public .cer for distribution
$cerPath = Join-Path $PSScriptRoot ".." "app" "trading-tracker-cert.cer"
Export-Certificate -Cert $cert -FilePath $cerPath -Type CERT
Write-Output "CER exported to: $cerPath"
