[CmdletBinding(SupportsShouldProcess)]
param(
    [Parameter(Mandatory)][string]$AwsProfile,
    [Parameter(Mandatory)][ValidatePattern('^\d{12}$')][string]$ExpectedAccount,
    [Parameter(Mandatory)][ValidatePattern('^[^\s@]+@[^\s@]+\.[^\s@]+$')][string]$BudgetEmail,
    [Parameter(Mandatory)][ValidateRange(1,100000)][decimal]$MonthlyLimit
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
function Invoke-AwsJson {
    param([string[]]$Arguments)
    $result = & aws @Arguments --profile $AwsProfile --region us-east-1 --output json --no-cli-pager
    if ($LASTEXITCODE -ne 0) { throw "AWS command failed: $($Arguments -join ' ')" }
    if ($result) { return ($result -join "`n" | ConvertFrom-Json) }
}
$identity = Invoke-AwsJson -Arguments @('sts','get-caller-identity')
if ($identity.Account -ne $ExpectedAccount) { throw 'AWS account mismatch. No changes made.' }
$name = 'MDP-Account-Monthly-Guardrail'
$existing = Invoke-AwsJson -Arguments @('budgets','describe-budgets','--account-id',$ExpectedAccount)
if ($null -eq $existing) { throw 'AWS returned no budget discovery response.' }
$budgetProperty = $existing.PSObject.Properties['Budgets']
$existingBudgets = @()
if ($null -ne $budgetProperty -and $null -ne $budgetProperty.Value) {
    $existingBudgets = @($budgetProperty.Value)
}
if (@($existingBudgets | Where-Object { $_.BudgetName -eq $name }).Count -gt 0) {
    Write-Output 'Budget already exists. No changes made; review its thresholds in the AWS console.'
    return
}
$notifications = @(
    foreach ($threshold in @(50,80,100)) {
        @{ Notification = @{ NotificationType='ACTUAL'; ComparisonOperator='GREATER_THAN'; Threshold=$threshold; ThresholdType='PERCENTAGE' }; Subscribers=@(@{SubscriptionType='EMAIL';Address=$BudgetEmail}) }
    }
    @{ Notification = @{ NotificationType='FORECASTED'; ComparisonOperator='GREATER_THAN'; Threshold=100; ThresholdType='PERCENTAGE' }; Subscribers=@(@{SubscriptionType='EMAIL';Address=$BudgetEmail}) }
)
$request = @{
    AccountId=$ExpectedAccount
    Budget=@{BudgetName=$name;BudgetLimit=@{Amount=$MonthlyLimit.ToString([Globalization.CultureInfo]::InvariantCulture);Unit='USD'};TimeUnit='MONTHLY';BudgetType='COST'}
    NotificationsWithSubscribers=$notifications
}
if ($PSCmdlet.ShouldProcess("$ExpectedAccount/$name", 'Create monthly cost budget')) {
    $file = [IO.Path]::GetTempFileName()
    try {
        [IO.File]::WriteAllText($file, ($request | ConvertTo-Json -Depth 10), (New-Object System.Text.UTF8Encoding($false)))
        Invoke-AwsJson -Arguments @('budgets','create-budget','--cli-input-json',("file://" + ($file -replace '\\','/')))
        Invoke-AwsJson -Arguments @('budgets','describe-budget','--account-id',$ExpectedAccount,'--budget-name',$name)
    } finally { Remove-Item -LiteralPath $file -Force }
}
