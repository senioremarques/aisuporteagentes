# MCP Server Logs - Kiro IDE

## 📋 Visão Geral

MCP Server para análise de logs Elasticsearch integrado ao **Kiro IDE**. Permite consultas naturais em logs de produção com análise contextual automática.

## 🎯 Ambientes Configurados

### Logstash - Plataforma
- **URL**: `https://kibana.platform.senior.com.br:8443`
- **Índices**: `logstash-*`
- **Tipo**: Logs estruturados de microserviços

### Kibana - Legado  
- **URL**: `https://hcm-kibana.senior.com.br:8443`
- **Índices**: `hcm-wildfly-*`
- **Tipo**: Logs legados do HCM

### Homologação
- **URL**: `https://kibana.platform-homologx.senior.com.br:8443`
- **Índices**: `logstash-*`
- **Tipo**: Ambiente de testes

## ⚙️ Instalação no Kiro

### 1. Configurar MCP no Kiro

Crie ou edite o arquivo `.kiro/settings/mcp.json` no seu workspace:

```json
{
  "mcpServers": {
    "logs-platform": {
      "command": "python",
      "args": [
        "c:\\Users\\evan.marques\\Desktop\\Workstation\\Projetos\\mcp-logs-kiro\\mcp_server_kiro.py",
        "--env",
        "production_platform"
      ],
      "env": {
        "PYTHONIOENCODING": "utf-8"
      },
      "disabled": false
    },
    "logs-legacy": {
      "command": "python",
      "args": [
        "c:\\Users\\evan.marques\\Desktop\\Workstation\\Projetos\\mcp-logs-kiro\\mcp_server_kiro.py",
        "--env",
        "production_legacy"
      ],
      "env": {
        "PYTHONIOENCODING": "utf-8"
      },
      "disabled": false
    }
  }
}
```

### 2. Reiniciar o Kiro

Após adicionar a configuração, reinicie o Kiro IDE para carregar os servidores MCP.

### 3. Verificar Conexão

Use o painel MCP do Kiro para verificar se os servidores estão conectados corretamente.

## 🚀 Uso com Kiro

### Comandos Naturais Suportados

**Busca Universal (Logstash - Plataforma):**
> *"Busque logs de ERROR do serviço careerssearch nas últimas 2 horas"*
> *"Mostre logs do produto SAM do usuário admin@senior.com.br excluindo erros comuns"*
> *"Analise logs do tenant costaesilva no namespace HCM ontem entre 14:00 e 15:00"*

**Busca no Legado (Kibana - Legado):**
> *"Busque erros no ambiente legado do HCM"*
> *"Mostre logs wildfly das últimas 4 horas"*

**Análise de Padrões:**
> *"Analise padrões de erro por hora no produto Platform"*
> *"Mostre distribuição de logs por tenant no serviço menu-backend"*

**Health Check:**
> *"Verifique saúde do serviço menu-backend nos últimos 30 minutos"*
> *"Diagnóstico do produto Platform para o tenant costaesilva"*

## 🎛️ Filtros Disponíveis

### Logstash - Plataforma

| Filtro | Campo Elasticsearch | Exemplo |
|--------|---------------------|---------|
| Serviço | `kubernetes.labels.service` | *"serviço menu-backend"* |
| Produto | `kubernetes.labels.product` | *"produto Platform"* |
| Módulo | `kubernetes.labels.module` | *"módulo portal_talentos"* |
| Domínio | `kubernetes.labels.domain` | *"domínio HCM"* |
| Namespace | `kubernetes.namespace_name` | *"namespace platform"* |
| Usuário | `user` | *"usuário admin@senior.com.br"* |
| Tenant | `tenant` | *"tenant costaesilva"* |
| Primitiva | `primitive` | *"primitiva getUserProfile"* |

### Kibana - Legado

| Filtro | Campo Elasticsearch | Exemplo |
|--------|---------------------|---------|
| Mensagem | `message` | *"contendo 'erro'"* |
| Level | `level` | *"apenas ERROR"* |
| Timestamp | `@timestamp` | *"últimas 2 horas"* |

## 🔧 Tools Disponíveis

Todas as tools do servidor original estão disponíveis:

1. **search_logs** - Busca universal com filtros flexíveis
2. **get_full_log_details** - Logs completos sem truncamento
3. **analyze_patterns** - Análise de distribuições
4. **health_check** - Diagnóstico de saúde
5. **compare_periods** - Comparação temporal
6. **discover_services_structure** - Descoberta dinâmica de estrutura

## 🌍 Diferenças entre Ambientes

### Logstash - Plataforma
- ✅ Logs estruturados com campos Kubernetes
- ✅ Suporte completo a produtos, módulos, serviços
- ✅ Filtros avançados por usuário, tenant, primitiva
- ✅ Tools Kong disponíveis (correlação)

### Kibana - Legado
- ⚠️ Estrutura mais simples (Wildfly)
- ⚠️ Usa campo `message` em vez de `log`
- ⚠️ Menos campos estruturados
- ✅ Busca por texto e timestamp funciona normalmente

## 📊 Exemplo de Uso no Kiro

```
Você: "Busque erros do serviço careerssearch no ambiente platform das últimas 2 horas"

Kiro: [Usa MCP logs-platform]
Encontrados 15 logs de ERROR:
- 12 InfluxMeterRegistry (infraestrutura)
- 3 erros reais de aplicação
[Mostra detalhes dos 3 erros críticos]

Você: "Agora busque no ambiente legado"

Kiro: [Usa MCP logs-legacy]
Encontrados 5 logs no HCM Wildfly...
```

## 🔐 Conectividade

- **Rede**: Requer acesso à rede Senior (local ou VPN)
- **SSL**: Certificado ignorado para ambiente interno
- **Autenticação**: Via rede corporativa
- **Timeout**: Adaptativo baseado na complexidade da query

## 🚨 Solução de Problemas

### Servidor MCP não conecta no Kiro
1. Verifique se Python está instalado: `python --version`
2. Confirme o caminho no `.kiro/settings/mcp.json`
3. Verifique os logs do MCP no painel do Kiro
4. Teste standalone: `python mcp_server_kiro.py --env production_platform`

### Timeout nas queries
- As queries são automaticamente otimizadas
- Use filtros específicos para reduzir escopo
- O sistema limita automaticamente resultados

### Ambiente errado
- Verifique qual servidor MCP está sendo usado (logs-platform vs logs-legacy)
- Use `--env` apropriado ao testar standalone

---

**🎉 MCP Server pronto para uso no Kiro IDE!**
