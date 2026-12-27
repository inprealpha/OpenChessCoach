param($Script,$Url,$Out)
$ErrorActionPreference='Stop'
$ast=[Management.Automation.Language.Parser]::ParseFile($Script,[ref]$null,[ref]$null)
$f=$ast.FindAll({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Save-Download'},$true)[0]
. ([scriptblock]::Create($f.Extent.Text))
"PowerShell $($PSVersionTable.PSVersion)"
$ProgressPreference='SilentlyContinue'
foreach($i in 1,2){
$t=Measure-Command { Invoke-WebRequest -UseBasicParsing -Uri $Url -OutFile "$Out.a" }; "before: {0:n1} s" -f $t.TotalSeconds
$t=Measure-Command { Save-Download $Url "$Out.b" }; "after: {0:n1} s" -f $t.TotalSeconds}
(Get-FileHash "$Out.a").Hash -eq (Get-FileHash "$Out.b").Hash
try { Save-Download "$Url-none" "$Out.c" } catch { "missing file: $($_.Exception.GetBaseException().Message)" }
