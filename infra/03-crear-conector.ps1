<#
.SYNOPSIS
  Crea el conector personalizado MCP (Streamable HTTP + clave de API), su conexión y la referencia de conexión en Power Platform.
.NOTES
  Copilot Studio guarda en caché la lista de herramientas de cada conector. Si añades o quitas herramientas
  en el servidor MCP, crea un conector con otro -Nombre y vuelve a enlazarlo en el agente.
.EXAMPLE
  ./infra/03-crear-conector.ps1 -EnvironmentId <id-entorno> -OrgUrl https://<org>.crm4.dynamics.com -Fqdn mi-oracle-mcp-demo.swedencentral.cloudapp.azure.com
#>
param(
    [Parameter(Mandatory)] [string]$EnvironmentId,
    [Parameter(Mandatory)] [string]$OrgUrl,
    [Parameter(Mandatory)] [string]$Fqdn,
    [string]$Nombre = "Oracle Business MCP",
    [string]$ReferenceName = "new_oraclebusinessmcp",
    [string]$StateDir = "$HOME/.oracle-mcp-demo"
)
$ErrorActionPreference = "Stop"
$secrets = Import-Clixml (Join-Path $StateDir "secrets.clixml")
$apiKey = [Net.NetworkCredential]::new("", $secrets.API_PASSWORD).Password

$tok = az account get-access-token --resource https://service.powerapps.com/ --query accessToken -o tsv
$H = @{ Authorization = "Bearer $tok" }
$base = "https://api.powerapps.com/providers/Microsoft.PowerApps/apis"
$filter = "api-version=2016-11-01&`$filter=environment eq '$EnvironmentId'"
function Send([string]$Method, [string]$Url, $Body) {
    $json = $Body | ConvertTo-Json -Depth 40
    Invoke-RestMethod $Url -Method $Method -Headers $H -ContentType "application/json; charset=utf-8" -Body ([Text.Encoding]::UTF8.GetBytes($json))
}

# Definición mínima: una operación POST /mcp marcada con x-ms-agentic-protocol para que Copilot Studio la trate como servidor MCP.
$spec = [ordered]@{
    swagger = "2.0"
    info = [ordered]@{ title = $Nombre; description = "Servidor MCP sobre Oracle (ERP + Data Warehouse) con paneles MCP Apps."; version = "1.0.0" }
    host = $Fqdn; basePath = "/"; schemes = @("https")
    consumes = @("application/json"); produces = @("application/json")
    paths = [ordered]@{ "/mcp" = [ordered]@{ post = [ordered]@{
        summary = "Oracle Business MCP"; operationId = "InvokeMCP"
        "x-ms-agentic-protocol" = "mcp-streamable-1.0"
        responses = [ordered]@{ "200" = @{ description = "Success" } } } } }
    securityDefinitions = [ordered]@{ api_key = [ordered]@{ type = "apiKey"; in = "header"; name = "x-api-key" } }
    security = @(@{ api_key = @() })
}
$props = @{
    description = "Servidor MCP sobre Oracle con datos ficticios."
    iconBrandColor = "#C74634"; capabilities = @(); environment = @{ name = $EnvironmentId }
    backendService = @{ serviceUrl = "https://$Fqdn/" }; openApiDefinition = $spec
    connectionParameters = @{ api_key = @{ type = "securestring"; uiDefinition = @{
        displayName = "Clave de API"; description = "Clave del servidor MCP"; tooltip = "Clave de API"
        constraints = @{ tabIndex = 2; clearText = $false; required = "true" } } } }
}
$existing = (Invoke-RestMethod "$base`?$filter" -Headers $H).value | Where-Object { $_.properties.displayName -eq $Nombre } | Select-Object -First 1
$api = if ($existing) { Send Patch "$base/$($existing.name)`?$filter" @{ properties = $props } | Out-Null; $existing.name }
       else { (Send Post "$base`?$filter" @{ properties = $props + @{ displayName = $Nombre } }).name }

$conn = (Invoke-RestMethod "$base/$api/connections?$filter" -Headers $H).value | Where-Object { $_.properties.displayName -eq $Nombre } | Select-Object -First 1
$connId = if ($conn) { $conn.name } else { [guid]::NewGuid().ToString("N") }
$r = Send Put "$base/$api/connections/$connId`?$filter" @{ properties = @{
    displayName = $Nombre; environment = @{ id = "/providers/Microsoft.PowerApps/environments/$EnvironmentId"; name = $EnvironmentId }
    connectionParameters = @{ api_key = $apiKey } } }
if ($r.properties.statuses[0].status -ne "Connected") { throw "La conexión no quedó en estado Connected." }

$dvTok = az account get-access-token --resource $OrgUrl --query accessToken -o tsv
$DH = @{ Authorization = "Bearer $dvTok"; Accept = "application/json"; "OData-Version" = "4.0" }
$dv = "$($OrgUrl.TrimEnd('/'))/api/data/v9.2"
$cr = (Invoke-RestMethod "$dv/connectionreferences?`$select=connectionreferenceid&`$filter=connectionreferencelogicalname eq '$ReferenceName'" -Headers $DH).value | Select-Object -First 1
$body = @{ connectionreferencedisplayname = $Nombre; connectorid = "/providers/Microsoft.PowerApps/apis/$api"; connectionid = $r.name }
if ($cr) { Invoke-RestMethod "$dv/connectionreferences($($cr.connectionreferenceid))" -Method Patch -Headers $DH -ContentType "application/json" -Body ($body | ConvertTo-Json) | Out-Null }
else { Invoke-RestMethod "$dv/connectionreferences" -Method Post -Headers $DH -ContentType "application/json" -Body (($body + @{ connectionreferencelogicalname = $ReferenceName }) | ConvertTo-Json) | Out-Null }

"CONNECTOR_ID=$api"
"CONNECTION_REFERENCE=$ReferenceName"
"Espera 2-5 minutos antes de añadirlo al agente: los conectores nuevos tardan en propagarse."
