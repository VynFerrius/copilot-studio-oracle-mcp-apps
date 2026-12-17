<#
.SYNOPSIS
  Despliega (o actualiza) Oracle Database Free, los datos de demo, el servidor MCP y HTTPS en la VM.
.DESCRIPTION
  Genera contraseñas aleatorias la primera vez y las guarda cifradas (DPAPI/SecureString) en StateDir.
  Nunca se escriben en el repositorio.
.EXAMPLE
  ./infra/02-desplegar.ps1 -ResourceGroup rg-oracle-mcp-demo -Fqdn mi-oracle-mcp-demo.swedencentral.cloudapp.azure.com
  ./infra/02-desplegar.ps1 ... -UpdateOnly            # solo código/UI
  ./infra/02-desplegar.ps1 ... -UpdateOnly -Reseed    # recarga los datos de demo
#>
param(
    [Parameter(Mandatory)] [string]$ResourceGroup,
    [Parameter(Mandatory)] [string]$Fqdn,
    [string]$VmName = "vm-oracle-mcp",
    [int]$ExpiryHours = 48,
    [string]$StateDir = "$HOME/.oracle-mcp-demo",
    [switch]$UpdateOnly,
    [switch]$Reseed,
    # Optional Microsoft Entra ID settings (Copilot Cowork plugin). Without them, only the API key is accepted.
    [string]$EntraTenantId,
    [string]$EntraClientId,
    [string]$EntraSsoAppIdUri
)
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
New-Item -ItemType Directory -Force $StateDir | Out-Null
$secretFile = Join-Path $StateDir "secrets.clixml"
$keys = "ADMIN_PASSWORD", "OP_PASSWORD", "DW_PASSWORD", "DB_PASSWORD", "WRITER_PASSWORD", "API_PASSWORD"
$secrets = if (Test-Path $secretFile) { Import-Clixml $secretFile } else { @{} }
foreach ($k in $keys) {
    if (-not $secrets.ContainsKey($k)) {
        $secrets[$k] = ConvertTo-SecureString ("Ora" + [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(12))) -AsPlainText -Force
    }
}
$secrets | Export-Clixml $secretFile
function Reveal([string]$Key) { [Net.NetworkCredential]::new("", $secrets[$Key]).Password }

function Invoke-Remote([string]$Script) {
    $path = Join-Path $StateDir "run.sh"
    $encoded = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($Script.Replace("`r`n", "`n")))
    [IO.File]::WriteAllText($path, "printf '%s' '$encoded' | base64 -d | /bin/bash`n", [Text.UTF8Encoding]::new($false))
    try {
        $json = az vm run-command invoke -g $ResourceGroup -n $VmName --command-id RunShellScript --scripts "@$path" -o json
        if ($LASTEXITCODE -ne 0) { throw "Azure Run Command ha fallado." }
        $result = $json | ConvertFrom-Json
        $result.value | ForEach-Object { Write-Host $_.message }
        if (($result.value.message -join "`n") -notmatch "ORACLE_DEMO_OK") { throw "El script remoto no terminó correctamente." }
    } finally { Remove-Item -LiteralPath $path -Force }
}

$archive = Join-Path $StateDir "payload.tar.gz"
& tar -czf $archive --exclude=node_modules --exclude=app.bundle.js -C $root backend infra
if ($LASTEXITCODE -ne 0) { throw "No se pudo empaquetar." }
$payload = [Convert]::ToBase64String([IO.File]::ReadAllBytes($archive))
Remove-Item $archive

$entraEnv = if ($EntraTenantId -and $EntraClientId) {
    "ENTRA_TENANT_ID=$EntraTenantId`nENTRA_CLIENT_ID=$EntraClientId`nENTRA_SCOPE=oracle.access`nPUBLIC_MCP_URL=https://$Fqdn/mcp`n" +
    $(if ($EntraSsoAppIdUri) { "ENTRA_SSO_APP_ID_URI=$EntraSsoAppIdUri`n" } else { "" })
} else { "" }
$files = @{
    "secrets.env" = "OP_PASSWORD=$(Reveal 'OP_PASSWORD')`nDW_PASSWORD=$(Reveal 'DW_PASSWORD')`nDB_PASSWORD=$(Reveal 'DB_PASSWORD')`nWRITER_PASSWORD=$(Reveal 'WRITER_PASSWORD')`nDEMO_HOST=$Fqdn`n"
    "oracle.env"  = "ORACLE_PWD=$(Reveal 'ADMIN_PASSWORD')`nORACLE_CHARACTERSET=AL32UTF8`n"
    "api.env"     = "DB_PASSWORD=$(Reveal 'DB_PASSWORD')`nDB_WRITER_PASSWORD=$(Reveal 'WRITER_PASSWORD')`nAPI_PASSWORD=$(Reveal 'API_PASSWORD')`n    DB_CONNECT_STRING=oracle-finance:1521/FREEPDB1`n$entraEnv"
}
$script = "set -euo pipefail`numask 077`ninstall -d -m 700 /opt/oracle-finance`n"
$script += "printf '%s' '$payload' | base64 -d | tar -xz -C /opt/oracle-finance`n"
$script += "find /opt/oracle-finance -maxdepth 2 -type f \( -name '*.sh' -o -name '*.sql' \) -exec sed -i 's/\r`$//' {} +`n"
foreach ($name in $files.Keys) {
    $b64 = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($files[$name]))
    $script += "printf '%s' '$b64' | base64 -d > /opt/oracle-finance/$name`n"
}
$script += "cp /opt/oracle-finance/infra/deallocate.sh /opt/oracle-finance/deallocate.sh`n"
if ($UpdateOnly) {
    $script += "RESEED=$([int][bool]$Reseed) bash /opt/oracle-finance/infra/update.sh`n"
} else {
    $expiry = [DateTime]::UtcNow.AddHours($ExpiryHours).ToString("yyyy-MM-dd HH:mm:ss") + " UTC"
    $script += (Get-Content "$PSScriptRoot/set-expiry.sh" -Raw).Replace("__EXPIRY__", $expiry) + "`n"
    $script += "bash /opt/oracle-finance/infra/bootstrap.sh`n"
}
$script += "echo ORACLE_DEMO_OK`n"
Invoke-Remote $script
"Servidor MCP: https://$Fqdn/mcp  (cabecera x-api-key; la clave está en $secretFile)"
