<#
.SYNOPSIS
    Consulta e controle do Hub em comandos CURTOS e LEGIVEIS (para o Evan saber, na caixa de
    aprovacao do Kiro, exatamente o que esta sendo executado).

.DESCRIPTION
    Acoes (uma por chamada):
      status             SO LEITURA. Indice, indexacao, downloads pela conta do Evan e alertas.
      downloads          SO LEITURA. Progresso dos pedidos de clonar/atualizar (tarefa da conta do Evan).
      pedidos            SO LEITURA. Pedidos dos agentes (repos nao encontrados) e LACUNAS de codigo pendentes
                         (GET /api/indice/pedidos).
      estrutura          SO LEITURA. Arvore de pastas de Repositorios (produto > modulo) com a contagem de repos
                         (GET /api/indice/estrutura) e aviso de repos duplicados.
      pausar-indexacao   Liga a PAUSA da indexacao AUTOMATICA (arquivo de pausa no Hub). Opcional: -Motivo "...".
                         Nao para a fila em andamento; a reindexacao manual continua valendo.
      mover              ALTERA (renomeia a pasta de repos ja clonados; NAO copia, NAO apaga, NAO reindexa).
                         -Repos 'snr-a,snr-b' -Destino 'Gestao de pessoas HCM X\Folha X'
                         (POST /api/indice/mover; auditoria em app\api\data\movimentacoes.jsonl).
      nova-pasta         ALTERA (cria uma subpasta de estrutura vazia). -Destino '<pasta pai>' -Nome '<nova pasta>'.
      retomar-indexacao  Desliga a pausa (a automatica volta no proximo ciclo de 15 min).
      parar-fila         Pede a fila de INDEXACAO para parar apos o repositorio atual e espera parar
                         (max. 14 min). Nao mexe na tarefa da conta do Evan.
      restart            Reinicia o servico HubAPI SO se nao houver analise rodando; confere /api/health.
                         (Autorizado pelo Evan; sempre anunciar antes.)
      aguardar-retomada  SO LEITURA. Espera ate 3 min a fila de indexacao voltar sozinha apos o restart.
      consumo            SO LEITURA. Creditos medidos, custo de referencia, interrompidas, sem medicao e
                         consumo por usuario (mesmos numeros da aba "Uso e consumo").
      teste-fila         TESTE SEM IA e SEM credito: manda uma tarefa vazia pela fila de analises e confere
                         entrada (202), consulta /fila/:id e a resposta final (400 "Anexe o ticket").
      teste-analise      TESTE (gasta creditos, ~1 a 3). Envia 1 pergunta ao agente codigo+documentacao pela
                         API normal do Hub (login de admin) e mostra o caso, o tempo e o evento de CONSUMO.

    O ADMIN_SECRET e lido do app\api\.env POR DENTRO deste script e NUNCA e exibido.

.EXAMPLE
    .\hub-admin.ps1 -Acao status
    .\hub-admin.ps1 -Acao parar-fila
    .\hub-admin.ps1 -Acao restart
    .\hub-admin.ps1 -Acao mover -Repos 'snr-a,snr-b' -Destino 'Gestao de pessoas HCM X\Folha X'
#>
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('status', 'downloads', 'pedidos', 'estrutura', 'pausar-indexacao', 'retomar-indexacao', 'parar-fila', 'restart', 'aguardar-retomada', 'teste-analise', 'teste-fila', 'consumo', 'mover', 'nova-pasta')]
    [string]$Acao,
    # Motivo gravado ao pausar a indexacao automatica (opcional).
    [string]$Motivo = '',
    # mover: nomes dos repos separados por virgula; -Destino = pasta relativa a Repositorios (aceita \ ou /).
    [string]$Repos = '',
    [string]$Destino = '',
    # nova-pasta: -Destino = pasta pai existente; -Nome = nome da nova subpasta.
    [string]$Nome = ''
)
$ErrorActionPreference = 'Stop'
$Base = 'http://localhost:3333/api'
$EnvFile = Join-Path $PSScriptRoot '..\app\api\.env'

function Cabecalho() {
    $linha = Select-String -Path $EnvFile -Pattern '^ADMIN_SECRET=' | Select-Object -First 1
    if (-not $linha) { throw 'ADMIN_SECRET nao encontrado no .env do Hub.' }
    @{ 'x-admin-secret' = ($linha.Line -replace '^ADMIN_SECRET=', '').Trim() }
}
function Status() { Invoke-RestMethod -Uri "$Base/indice/status" -Headers (Cabecalho) -TimeoutSec 30 }

function MostrarStatus($st) {
    $d = $st.downloads; $a = $st.alertas
    Write-Output "INDICE: $($st.reposComIndice) de $($st.reposNoDisco) repositorios com indice no Hub."
    $sit = if ($st.pausada) { 'PAUSADA (analise em andamento)' } elseif ($st.rodando) { "INDEXANDO $($st.atual.repo)" } else { 'PARADA (nada na fila)' }
    Write-Output "INDEXACAO: $sit | na fila: $($st.naFila)"
    if ($d) {
        $trab = if ($d.trabalhandoAgora) { 'sim' } else { 'nao' }
        Write-Output "DOWNLOADS (sua conta): faltam $($d.pendentesAtualizar) atualizacao(oes) e $($d.pendentesClonar) clone(s) | ultimas 24h: $($d.ok24h) ok, $($d.erros24h) erro(s) | trabalhando agora: $trab"
    }
    $ia = $st.indexacaoAuto
    if ($ia) {
        if ($ia.pausada) { Write-Output "INDEXACAO AUTOMATICA: PAUSADA desde $($ia.desde) ($($ia.motivo))" }
        else { Write-Output 'INDEXACAO AUTOMATICA: ativa' }
    }
    if ($a) {
        Write-Output "ALERTAS: com atualizacao no GitHub = $($a.atualizadosNoGitHub) | indice desatualizado = $($a.desatualizados) | clonados sem indice = $($a.clonadosSemIndice)"
    }
}

switch ($Acao) {
    'status' { MostrarStatus (Status) }

    'downloads' {
        $d = (Status).downloads
        Write-Output "Pendentes: $($d.pendentes) ($($d.pendentesAtualizar) atualizar, $($d.pendentesClonar) clonar)"
        Write-Output "Ultimas 24h: $($d.ok24h) ok, $($d.erros24h) erro(s) | ultimo resultado: $($d.ultimoResultadoEm) | trabalhando agora: $($d.trabalhandoAgora)"
        foreach ($e in @($d.errosRecentes)) { if ($e) { Write-Output "  ERRO $($e.repo): $($e.detalhe)" } }
    }

    'pedidos' {
        $r = Invoke-RestMethod -Uri "$Base/indice/pedidos" -Headers (Cabecalho) -TimeoutSec 30
        $ped = @($r.pedidos); $lac = @($r.lacunas); $inf = @($r.informativos)
        Write-Output "PEDIDOS DE REPOSITORIO: $($ped.Count) | INFORMATIVOS (nao existem, sem sugestao): $($inf.Count) | LACUNAS DE CODIGO pendentes: $($lac.Count)"
        foreach ($p in $ped) {
            $sug = (@($p.sugestoes) | ForEach-Object { $_.nome }) -join ', '
            Write-Output "  PEDIDO $($p.pedido) [$($p.situacao)] sugestoes: $sug"
        }
        foreach ($p in $inf) { Write-Output "  INFORMATIVO $($p.pedido) [$($p.situacao)]" }
        foreach ($l in $lac) { Write-Output "  LACUNA caso $($l.caso) ($($l.agente)): $($l.situacaoTexto) | $($l.trecho)" }
    }

    'estrutura' {
        $e = Invoke-RestMethod -Uri "$Base/indice/estrutura" -Headers (Cabecalho) -TimeoutSec 60
        Write-Output "ESTRUTURA DE REPOSITORIOS: $($e.totalRepos) repositorios em $(@($e.pastas).Count) pasta(s) (repos diretos / total com subpastas)"
        foreach ($p in @($e.pastas)) {
            $recuo = ('  ' * ([int]$p.nivel - 1))
            Write-Output ("{0}{1}  ({2} / {3})" -f $recuo, $p.nome, $p.repos, $p.reposTotal)
        }
        foreach ($d in @($e.duplicados)) { if ($d) { Write-Output "  ATENCAO repo duplicado: $($d.repo) em $($d.caminhos -join ' | ')" } }
    }

    'mover' {
        if (-not $Repos.Trim() -or -not $Destino.Trim()) {
            Write-Output "Uso: -Acao mover -Repos 'snr-a,snr-b' -Destino 'Produto\Modulo' (informe os repos e a pasta de destino)."
            break
        }
        $lista = @($Repos -split ',' | ForEach-Object { $_.Trim() } | Where-Object { $_ })
        $corpo = @{ repos = $lista; destino = ($Destino.Trim() -replace '\\', '/') } | ConvertTo-Json -Compress
        try {
            $r = Invoke-RestMethod -Method Post -Uri "$Base/indice/mover" -Headers (Cabecalho) -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($corpo)) -TimeoutSec 120
        } catch {
            $det = $_.ErrorDetails.Message
            $msg = $null
            if ($det) { try { $msg = ($det | ConvertFrom-Json).erro } catch { $msg = $det } }
            Write-Output "ERRO ao mover: $(if ($msg) { $msg } else { $_.Exception.Message })"
            break
        }
        Write-Output "MOVER para '$($r.destino)': $($r.movidos) movido(s), $($r.erros) erro(s), $($r.ignorados) ja estava(m) la."
        foreach ($x in @($r.resultados)) {
            if ($x.status -eq 'ok') { Write-Output "  OK $($x.repo): $($x.de) -> $($x.para)" }
            elseif ($x.status -eq 'ignorado') { Write-Output "  IGNORADO $($x.repo): $($x.motivo)" }
            else { Write-Output "  ERRO $($x.repo): $($x.motivo)" }
        }
        Write-Output $r.aviso
    }

    'nova-pasta' {
        if (-not $Destino.Trim() -or -not $Nome.Trim()) {
            Write-Output "Uso: -Acao nova-pasta -Destino 'Produto\Modulo' -Nome 'Nova Pasta' (pasta pai existente e nome novo)."
            break
        }
        $corpo = @{ pai = ($Destino.Trim() -replace '\\', '/'); nome = $Nome.Trim() } | ConvertTo-Json -Compress
        try {
            $r = Invoke-RestMethod -Method Post -Uri "$Base/indice/pasta" -Headers (Cabecalho) -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($corpo)) -TimeoutSec 30
        } catch {
            $det = $_.ErrorDetails.Message
            $msg = $null
            if ($det) { try { $msg = ($det | ConvertFrom-Json).erro } catch { $msg = $det } }
            Write-Output "ERRO ao criar a pasta: $(if ($msg) { $msg } else { $_.Exception.Message })"
            break
        }
        Write-Output "Pasta criada: $($r.rel)"
    }

    'pausar-indexacao' {
        $m = if ($Motivo) { $Motivo } else { 'Pausada pelo administrador (hub-admin)' }
        $corpo = @{ pausar = $true; motivo = $m } | ConvertTo-Json -Compress
        $r = Invoke-RestMethod -Method Post -Uri "$Base/indice/auto" -Headers (Cabecalho) -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($corpo)) -TimeoutSec 30
        Write-Output "Indexacao automatica PAUSADA: $($r.motivo) (desde $($r.desde))"
    }

    'retomar-indexacao' {
        $corpo = @{ pausar = $false } | ConvertTo-Json -Compress
        $r = Invoke-RestMethod -Method Post -Uri "$Base/indice/auto" -Headers (Cabecalho) -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($corpo)) -TimeoutSec 30
        Write-Output "Indexacao automatica RETOMADA (pausada=$($r.pausada)). Volta no proximo ciclo de 15 min."
    }

    'parar-fila' {
        $h = Cabecalho
        $st = Status
        if (-not $st.rodando) { Write-Output 'Fila de indexacao ja estava parada. Nada a fazer.'; break }
        Write-Output "Pedindo para parar apos o repositorio atual ($($st.atual.repo))..."
        $null = Invoke-RestMethod -Method Post -Uri "$Base/indice/parar" -Headers $h -TimeoutSec 30
        $t0 = Get-Date
        do { Start-Sleep 15; $st = Status } while ($st.rodando -and ((Get-Date) - $t0).TotalMinutes -lt 14)
        if ($st.rodando) { Write-Output 'ATENCAO: a fila ainda nao parou apos 14 min.' }
        else { Write-Output "Fila parada em $([int]((Get-Date) - $t0).TotalSeconds) s. $($st.resumo)" }
    }

    'restart' {
        $n = @(Get-Process kiro-cli -ErrorAction SilentlyContinue).Count
        if ($n) { Write-Output "NAO reiniciei: ha $n analise(s) rodando. Tente de novo depois."; break }
        Write-Output 'Reiniciando o servico HubAPI...'
        Restart-Service HubAPI
        Start-Sleep 10
        $saude = try { (Invoke-RestMethod "$Base/health" -TimeoutSec 15).status } catch { 'sem resposta' }
        Write-Output "HubAPI: $((Get-Service HubAPI).Status) | saude: $saude"
    }

    'consumo' {
        $v = Invoke-RestMethod -Uri "$Base/admin/visao" -Headers (Cabecalho) -TimeoutSec 60
        $u = $v.uso
        Write-Output "CONSUMO DO HUB: $($u.creditosTotais) creditos medidos | US$ $($u.custoUsdRef) (ref. US$ $($u.precoCreditoUsd)/credito) | $($u.totalAnalises) analises | $($u.analisesInterrompidas) interrompidas | $($u.execucoesSemMedicao) execucoes sem medicao"
        if ($u.conta) { Write-Output "CONTA KIRO ($($u.conta.mes)): $($u.conta.consumidoConta) | Hub mediu $($u.conta.medidoHubNoMes) | fora do Hub $($u.conta.foraDoHub)" }
        else { Write-Output 'CONTA KIRO: total do mes ainda nao lancado (aba Uso e consumo).' }
        foreach ($p in $v.porUsuario) { Write-Output ("  {0}: {1} creditos, {2} analises, {3} interrompidas, {4} sem medicao" -f $p.usuarioEmail, $p.creditos, $p.analises, $p.interrompidas, $p.semMedicao) }
    }

    'teste-analise' {
        $tok = (Invoke-RestMethod -Method Post -Uri "$Base/auth/admin-login" -Headers (Cabecalho) -TimeoutSec 30).token
        if (-not $tok) { Write-Output 'Nao consegui o login de admin.'; break }
        $texto = 'texto=No HCM X, remuneracao: o que significa a regra Alertar versus Bloquear no criterio de data limite para apresentacao de propostas? Responda curto.'
        Write-Output 'Enviando 1 analise de teste ao agente codigo+documentacao (aguarda ate 6 min)...'
        $t0 = Get-Date
        $out = & curl.exe -s -m 360 -w "`nHTTP=%{http_code}" -X POST "$Base/conversa/consulta-rotina-produto/mensagem" -H "Authorization: Bearer $tok" -F $texto -F consultarCodigo=true -F consultarDocumentacao=true
        $o = [string]($out -join "`n")
        $http = ([regex]::Match($o, 'HTTP=(\d+)')).Groups[1].Value
        $caso = ([regex]::Match($o, '"caseId":"([0-9a-f]{8})"')).Groups[1].Value
        Write-Output "Resposta HTTP $http em $([int]((Get-Date) - $t0).TotalSeconds) s | caso: $caso"
        if ($caso) {
            $arq = Join-Path $PSScriptRoot "..\app\api\logs\casos\$caso.jsonl"
            Start-Sleep 3
            $c = Get-Content $arq -Encoding UTF8 | ForEach-Object { $_ | ConvertFrom-Json } | Where-Object { $_.status -eq 'consumo' }
            if ($c) { $c | ForEach-Object { Write-Output "CONSUMO: desfecho=$($_.desfecho) | medido=$($_.medido) | creditos=$($_.creditos) | fonte=$($_.fonte)" } }
            else { Write-Output 'CONSUMO: nenhum evento de consumo no log do caso.' }
        }
    }

    'teste-fila' {
        # SEM IA e SEM credito: manda uma tarefa VAZIA pela fila. Esperado: 202 (entrou), depois
        # /fila/:id devolve o resultado 400 "Anexe o ticket..." (a rota recusa antes de chamar o agente).
        $tok = (Invoke-RestMethod -Method Post -Uri "$Base/auth/admin-login" -Headers (Cabecalho) -TimeoutSec 30).token
        if (-not $tok) { Write-Output 'Nao consegui o login de admin.'; break }
        $h = @{ Authorization = "Bearer $tok" }
        $out = & curl.exe -s -m 30 -X POST "$Base/tarefa/gerar" -H "Authorization: Bearer $tok" -F tipo=incidente -F assincrono=true
        $r = $out | ConvertFrom-Json
        Write-Output "1) Entrada na fila: situacao=$($r.situacao) | posicao=$($r.posicao) | vagas=$($r.vagas) | filaId=$($r.filaId)"
        if (-not $r.filaId) { Write-Output "   Sem filaId (resposta: $out)"; break }
        $s = $null
        for ($i = 0; $i -lt 10; $i++) {
            Start-Sleep 1
            $s = Invoke-RestMethod -Uri "$Base/fila/$($r.filaId)" -Headers $h -TimeoutSec 15
            if ($s.situacao -in 'concluido', 'erro') { break }
        }
        Write-Output "2) Consulta /fila: situacao=$($s.situacao) | resultado HTTP=$($s.resultado.status) | mensagem=$($s.resultado.corpo.erro)"
        $out2 = & curl.exe -s -m 30 -X POST "$Base/tarefa/gerar" -H "Authorization: Bearer $tok" -F tipo=incidente -F assincrono=true
        Write-Output "3) Novo envio logo depois (a anterior ja terminou, deve entrar de novo): $(( $out2 | ConvertFrom-Json).situacao)"
    }

    'aguardar-retomada' {
        $t0 = Get-Date
        do { Start-Sleep 20; $st = Status } while (-not $st.rodando -and ((Get-Date) - $t0).TotalMinutes -lt 3)
        if ($st.rodando) { Write-Output "Fila retomou sozinha em $([int]((Get-Date) - $t0).TotalSeconds) s." }
        else { Write-Output 'Fila nao retomou em 3 min (normal se nao houver nada para indexar).' }
        MostrarStatus $st
    }
}
