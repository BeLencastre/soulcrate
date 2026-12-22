; Soulcrate: regras do instalador e do desinstalador. O electron-builder inclui este arquivo sozinho.
;
; Desinstalar NUNCA apaga a pasta do Soulcrate (o .env, as listas, os relatórios em lotes/, a biblioteca e os downloads).
; Ela é do usuário, pode estar em outro disco, e o desinstalador não tem como saber o que mais mora ali. O que ele
; pergunta é se também remove os dados do PRÓPRIO app (preferências e logs, em %APPDATA%\Soulcrate), com o padrão em
; "Não" (manter). Em desinstalação silenciosa (/S) nada é perguntado e nada é apagado, a menos que se passe
; --delete-app-data (um recurso do próprio electron-builder).
; Quando o instalador novo troca a versão antiga (atualização), o desinstalador roda com --updated: não pergunta nada.

; O motor do download em lote roda no próprio Soulcrate.exe (docs/adr/0009), e o electron-builder encerra todo processo
; da pasta do app ao instalar ou desinstalar. Se houver um lote rodando, avisa antes. Em modo silencioso (atualização
; automática, que já espera o lote) segue sem perguntar. Só o lote conta: o app aberto não gera aviso.
!macro soulcrateAvisarLote
  nsExec::Exec `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "if (Get-CimInstance Win32_Process | Where-Object { $$_.Name -eq 'Soulcrate.exe' -and $$_.CommandLine -like '*baixar-lista.mjs*' }) { exit 3 }"`
  Pop $0
  ${if} $0 == 3
    MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "Há um download em lote rodando.$\r$\n$\r$\nContinuar vai encerrá-lo: os relatórios desta execução se perdem, e a lista continua de onde parou na próxima vez.$\r$\n$\r$\nPara não perder nada, cancele, espere o lote terminar (ou pare-o) e tente de novo." /SD IDOK IDOK +2
    Quit
  ${endIf}
!macroend

!macro customInit
  !insertmacro soulcrateAvisarLote
!macroend

!macro customUnInit
  ${ifNot} ${isUpdated}
    !insertmacro soulcrateAvisarLote
  ${endIf}
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Remover também as preferências e os logs do app?$\r$\n$\r$\n($APPDATA\Soulcrate)$\r$\n$\r$\nA pasta do Soulcrate (o .env, as listas, os relatórios e a biblioteca) NÃO será apagada: ela continua no seu PC." /SD IDNO IDYES soulcrateApagarDadosDoApp IDNO soulcrateManterDadosDoApp
    soulcrateApagarDadosDoApp:
      RMDir /r "$APPDATA\Soulcrate"
    soulcrateManterDadosDoApp:
  ${endIf}
!macroend
