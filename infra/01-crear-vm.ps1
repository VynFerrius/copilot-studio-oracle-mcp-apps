<#
.SYNOPSIS
  Crea la VM de Azure que aloja Oracle Database Free y el servidor MCP.
.EXAMPLE
  ./infra/01-crear-vm.ps1 -ResourceGroup rg-oracle-mcp-demo -Location swedencentral -DnsLabel mi-oracle-mcp-demo
#>
param(
    [Parameter(Mandatory)] [string]$ResourceGroup,
    [Parameter(Mandatory)] [string]$Location,
    [Parameter(Mandatory)] [string]$DnsLabel,
    [string]$VmName = "vm-oracle-mcp",
    [string]$Size = "Standard_B2als_v2",
    [string]$StateDir = "$HOME/.oracle-mcp-demo"
)
$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force $StateDir | Out-Null
$key = Join-Path $StateDir "vm-key"
if (-not (Test-Path "$key.pub")) { ssh-keygen -t ed25519 -f $key -N '""' -C oracle-mcp-demo | Out-Null }

az provider register --namespace Microsoft.Compute --wait
az provider register --namespace Microsoft.Network --wait
az group create -n $ResourceGroup -l $Location --tags purpose=oracle-mcp-demo data=synthetic -o none

# Sin puertos de administración públicos: la administración se hace con 'az vm run-command'.
az vm create -g $ResourceGroup -n $VmName -l $Location --image Ubuntu2204 --size $Size `
    --admin-username demoadmin --ssh-key-values "$key.pub" --nsg-rule NONE `
    --public-ip-address-dns-name $DnsLabel --public-ip-sku Standard --storage-sku Standard_LRS `
    --os-disk-size-gb 64 --assign-identity --custom-data "$PSScriptRoot/cloud-init.yml" -o none
if ($LASTEXITCODE -ne 0) { throw "No se pudo crear la VM (revisa capacidad del tamaño $Size en $Location)." }

$vm = az vm show -g $ResourceGroup -n $VmName -o json | ConvertFrom-Json
# La identidad de la VM solo puede desasignarse a sí misma (apagado automático por coste).
az role assignment create --assignee-object-id $vm.identity.principalId --assignee-principal-type ServicePrincipal `
    --role "Virtual Machine Contributor" --scope $vm.id -o none

# Solo 80 (validación del certificado) y 443. El puerto de Oracle nunca se publica.
$nic = az network nic show --ids $vm.networkProfile.networkInterfaces[0].id -o json | ConvertFrom-Json
$nsgs = @($nic.networkSecurityGroup.id)
$subnet = az network vnet subnet show --ids $nic.ipConfigurations[0].subnet.id -o json | ConvertFrom-Json
if ($subnet.networkSecurityGroup) { $nsgs += $subnet.networkSecurityGroup.id }
foreach ($nsg in $nsgs | Where-Object { $_ }) {
    $n = Split-Path $nsg -Leaf
    az network nsg rule create -g $ResourceGroup --nsg-name $n -n AllowHttps --priority 1000 --direction Inbound `
        --access Allow --protocol Tcp --source-address-prefixes Internet --destination-port-ranges 80 443 -o none
}
"FQDN: $DnsLabel.$Location.cloudapp.azure.com"
