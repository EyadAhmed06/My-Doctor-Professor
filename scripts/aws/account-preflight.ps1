[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$AwsProfile,
    [Parameter(Mandatory)][ValidatePattern('^\d{12}$')][string]$ExpectedAccount,
    [string]$Region
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
function Invoke-AwsJson {
    param([string[]]$Arguments)
    $result = & aws @Arguments --profile $AwsProfile --output json --no-cli-pager
    if ($LASTEXITCODE -ne 0) { throw "AWS command failed: $($Arguments -join ' ')" }
    return ($result -join "`n" | ConvertFrom-Json)
}
$identity = Invoke-AwsJson -Arguments @('sts','get-caller-identity')
if ($identity.Account -ne $ExpectedAccount) { throw 'AWS account mismatch. No changes made.' }
if (-not $Region) {
    $Region = (& aws configure get region --profile $AwsProfile).Trim()
    if ($LASTEXITCODE -ne 0 -or -not $Region) { throw 'Set the authorized workload region explicitly.' }
}
$ec2 = Invoke-AwsJson -Arguments @('ec2','describe-instances','--region',$Region,'--query','Reservations[].Instances[].{Id:InstanceId,Type:InstanceType,State:State.Name}')
$rds = Invoke-AwsJson -Arguments @('rds','describe-db-instances','--region',$Region,'--query','DBInstances[].{Id:DBInstanceIdentifier,State:DBInstanceStatus}')
$s3 = Invoke-AwsJson -Arguments @('s3api','list-buckets','--region',$Region,'--query','Buckets[].Name')
$budgets = Invoke-AwsJson -Arguments @('budgets','describe-budgets','--account-id',$ExpectedAccount,'--region','us-east-1','--query','Budgets[].{Name:BudgetName,Limit:BudgetLimit}')
[ordered]@{
    Account = $identity.Account
    Region = $Region
    Instances = @($ec2 | Where-Object { $_ -ne $null })
    Databases = @($rds | Where-Object { $_ -ne $null })
    Buckets = @($s3 | Where-Object { $_ -ne $null })
    Budgets = @($budgets | Where-Object { $_ -ne $null })
    Mode = 'ReadOnly'
} | ConvertTo-Json -Depth 10
