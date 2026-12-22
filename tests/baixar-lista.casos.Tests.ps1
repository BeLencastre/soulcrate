#Requires -Modules @{ ModuleName = 'Pester'; ModuleVersion = '5.5.0' }
<#
  A biblioteca em PowerShell contra os casos que o motor em TypeScript tambem le
  (app/tests/fixtures/lote/regras.json). Se um caso falhar, a regra mudou: rode tests\Gerar-Casos-Regras.ps1, confira o
  que mudou e leve a mesma mudanca para app/src/motor. So ASCII: assim o arquivo nao depende de BOM.
#>

BeforeDiscovery {
  $casos = Get-Content -LiteralPath (Join-Path $PSScriptRoot '..\app\tests\fixtures\lote\regras.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  $Grupos = @($casos.PSObject.Properties | ForEach-Object { @{ Grupo = $_.Name; Casos = @($_.Value) } })
}

BeforeAll {
  . (Join-Path $PSScriptRoot 'CasosRegras.ps1')
}

Describe 'casos das regras compartilhados com o motor em TypeScript' {
  It '<Grupo>' -ForEach $Grupos {
    $falhas = foreach ($caso in $Casos) {
      $obtido = ConvertTo-JsonDoCaso (Get-SaidaDaRegra $Grupo $caso.e)
      $esperado = ConvertTo-JsonDoCaso $caso.r
      if ($obtido -cne $esperado) { "entrada $(ConvertTo-JsonDoCaso $caso.e): esperado $esperado, obtido $obtido" }
    }
    @($falhas) | Should -BeNullOrEmpty
  }
}
