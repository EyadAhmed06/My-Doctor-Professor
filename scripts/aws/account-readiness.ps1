[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$AwsProfile,
    [Parameter(Mandatory)][ValidatePattern('^\d{12}$')][string]$ExpectedAccount,
    [string]$Region,
    [Parameter(Mandatory)][ValidatePattern('^[^\s@]+@[^\s@]+\.[^\s@]+$')][string]$BudgetEmail,
    [Parameter(Mandatory)][ValidateRange(1,100000)][decimal]$MonthlyLimit,
    [switch]$ApplyBudget
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
function Step([int]$Number,[string]$Message) {
    Write-Host "[$Number/4] $Message" -ForegroundColor Cyan
    Write-Progress -Activity 'MDP account readiness' -Status $Message -PercentComplete (($Number-1)*25)
}
try {
    Step 1 'Verify identity and discover existing infrastructure'
    $inventory = & (Join-Path $PSScriptRoot 'account-preflight.ps1') -AwsProfile $AwsProfile -ExpectedAccount $ExpectedAccount -Region $Region
    $inventory | Write-Output
    Step 2 'Configure account cost protection'
    if ($ApplyBudget) {
        & (Join-Path $PSScriptRoot 'account-budget.ps1') -AwsProfile $AwsProfile -ExpectedAccount $ExpectedAccount -BudgetEmail $BudgetEmail -MonthlyLimit $MonthlyLimit
    } else {
        Write-Host 'Preview only: use -ApplyBudget to authorize budget creation.'
    }
    Step 3 'Read account credit balance (reporting only)'
    $plan = & aws freetier get-account-plan-state --profile $AwsProfile --region us-east-1 --output json --no-cli-pager
    if ($LASTEXITCODE -eq 0) { $plan | Write-Output } else { Write-Warning 'Free Tier plan reporting unavailable.' }
    Step 4 'Finish readiness report'
    Write-Host 'No application resources were created or deleted. Production migration is a separate operation.' -ForegroundColor Green
} finally {
    Write-Progress -Activity 'MDP account readiness' -Completed
}
