# Preenche o resultado esperado ("r") de cada caso de app/tests/fixtures/lote/regras.json com o que a biblioteca em
# PowerShell responde hoje. Para um caso novo, escreva so a entrada ("e") e rode este script; depois confira o "r" e rode
# os testes das duas implementacoes. So ASCII: assim o arquivo nao depende de BOM.
#   powershell -File tests\Gerar-Casos-Regras.ps1
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'CasosRegras.ps1')

$arquivo = Join-Path $PSScriptRoot '..\app\tests\fixtures\lote\regras.json'
$casos = Get-Content -LiteralPath $arquivo -Raw -Encoding UTF8 | ConvertFrom-Json
$saida = [ordered]@{}
foreach ($grupo in @($casos.PSObject.Properties)) {
  $lista = New-Object System.Collections.ArrayList
  foreach ($caso in @($grupo.Value)) {
    [void]$lista.Add([ordered]@{ e = $caso.e; r = (Get-SaidaDaRegra $grupo.Name $caso.e) })
  }
  $saida[$grupo.Name] = [object[]]$lista.ToArray()
}
# o ConvertTo-Json do 5.1 escapa ' < > & e indenta de um jeito ruim: o Node regrava o arquivo legivel
$tmp = [IO.Path]::GetTempFileName()
[IO.File]::WriteAllText($tmp, (ConvertTo-JsonDoCaso $saida), (New-Object Text.UTF8Encoding $false))
& node -e "const fs=require('fs');fs.writeFileSync(process.argv[2],JSON.stringify(JSON.parse(fs.readFileSync(process.argv[1],'utf8')),null,1)+'\n')" $tmp $arquivo
if ($LASTEXITCODE -ne 0) { throw 'o Node nao conseguiu gravar os casos' }
Remove-Item -LiteralPath $tmp -Force
Write-Host "Casos gravados em $arquivo"
