# Casos das regras do lote que as duas implementacoes leem (app/tests/fixtures/lote/regras.json): o PowerShell aqui e o
# motor em TypeScript em app/tests/motor/regras.test.ts. Carregado por tests\Gerar-Casos-Regras.ps1 e por
# tests\baixar-lista.casos.Tests.ps1. So ASCII: assim o arquivo nao depende de BOM.
. (Join-Path $PSScriptRoot '..\baixar-lista.lib.ps1')

# opcoes do script que as funcoes da biblioteca leem do escopo de quem chama
function Set-OpcoesDoCaso($regras) {
  $script:NaoTolerarGrafia = -not ($null -eq $regras -or $regras.toleraGrafia -ne $false)
  $script:TituloAproximado = [bool]$regras.tituloAproximado
  $script:AceitarAacAiff = [bool]$regras.aceitarAacAiff
  $script:AceitarMp3320 = [bool]$regras.aceitarMp3320
  $script:AceitarMp3Menor = [bool]$regras.aceitarMp3Menor
  $script:VersionRank = ConvertTo-VersionRanks ([string]$regras.versoes)
  $script:DuracaoMinima = [int]$regras.duracaoMinima
  $script:BadUsers = @{}
}

function Get-PedidoDoCaso($e) {
  $req = Parse-Line ([string]$e.linha)
  $req.Duration = [int]$e.duracao
  return $req
}

function ConvertTo-Textos($lista) { return ,([object[]]@($lista | Where-Object { $null -ne $_ } | ForEach-Object { [string]$_ })) }

function ConvertTo-Avaliacao($res) {
  if ($null -eq $res) { return $null }
  if ($res.ContainsKey('Reason')) { return [ordered]@{ motivo = [string]$res.Reason; score = [int]$res.Score } }
  return [ordered]@{ nivel = [int]$res.Tier; bonus = [int]$res.Bonus; aproximado = [string]$res.Approx
                     posicaoDaVersao = [int]$res.VerRank; duracaoConferida = [bool]$res.DurChecked }
}

# O resultado da regra `$grupo` para a entrada `$e`, no formato do fixture
function Get-SaidaDaRegra([string]$grupo, $e) {
  Set-OpcoesDoCaso $null
  switch ($grupo) {
    'normalizar' { return (Normalize ([string]$e)) }
    'palavras' { return ,(ConvertTo-Textos (Tokens ([string]$e))) }
    'limparLinha' { return (Clean-Line ([string]$e)) }
    'duracaoDaLinha' { return (Get-LineDuration ([string]$e)) }
    'limparBusca' { return (Clean-Query ([string]$e)) }
    'buscaValida' { return (Test-SearchQuery ([string]$e)) }
    'interpretarLinha' {
      $r = Parse-Line ([string]$e)
      return [ordered]@{
        artista = [string]$r.Artist; artistaBusca = [string]$r.ArtistQuery; chaveArtista = [string]$r.ArtistKey
        base = [string]$r.Base; mix = [string]$r.Mix; original = [bool]$r.IsOriginal; remixer = [bool]$r.Remixer
        pedeOriginal = [bool]$r.AsksOriginal; tokensArtista = (ConvertTo-Textos $r.ArtistTokens)
        tokensBase = (ConvertTo-Textos $r.BaseTokens); tokensMix = (ConvertTo-Textos $r.MixTokens)
        todas = (ConvertTo-Textos $r.AllTokens); proibidas = (ConvertTo-Textos $r.Banned)
        buscas = (ConvertTo-Textos $r.Queries); buscasFinais = (ConvertTo-Textos $r.TailQueries)
      }
    }
    'distancia' { return (Get-EditDistance ([string]$e.a) ([string]$e.b) ([int]$e.max)) }
    'contemPalavra' {
      Set-OpcoesDoCaso $e
      return (Test-TokenIn ([string]$e.palavra) ([string[]]@($e.lista)))
    }
    'arquivo' {
      Set-OpcoesDoCaso $e.regras
      return (ConvertTo-Avaliacao (Test-File (Get-PedidoDoCaso $e) $e.arquivo))
    }
    'versoes' {
      try { $r = ConvertTo-VersionRanks ([string]$e) } catch { return [ordered]@{ erro = $_.Exception.Message } }
      if ($null -eq $r) { return $null }
      $o = [ordered]@{}; foreach ($k in @($VersoesConhecidas.Keys)) { if ($r.ContainsKey($k)) { $o[$k] = [int]$r[$k] } }
      return $o
    }
    'versaoDoArquivo' { return (Get-FileVersion ([string[]]@($e))) }
    'regraDoMotivo' { return (Get-ReasonRule ([string]$e)) }
    'recusadaPela' { $h = @{}; foreach ($m in @($e)) { $h[[string]$m] = 1 }; return (Get-RejectedBy $h) }
    'candidatos' {
      Set-OpcoesDoCaso $e.regras
      foreach ($p in @($e.ruins.PSObject.Properties)) { if ($p) { $script:BadUsers[$p.Name] = [int]$p.Value } }
      $item = [pscustomobject]@{ Req = (Get-PedidoDoCaso $e); Reasons = @{}; Diag = (New-Object System.Collections.ArrayList) }
      $c = Get-Candidates $item @($e.respostas)
      $motivos = [ordered]@{}; foreach ($m in @($item.Reasons.Keys | Sort-Object)) { $motivos[[string]$m] = [int]$item.Reasons[$m] }
      return [ordered]@{
        ordem = [object[]]@($c | ForEach-Object { "$($_.User)|$($_.File)|$($_.Tier)" })
        motivos = $motivos
        parecidos = [object[]]@($item.Diag | ForEach-Object { [string]$_.Text })
      }
    }
    'lista' {
      $dir = Join-Path ([IO.Path]::GetTempPath()) ("sc-casos-" + [guid]::NewGuid().ToString('N'))
      New-Item -ItemType Directory -Path $dir | Out-Null
      try {
        $f = Join-Path $dir ([string]$e.nome)
        [IO.File]::WriteAllText($f, [string]$e.conteudo, (New-Object Text.UTF8Encoding $false))
        try { $d = Read-ListaDetalhada $f } catch { return [ordered]@{ erro = $_.Exception.Message } }
        return ,([object[]]@($d | ForEach-Object { [ordered]@{ linha = [string]$_.Line; linhaDeOrigem = [int]$_.SourceLine; duracao = [int]$_.Duration } }))
      } finally { Remove-Item -LiteralPath $dir -Recurse -Force }
    }
    'catalogo' {
      Set-OpcoesDoCaso $e
      $faixas = @($e.titulos | ForEach-Object { [pscustomobject]@{ A = 'Vendex'; T = [string]$_ } })
      $r = Find-InCatalog (Parse-Line ([string]$e.linha)) $faixas
      return [ordered]@{ tipo = [string]$r.Kind; base = [string]$r.Base; sugestoes = (ConvertTo-Textos $r.Sugs) }
    }
    'tituloBase' { return (Get-CatBase ([string]$e)) }
    'escaparLucene' { return (Esc-Lucene ([string]$e)) }
    'gravacoes' {
      return ,([object[]]@(ConvertFrom-MbData $e | ForEach-Object { [ordered]@{ artista = [string]$_.A; titulo = [string]$_.T } }))
    }
    'biblioteca' {
      # o indice e montado como em Get-Library (baixar-lista.ps1)
      $idx = @{}
      foreach ($l in @($e.faixas)) {
        $p = ([string]$l) -split '\|\|\|', 3
        if ($p.Count -lt 3) { continue }
        $id = 0
        if (-not [int]::TryParse($p[0], [ref]$id)) { continue }
        $f = [pscustomobject]@{ Id = $id; A = (Normalize $p[1]); T = (Normalize $p[2]) }
        $f | Add-Member NoteProperty AT ("$($f.A) $($f.T)")
        foreach ($tk in @($f.A -split ' ' | Select-Object -Unique)) {
          if (-not $tk) { continue }
          if (-not $idx.ContainsKey($tk)) { $idx[$tk] = New-Object System.Collections.ArrayList }
          [void]$idx[$tk].Add($f)
        }
      }
      $achou = Find-InLibrary @{ Index = $idx } (Parse-Line ([string]$e.linha))
      if ($null -eq $achou) { return $null }
      return [int]$achou.Id
    }
    'titulosDoArtista' {
      $req = Parse-Line ([string]$e.linha)
      $titulos = @(Get-ArtistTitles $req @($e.respostas))
      return [ordered]@{
        titulos = [object[]]@($titulos | ForEach-Object { [ordered]@{ titulo = [string]$_.Title; usuarios = [int]$_.Users } })
        sugestoes = (ConvertTo-Textos (Get-TitleSuggestions $req $titulos))
      }
    }
    'etapas' {
      $req = Parse-Line ([string]$e.linha)
      $script:SemBuscaArtista = [bool]$e.semBuscaArtista
      $script:ArtistLineCount = @{}; $script:ArtistLineCount[$req.ArtistKey] = [int]$e.faixasDoArtista
      $st = New-Stages $req
      return ,([object[]]@($st | ForEach-Object { "$($_.Kind):$($_.Q)" }))
    }
    default { throw "Grupo de casos desconhecido: $grupo" }
  }
}

function ConvertTo-JsonDoCaso($valor) { return (ConvertTo-Json -InputObject $valor -Depth 12 -Compress) }
