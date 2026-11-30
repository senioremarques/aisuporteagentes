#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Busca de logs nos Kibanas da Senior.

Duas fontes independentes:

  1) OpenSearch  -> Plataforma  (https://kibana.platform.senior.com.br:8443)
                    campo de mensagem: `log`   | id principal: contextId
  2) ElasticSearch -> Legado HCM (https://hcm-kibana.senior.com.br:8443)
                    campo de mensagem: `message` | id principal: requestId

Modos de busca (escolha via variavel MODO no bloco de execucao):
  - "ids"    : busca por CONTEXT_ID (OpenSearch) e/ou REQUEST_ID (Elastic).
  - "lucene" : busca por tenant + mensagem de erro usando query_string (Lucene).

Somente leitura. Nao altera nada nos ambientes.
"""

import json
import ssl
import urllib.parse
import urllib.request

# ---------------------------------------------------------------------------
# SECAO A — OPENSEARCH (Plataforma / microservicos)
# ---------------------------------------------------------------------------
# Dono do https://kibana.platform.senior.com.br:8443 (OpenSearch Dashboards).
# Campo de mensagem: `log`. Id de correlacao principal: contextId.
OPENSEARCH = {
    "nome": "OpenSearch (Plataforma)",
    "base": "https://kibana.platform.senior.com.br:8443",
    # Index patterns disponiveis no OpenSearch da plataforma.
    # O primeiro (logstash-*) e o padrao; os demais sao recortes por produto/kong.
    "index_patterns": [
        "logstash-*",          # padrao: logs estruturados dos microservicos
        "logstash-agro-*",     # recorte Agro
        "logstash-crm-*",      # recorte CRM
        "kong-*",              # gateway Kong (requisicoes HTTP)
        "kong*",               # variacao ampla do Kong
        "kongflex*",
        "kongtemp*",
        "kongxt*",
    ],
    "index_pattern_padrao": "logstash-*",
    "campo_mensagem": "log",       # campo onde fica o texto do log
    "campo_id_padrao": "contextId",  # id de correlacao principal desta fonte
    # OpenSearch Dashboards usa o header osd-xsrf; mantemos kbn-xsrf por
    # compatibilidade (o proxy aceita ambos na maioria das versoes).
    "xsrf_headers": {"osd-xsrf": "true", "kbn-xsrf": "true"},
}

# ---------------------------------------------------------------------------
# SECAO B — ELASTICSEARCH (Legado HCM / Wildfly)
# ---------------------------------------------------------------------------
# Dono do https://hcm-kibana.senior.com.br:8443 (Kibana + Elasticsearch).
# Campo de mensagem: `message`. Id de correlacao principal: requestId.
ELASTICSEARCH = {
    "nome": "ElasticSearch (Legado HCM)",
    "base": "https://hcm-kibana.senior.com.br:8443",
    # Index patterns disponiveis no Elastic do legado HCM.
    "index_patterns": [
        "hcm-wildfly-*",                  # padrao: Wildfly HCM produção
        "hcm-wildfly-cloudsearch-*",      # cloudsearch
        "hcm-wildfly-frontend-*",         # frontend
        "hcm-wildfly-hcm-*",              # nucleo HCM
        "hcm-wildfly-homologation-*",     # homologacao
        "auto-postgres-*",                # logs de banco (postgres)
    ],
    "index_pattern_padrao": "hcm-wildfly-*",
    "campo_mensagem": "message",   # campo onde fica o texto do log
    "campo_id_padrao": "requestId",  # id de correlacao principal desta fonte
    "xsrf_headers": {"kbn-xsrf": "true"},
}

# Campos retornados no _source (uniao das duas fontes; os inexistentes vem null).
CAMPOS_SOURCE = [
    "@timestamp", "level", "log", "message",
    "kubernetes.container_name", "kubernetes.namespace_name",
    "kubernetes.labels.service", "kubernetes.labels.product",
    "kubernetes.labels.module", "kubernetes.labels.domain",
    "contextId", "requestId", "user", "tenant", "primitive",
    "api", "personId", "statusCode", "userType",
]


def executar_busca(fonte: dict, query: dict, index_pattern: str | None = None) -> dict:
    """Executa uma query no Elasticsearch/OpenSearch via proxy do Kibana.

    fonte: OPENSEARCH ou ELASTICSEARCH.
    query: corpo da query (dict) no formato Query DSL.
    index_pattern: opcional; se omitido usa o padrao da fonte.
    """
    index_pattern = index_pattern or fonte["index_pattern_padrao"]
    path = f"{index_pattern}/_search"
    params = urllib.parse.urlencode({"method": "POST", "path": path})
    url = f"{fonte['base']}/api/console/proxy?{params}"

    req = urllib.request.Request(url, method="POST")
    req.add_header("Content-Type", "application/json")
    for chave, valor in fonte["xsrf_headers"].items():
        req.add_header(chave, valor)
    req.data = json.dumps(query).encode()

    contexto = ssl.create_default_context()
    contexto.check_hostname = False
    contexto.verify_mode = ssl.CERT_NONE

    print(f"\n[BUSCANDO] {fonte['nome']} -> {index_pattern}")
    try:
        with urllib.request.urlopen(req, context=contexto, timeout=60) as resp:
            return json.loads(resp.read().decode())
    except Exception as e:  # noqa: BLE001 - script utilitario
        print(f"[ERRO] {e}")
        return {"error": str(e)}


def query_por_ids(context_id: str | None, request_id: str | None) -> dict:
    """Monta query bool/should por contextId e/ou requestId (term em .keyword)."""
    condicoes = []
    if context_id:
        condicoes.append({"term": {"contextId.keyword": context_id}})
    if request_id:
        condicoes.append({"term": {"requestId.keyword": request_id}})
    return {
        "query": {"bool": {"should": condicoes, "minimum_should_match": 1}},
        "size": 100,
        "sort": [{"@timestamp": {"order": "desc"}}],
        "_source": CAMPOS_SOURCE,
    }


def query_lucene(tenant: str, mensagem_erro: str, campo_mensagem: str,
                 periodo_gte: str = "now-24h", periodo_lte: str = "now") -> dict:
    """Monta query Lucene (query_string) por tenant + mensagem de erro.

    campo_mensagem: `log` (OpenSearch) ou `message` (Elastic).
    A expressao Lucene fica: tenant:"<tenant>" AND <campo>:*<mensagem>*
    Uso de curingas (*) para casar trecho parcial da mensagem.
    """
    # Escapa aspas na mensagem para nao quebrar a expressao Lucene.
    trecho = mensagem_erro.replace('"', '\\"')
    expressao = f'tenant:"{tenant}" AND {campo_mensagem}:*{trecho}*'
    return {
        "query": {
            "bool": {
                "must": [
                    {
                        "query_string": {
                            "query": expressao,
                            # analyze_wildcard permite curinga (*) no meio do texto.
                            "analyze_wildcard": True,
                        }
                    },
                    {"range": {"@timestamp": {"gte": periodo_gte, "lte": periodo_lte}}},
                ]
            }
        },
        "size": 100,
        "sort": [{"@timestamp": {"order": "desc"}}],
        "_source": CAMPOS_SOURCE,
    }


def imprimir_resultado(fonte: dict, resultado: dict) -> None:
    """Imprime hits de forma legivel e salva o JSON bruto por fonte."""
    print(f"\n### {fonte['nome']} ###")
    if "hits" not in resultado:
        print(f"[ERRO] {resultado.get('error', 'resposta sem hits')}")
        return

    hits = resultado["hits"]["hits"]
    total = resultado["hits"]["total"]
    total = total["value"] if isinstance(total, dict) else total
    print(f"[RESULTADO] {total} log(s) encontrado(s)")

    for idx, hit in enumerate(hits, 1):
        s = hit["_source"]
        labels = s.get("kubernetes", {}).get("labels", {})
        msg = s.get(fonte["campo_mensagem"]) or s.get("log") or s.get("message") or ""
        print(f"\nLog #{idx}")
        print(f"  Timestamp : {s.get('@timestamp')}")
        print(f"  Level     : {s.get('level')}")
        print(f"  Service   : {labels.get('service')}")
        print(f"  Tenant    : {s.get('tenant')}")
        print(f"  ContextId : {s.get('contextId')}")
        print(f"  RequestId : {s.get('requestId')}")
        print(f"  Primitive : {s.get('primitive')}")
        print(f"  Mensagem  : {msg[:500]}")
        if len(msg) > 500:
            print(f"    ... (truncada, total {len(msg)} chars)")

    arquivo = "logs_opensearch.json" if fonte is OPENSEARCH else "logs_elastic.json"
    with open(arquivo, "w", encoding="utf-8") as f:
        json.dump(resultado, f, indent=2, ensure_ascii=False)
    print(f"\n[ARQUIVO] JSON bruto salvo em: {arquivo}")


# ---------------------------------------------------------------------------
# EXECUCAO
# ---------------------------------------------------------------------------
if __name__ == "__main__":
    # ---- Parametros de busca (ajuste conforme o caso) ----
    MODO = "ids"  # "ids" ou "lucene"

    # Modo "ids":
    CONTEXT_ID = "3215e33f-11f6-4e5c-b404-dc6685984558"   # OpenSearch (contextId)
    REQUEST_ID = "6b9b0641-feb7-44f1-9327-075807840a1a"   # Elastic (requestId)

    # Modo "lucene":
    TENANT = "senior"
    MENSAGEM_ERRO = "NullPointerException"
    PERIODO_GTE = "now-24h"
    PERIODO_LTE = "now"

    # Opcional: forcar um index pattern especifico (senao usa o padrao da fonte).
    INDEX_OPENSEARCH = None   # ex.: "kong-*"
    INDEX_ELASTIC = None      # ex.: "hcm-wildfly-hcm-*"

    print("=" * 80)
    print(f"BUSCA DE LOGS — modo: {MODO}")
    print("=" * 80)

    if MODO == "ids":
        # OpenSearch por contextId; Elastic por requestId (cada fonte usa seu id).
        q_os = query_por_ids(CONTEXT_ID, REQUEST_ID)
        imprimir_resultado(OPENSEARCH, executar_busca(OPENSEARCH, q_os, INDEX_OPENSEARCH))

        q_es = query_por_ids(CONTEXT_ID, REQUEST_ID)
        imprimir_resultado(ELASTICSEARCH, executar_busca(ELASTICSEARCH, q_es, INDEX_ELASTIC))

    elif MODO == "lucene":
        # OpenSearch usa campo `log`; Elastic usa campo `message`.
        q_os = query_lucene(TENANT, MENSAGEM_ERRO, OPENSEARCH["campo_mensagem"],
                            PERIODO_GTE, PERIODO_LTE)
        imprimir_resultado(OPENSEARCH, executar_busca(OPENSEARCH, q_os, INDEX_OPENSEARCH))

        q_es = query_lucene(TENANT, MENSAGEM_ERRO, ELASTICSEARCH["campo_mensagem"],
                            PERIODO_GTE, PERIODO_LTE)
        imprimir_resultado(ELASTICSEARCH, executar_busca(ELASTICSEARCH, q_es, INDEX_ELASTIC))

    else:
        print(f"[ERRO] MODO invalido: {MODO}. Use 'ids' ou 'lucene'.")

    print("\n" + "=" * 80)
    print("BUSCA CONCLUIDA")
    print("=" * 80)
