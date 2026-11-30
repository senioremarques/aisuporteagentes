#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Elasticsearch MCP Server - Model Context Protocol Implementation
===============================================================

MCP Server para analise de logs Elasticsearch via GitHub Copilot.

Funcionalidades:
- Busca inteligente em logs com otimizacoes automaticas
- Analise de padroes de erro com contexto de negocio
- Verificacao de saude de servicos
- Analise comparativa entre periodos
- Rastreamento de requisicoes
- Contexto estruturado sobre o ambiente

Autor: GitHub Copilot
Data: 21 de Agosto de 2025
"""

import asyncio
import json
import sys
import urllib.request
import urllib.error
import ssl
import os
import re
from datetime import datetime, timedelta
from typing import Any, Sequence, Dict, List, Optional

# Configurar codificacao UTF-8 para Windows
if sys.platform.startswith('win'):
    # Configurar saida para UTF-8
    if sys.stdout.encoding != 'utf-8':
        sys.stdout.reconfigure(encoding='utf-8')
    if sys.stderr.encoding != 'utf-8':
        sys.stderr.reconfigure(encoding='utf-8')
    if sys.stdin.encoding != 'utf-8':
        sys.stdin.reconfigure(encoding='utf-8')
        
    # Configurar variaveis de ambiente para UTF-8
    os.environ['PYTHONIOENCODING'] = 'utf-8'


class ElasticsearchMCPServer:
    """
    MCP Server para análise de logs Elasticsearch com recursos avançados.
    
    Características:
    - Queries otimizadas para evitar timeouts
    - Conhecimento de campos de log estruturados
    - Análises contextuais automáticas
    - Classificação de erros por severidade e impacto
    - Suporte a múltiplos ambientes (produção, produção_alt, homologação, desenvolvimento)
    """
    
    def __init__(self, environment=None):
        # Carregar configuração
        config = self._load_config()
        
        # Determinar ambiente
        default_env = config.get('default_environment', 'production_platform')
        env = environment or os.environ.get('MCP_ENVIRONMENT', default_env)
        
        # Configurar ambiente (fallback para o default configurado, e depois para o primeiro disponível)
        environments = config['environments']
        env_config = environments.get(env) or environments.get(default_env) or next(iter(environments.values()))
        
        self.environment = env
        
        # Permitir override via variáveis de ambiente
        self.kibana_base = os.environ.get('MCP_KIBANA_BASE', env_config['kibana_base'])
        self.index_pattern = os.environ.get('MCP_INDEX_PATTERN', env_config['index_pattern'])
        self.env_description = env_config['description']
        
        print(f"[AMBIENTE] {self.env_description} ({env})", file=sys.stderr)
        print(f"[KIBANA] {self.kibana_base}", file=sys.stderr)
        print(f"[INDICES] {self.index_pattern}", file=sys.stderr)
        
        # Detectar e informar o tipo de sistema
        if self._is_opensearch_environment():
            print(f"[SISTEMA] OpenSearch Dashboards detectado - usando headers 'osd-xsrf'", file=sys.stderr)
        else:
            print(f"[SISTEMA] Kibana detectado - usando headers 'kbn-xsrf'", file=sys.stderr)
        
        # Configurações de timeout flexíveis
        self.timeouts = {
            "default": 30,      # 30s para queries normais
            "complex": 60,      # 60s para agregações complexas
            "discovery": 45,    # 45s para descoberta de estruturas
            "comparison": 120   # 2 min para comparações entre períodos
        }
        
        self.server_info = {
            "name": "elasticsearch-mcp-server",
            "version": "1.1.0",
            "environment": self.environment,
            "kibana": self.kibana_base
        }
        
        # AJUSTE: Detectar campo de mensagem baseado no ambiente
        # Legado (Wildfly / hcm-kibana) usa 'message'; Plataforma (Logstash) usa 'log'
        is_legacy = env_config.get('type') == 'legacy' or env == 'production_legacy'
        message_field = "message" if is_legacy else "log"

        print(f"[SCHEMA] Usando campo de mensagem: '{message_field}' para ambiente '{env}'", file=sys.stderr)

        # Estrutura de logs conhecida - LOGSTASH
        self.log_schema = {
            "timestamp": "@timestamp",
            "level": "level.keyword",  # Sempre usar .keyword para terms
            "message": message_field,  # AJUSTADO: usa 'message' ou 'log' baseado no ambiente
            "service": "kubernetes.labels.service.keyword",
            "module": "kubernetes.labels.module.keyword",  # Novo campo para módulos
            "product": "kubernetes.labels.product.keyword",  # Novo campo para produtos
            "domain": "kubernetes.labels.domain.keyword",  # Novo campo para domínio
            "container": "kubernetes.container_name.keyword", 
            "namespace": "kubernetes.namespace_name.keyword",
            "context_id": "contextId.keyword",
            "request_id": "requestId.keyword",
            "user": "user.keyword",
            "tenant": "tenant.keyword",
            "primitive": "primitive.keyword",
            "pod": "kubernetes.pod_name.keyword"
        }
        
        # Estrutura de logs KONG - status das requisições (apenas produção)
        self.kong_schema = {
            "timestamp": "@timestamp",
            "status_code": "response.status",  # 200, 404, 500, etc (number field, não keyword)
            "method": "request.method",  # GET, POST, PUT, DELETE
            "uri": "request.uri",  # endpoint chamado
            "service": "primitive.service",  # serviço no Kong (diferente do logstash)
            "primitive_name": "primitive.name",  # primitiva no Kong (diferente do logstash)
            "user": "request.headers.x-user-id",  # usuário extraído dos headers Kong
            "tenant": "request.headers.x-tenant",  # tenant extraído dos headers Kong
            "response_time": "latencies.request",  # tempo de resposta
            "client_ip": "client_ip",  # IP do cliente
            "route_name": "route.name",  # nome da rota
            "domain": "primitive.domain",  # domínio da primitiva
            "forwarded_for": "request.headers.x-forwarded-for",  # IP real do usuário
            "request_id": "request.headers.x-request-id"  # ID da requisição nos headers
        }
        
        # Schema Kong para AGREGAÇÕES (usa .keyword onde necessário)
        self.kong_schema_agg = {
            "timestamp": "@timestamp",
            "status_code": "response.status",  # Campo numérico - sem .keyword
            "method": "request.method.keyword",  # Para agregação usar .keyword
            "uri": "request.uri.keyword",  # Para agregação usar .keyword
            "service": "primitive.service.keyword",  # Para agregação usar .keyword
            "primitive_name": "primitive.name.keyword",  # Para agregação usar .keyword
            "user": "request.headers.x-user-id.keyword",  # Para agregação usar .keyword
            "tenant": "request.headers.x-tenant.keyword",  # Para agregação usar .keyword
            "response_time": "latencies.request",  # Campo numérico - sem .keyword
            "client_ip": "client_ip.keyword",  # Para agregação usar .keyword
            "route_name": "route.name.keyword",  # Para agregação usar .keyword
            "domain": "primitive.domain.keyword"  # Para agregação usar .keyword
        }
        
        # Padrões para Kong apenas na Plataforma (produção)
        self.kong_available = (self.environment in ('production', 'production_platform'))
        self.kong_index_pattern = "kong-*" if self.kong_available else None
        
        if self.kong_available:
            print(f"[KONG] Índice Kong disponível: {self.kong_index_pattern}", file=sys.stderr)
        else:
            print(f"[KONG] Kong não disponível no ambiente: {self.environment}", file=sys.stderr)
        
        # Contexto de negócio SIMPLIFICADO - apenas padrões de erro e namespaces
        self.business_context = {
            "namespaces": {
                "platform": {
                    "description": "Serviços de plataforma core",
                    "common_issues": ["translation errors", "database connectivity", "auth failures"],
                    "high_volume": True,
                    "typical_error_rate": "9%"
                },
                "hcm": {
                    "description": "Human Capital Management", 
                    "common_issues": ["payload deserializer", "influx connectivity"],
                    "high_volume": True,
                    "typical_error_rate": "1.6%"
                },
                "aplicativos": {
                    "description": "Aplicações diversas",
                    "high_volume": False,
                    "typical_error_rate": "0.2%"
                },
                "tms": {
                    "description": "Transportation Management",
                    "typical_error_rate": "2.9%"
                }
            },
            # REMOVIDOS os mapeamentos estáticos de produtos e módulos
            # O Elasticsearch tem os campos corretos, não precisamos mapear!
            "common_error_patterns": {
                "InfluxMeterRegistry": {
                    "type": "Infrastructure",
                    "severity": "Low",
                    "description": "Conectividade com sistema de métricas", 
                    "impact": "Não afeta funcionalidade do serviço"
                },
                "payload deserializer": {
                    "type": "Application",
                    "severity": "Medium",
                    "description": "Problemas na deserialização de dados",
                    "impact": "Pode afetar processamento de requisições"
                },
                "Connection refused": {
                    "type": "Infrastructure", 
                    "severity": "High",
                    "description": "Falha de conectividade entre serviços",
                    "impact": "Pode causar falhas funcionais"
                },
                "translation errors": {
                    "type": "Application",
                    "severity": "Medium", 
                    "description": "Erros no sistema de tradução",
                    "impact": "Afeta experiência do usuário"
                }
            }
        }
        
    def _load_config(self) -> Dict[str, Any]:
        """Carrega configuração do arquivo config.json ou usa padrões."""
        config_path = os.path.join(os.path.dirname(__file__), 'config.json')
        
        try:
            if os.path.exists(config_path):
                with open(config_path, 'r', encoding='utf-8') as f:
                    config = json.load(f)
                print(f"[CONFIG] Carregado: {config_path}", file=sys.stderr)
                return config
            else:
                print(f"[CONFIG] Arquivo não encontrado: {config_path}", file=sys.stderr)
        except Exception as e:
            print(f"[CONFIG] Erro ao carregar: {e}", file=sys.stderr)
        
        # Configuração padrão se arquivo não existir
        return {
            "environments": {
                "production_platform": {
                    "kibana_base": "https://kibana.platform.senior.com.br:8443",
                    "index_pattern": "logstash-*",
                    "description": "Logstash - Plataforma (Produção)",
                    "type": "logstash"
                },
                "production_legacy": {
                    "kibana_base": "https://hcm-kibana.senior.com.br:8443",
                    "index_pattern": "hcm-wildfly-*",
                    "description": "Kibana - Legado (Produção)",
                    "type": "legacy"
                }
            },
            "default_environment": "production_platform"
        }
    
    def _is_opensearch_environment(self) -> bool:
        """
        Detecta se o ambiente está usando OpenSearch Dashboards baseado em:
        1. Ambiente configurado como 'homolog'
        2. Ambiente configurado como 'production' (migrado para OpenSearch)
        """
        if self.environment in ['homolog', 'production', 'production_platform']:
            return True
        
        return False
        
    def _process_time_range(self, time_input: str) -> Dict[str, Any]:
        """
        Processa diferentes formatos de tempo e converte para query Elasticsearch.
        
        Suporta:
        - Formatos relativos: now-1h, now-24h, now-7d
        - Datas absolutas: 2025-08-26T11:30:00Z até 2025-08-26T12:00:00Z
        - Linguagem natural: "11:30 até 12:00 do dia 26 de agosto de 2025"
        - Timestamps UNIX
        """
        try:
            # Fix: Ensure time_input is always a string
            time_input = str(time_input) if time_input is not None else "now-1h"
            
            # Debug: log the original input
            print(f"[DEBUG] _process_time_range input: '{time_input}' (type: {type(time_input)})", file=sys.stderr)
            
            # Corrigir problemas de encoding (atÃ© -> até)
            try:
                time_input = time_input.encode('latin-1').decode('utf-8')
                print(f"[DEBUG] After encoding fix: '{time_input}'", file=sys.stderr)
            except:
                pass  # Se não conseguir corrigir, usar como está
            
            # Se já está no formato relativo do Elasticsearch, retorna como está
            if time_input.startswith('now-') or time_input.startswith('now/'):
                # Handle single relative time
                if '/' not in time_input and ',' not in time_input:
                    return {
                        "success": True,
                        "query_format": {"gte": time_input},
                        "original_input": time_input,
                        "detected_format": "elasticsearch_relative"
                    }
                # Handle range format like "now-25h/now-24h" or "now-25h,now-24h"
                else:
                    # Support both / and , separators
                    if '/' in time_input:
                        parts = time_input.split('/')
                    elif ',' in time_input:
                        parts = time_input.split(',')
                    else:
                        parts = [time_input]
                    
                    if len(parts) >= 2:
                        start_part = parts[0].strip()
                        end_part = parts[1].strip()
                        
                        # Fix date math format for Elasticsearch - ensure proper 'now' prefix
                        if not start_part.startswith('now'):
                            start_part = f"now{start_part}"
                        if not end_part.startswith('now') and end_part != 'now':
                            end_part = f"now{end_part}"
                        
                        # BUGFIX: Convert relative ranges to absolute timestamps to avoid ES parse errors
                        try:
                            from datetime import datetime, timedelta, timezone

                            def convert_to_timestamp(relative_time):
                                if relative_time == 'now':
                                    return datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%S')
                                
                                # Parse now-XhX format
                                match = re.match(r'now-(\d+)([hmd])', relative_time)
                                if match:
                                    amount = int(match.group(1))
                                    unit = match.group(2)
                                    
                                    if unit == 'h':
                                        delta = timedelta(hours=amount)
                                    elif unit == 'm':
                                        delta = timedelta(minutes=amount)  
                                    elif unit == 'd':
                                        delta = timedelta(days=amount)
                                    else:
                                        return relative_time  # fallback
                                    
                                    timestamp = datetime.now(timezone.utc) - delta
                                    return timestamp.strftime('%Y-%m-%dT%H:%M:%S')
                                
                                return relative_time  # fallback
                            
                            start_timestamp = convert_to_timestamp(start_part)
                            end_timestamp = convert_to_timestamp(end_part)
                            
                            return {
                                "success": True,
                                "query_format": {"gte": start_timestamp, "lte": end_timestamp},
                                "original_input": time_input,
                                "detected_format": "elasticsearch_relative_range_converted",
                                "fixed_range": f"{start_part} to {end_part}",
                                "converted_timestamps": f"{start_timestamp} to {end_timestamp}"
                            }
                            
                        except Exception as convert_error:
                            # Fallback to original format if conversion fails
                            print(f"[DEBUG] Range conversion failed: {convert_error}, using original format", file=sys.stderr)
                            return {
                                "success": True,
                                "query_format": {"gte": start_part, "lte": end_part},
                                "original_input": time_input,
                                "detected_format": "elasticsearch_relative_range",
                                "fixed_range": f"{start_part} to {end_part}"
                            }
                    else:
                        # Fallback to single time
                        return {
                            "success": True,
                            "query_format": {"gte": time_input},
                            "original_input": time_input,
                            "detected_format": "elasticsearch_relative"
                        }
            
            # Detectar formato de range (com "até", "to", "/", ",", incluindo formato ISO/now)
            range_patterns = [
                r'(.+?)\s+até\s+(.+)',
                r'(.+?)\s+to\s+(.+)', 
                r'(.+?)/(.+)',
                r'(.+?),(.+)',  # Fix: Add comma support for date ranges
                r'(.+?)\s*-\s*(.+)'
            ]
            
            for pattern in range_patterns:
                match = re.match(pattern, time_input, re.IGNORECASE)
                if match:
                    start_time_str = match.group(1).strip()
                    end_time_str = match.group(2).strip()
                    
                    # Tratamento especial para formato ISO/now (ex: "2025-09-05T00:00:00/now")
                    if end_time_str.lower() == 'now':
                        # Usar data de início até agora
                        start_dt = self._parse_single_datetime(start_time_str)
                        if start_dt:
                            from datetime import timezone, timedelta
                            br_tz = timezone(timedelta(hours=-3))
                            start_dt_br = start_dt.replace(tzinfo=br_tz)
                            start_dt_utc = start_dt_br.astimezone(timezone.utc)
                            
                            return {
                                "success": True,
                                "query_format": {
                                    "gte": start_dt_utc.strftime('%Y-%m-%dT%H:%M:%S'),
                                    "lte": "now"
                                },
                                "original_input": time_input,
                                "detected_format": "iso_to_now",
                                "parsed_start": start_dt.isoformat(),
                                "timezone_note": "Convertido de horário brasileiro para UTC, fim = now",
                                "elasticsearch_query": f"{start_dt_utc.strftime('%Y-%m-%dT%H:%M:%S')} até now"
                            }
                    
                    # Especial tratamento para padrões em português com data compartilhada
                    # Ex: "11:30 até 12:00 do dia 26 de agosto de 2025"
                    date_suffix_pattern = r'do\s+dia\s+\d{1,2}\s+de\s+\w+\s+de\s+\d{4}'
                    if re.search(date_suffix_pattern, end_time_str, re.IGNORECASE):
                        # A data está na segunda parte, copiar para a primeira
                        date_match = re.search(date_suffix_pattern, end_time_str, re.IGNORECASE)
                        if date_match:
                            date_part = date_match.group(0)
                            start_time_str = f"{start_time_str} {date_part}"
                    
                    start_dt = self._parse_single_datetime(start_time_str)
                    end_dt = self._parse_single_datetime(end_time_str)
                    
                    if start_dt and end_dt:
                        # Converter horário brasileiro para UTC para busca no Elasticsearch
                        from datetime import timezone, timedelta
                        br_tz = timezone(timedelta(hours=-3))  # Brasileiro UTC-3
                        
                        # Assumir que as datas parseadas são horário brasileiro
                        start_dt_br = start_dt.replace(tzinfo=br_tz)
                        end_dt_br = end_dt.replace(tzinfo=br_tz)
                        
                        # Converter para UTC para busca no Elasticsearch
                        start_dt_utc = start_dt_br.astimezone(timezone.utc)
                        end_dt_utc = end_dt_br.astimezone(timezone.utc)
                        
                        return {
                            "success": True,
                            "query_format": {
                                "gte": start_dt_utc.strftime('%Y-%m-%dT%H:%M:%S'),
                                "lte": end_dt_utc.strftime('%Y-%m-%dT%H:%M:%S')
                            },
                            "original_input": time_input,
                            "detected_format": "datetime_range",
                            "parsed_start": start_dt.isoformat(),
                            "parsed_end": end_dt.isoformat(),
                            "timezone_note": "Convertido de horário brasileiro (UTC-3) para UTC para busca",
                            "brazilian_time": f"{start_dt.isoformat()} até {end_dt.isoformat()}",
                            "utc_time": f"{start_dt_utc.isoformat()} até {end_dt_utc.isoformat()}"
                        }
            
            # Tentar parsear como data/hora única
            single_dt = self._parse_single_datetime(time_input)
            if single_dt:
                # Para data única, assumir últimas 24h antes dessa data
                end_dt = single_dt
                start_dt = single_dt - timedelta(hours=24)
                
                # Converter horário brasileiro para UTC
                from datetime import timezone, timedelta as td
                br_tz = timezone(td(hours=-3))
                
                start_dt_br = start_dt.replace(tzinfo=br_tz)
                end_dt_br = end_dt.replace(tzinfo=br_tz)
                
                start_dt_utc = start_dt_br.astimezone(timezone.utc)
                end_dt_utc = end_dt_br.astimezone(timezone.utc)
                
                return {
                    "success": True,
                    "query_format": {
                        "gte": start_dt_utc.strftime('%Y-%m-%dT%H:%M:%S'),
                        "lte": end_dt_utc.strftime('%Y-%m-%dT%H:%M:%S')
                    },
                    "original_input": time_input,
                    "detected_format": "single_datetime",
                    "note": "Interpretado como 24h antes da data especificada",
                    "timezone_note": "Convertido de horário brasileiro para UTC",
                    "brazilian_time": f"{start_dt.isoformat()} até {end_dt.isoformat()}"
                }
            
            # Se nada funcionou, tentar como relativo com fallback
            return {
                "success": False,
                "error": f"Formato de tempo não reconhecido: {time_input}",
                "supported_formats": [
                    "now-1h, now-24h, now-7d (relativos)",
                    "2025-09-05T00:00:00/now (ISO com /now)",
                    "2025-08-26T11:30:00 até 2025-08-26T12:00:00",
                    "11:30 até 12:00 do dia 26 de agosto de 2025",
                    "26/08/2025 11:30 até 26/08/2025 12:00"
                ],
                "fallback": "now-1h"
            }
            
        except Exception as e:
            return {
                "success": False,
                "error": f"Erro ao processar tempo: {str(e)}",
                "fallback": "now-1h"
            }
    
    def _parse_single_datetime(self, time_str: str) -> Optional[datetime]:
        """
        Tenta parsear uma string de data/hora em vários formatos.
        """
        time_str = time_str.strip()
        
        # Padrões de formato suportados
        formats_to_try = [
            # ISO formats
            "%Y-%m-%dT%H:%M:%S",
            "%Y-%m-%dT%H:%M",
            "%Y-%m-%d %H:%M:%S",
            "%Y-%m-%d %H:%M",
            "%Y-%m-%d",
            
            # Brazilian formats
            "%d/%m/%Y %H:%M:%S",
            "%d/%m/%Y %H:%M",
            "%d/%m/%Y",
            "%d-%m-%Y %H:%M:%S", 
            "%d-%m-%Y %H:%M",
            "%d-%m-%Y",
            
            # Time only (assume today)
            "%H:%M:%S",
            "%H:%M",
        ]
        
        # Preprocessar texto em português
        time_str = self._preprocess_portuguese_datetime(time_str)
        
        for fmt in formats_to_try:
            try:
                parsed = datetime.strptime(time_str, fmt)
                
                # Se só tem hora, assumir hoje
                if fmt in ["%H:%M:%S", "%H:%M"]:
                    today = datetime.now().date()
                    parsed = datetime.combine(today, parsed.time())
                
                return parsed
            except ValueError:
                continue
        
        # Tentar timestamp UNIX
        try:
            timestamp = float(time_str)
            return datetime.fromtimestamp(timestamp)
        except:
            pass
        
        return None
    
    def _preprocess_portuguese_datetime(self, text: str) -> str:
        """
        Converte texto em português para formato parseável.
        Ex: "11:30 do dia 26 de agosto de 2025" -> "26/08/2025 11:30"
        """
        # Mapeamento de meses em português
        months_pt = {
            'janeiro': '01', 'jan': '01',
            'fevereiro': '02', 'fev': '02',
            'março': '03', 'mar': '03',
            'abril': '04', 'abr': '04',
            'maio': '05', 'mai': '05',
            'junho': '06', 'jun': '06',
            'julho': '07', 'jul': '07',
            'agosto': '08', 'ago': '08',
            'setembro': '09', 'set': '09',
            'outubro': '10', 'out': '10',
            'novembro': '11', 'nov': '11',
            'dezembro': '12', 'dez': '12'
        }
        
        # Padrão: "11:30 do dia 26 de agosto de 2025"
        pattern = r'(\d{1,2}:\d{2})\s+do\s+dia\s+(\d{1,2})\s+de\s+(\w+)\s+de\s+(\d{4})'
        match = re.search(pattern, text.lower())
        
        if match:
            time_part = match.group(1)
            day = match.group(2).zfill(2)
            month_name = match.group(3)
            year = match.group(4)
            
            month_num = months_pt.get(month_name)
            if month_num:
                return f"{day}/{month_num}/{year} {time_part}"
        
        # Padrão: "26 de agosto de 2025 às 11:30"
        pattern2 = r'(\d{1,2})\s+de\s+(\w+)\s+de\s+(\d{4})\s+às\s+(\d{1,2}:\d{2})'
        match2 = re.search(pattern2, text.lower())
        
        if match2:
            day = match2.group(1).zfill(2)
            month_name = match2.group(2)
            year = match2.group(3)
            time_part = match2.group(4)
            
            month_num = months_pt.get(month_name)
            if month_num:
                return f"{day}/{month_num}/{year} {time_part}"
        
        return text
        
    async def handle_initialize(self, params: Dict[str, Any]) -> Dict[str, Any]:
        """Initialize the MCP server."""
        client_version = params.get("protocolVersion", "2024-11-05")
        print(f"[CLIENTE] Solicitou protocolo: {client_version}", file=sys.stderr)
        
        supported_versions = ["2024-11-05", "2025-06-18"]
        protocol_version = client_version if client_version in supported_versions else "2024-11-05"
        
        return {
            "protocolVersion": protocol_version,
            "capabilities": {
                "tools": {}
            },
            "serverInfo": self.server_info
        }
    
    async def handle_tools_list(self, params: Dict[str, Any]) -> Dict[str, Any]:
        """List available tools with enhanced flexibility for all Kibana-like searches."""
        return {
            "tools": [
                {
                    "name": "search_logs",
                    "description": "Busca universal de logs com filtros flexíveis - como no Kibana",
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "time_range": {
                                "type": "string",
                                "description": "Período - Suporta: relativos (now-1h, now-24h), absolutos (2025-08-26T11:30:00 até 2025-08-26T12:00:00), linguagem natural (11:30 até 12:00 do dia 26 de agosto de 2025)",
                                "default": "now-1h"
                            },
                            "log_level": {
                                "type": "string",
                                "description": "Nível do log (ERROR, WARN, INFO, DEBUG) - opcional"
                            },
                            # Filtros Kubernetes
                            "service": {
                                "type": "string",
                                "description": "Serviço: kubernetes.labels.service"
                            },
                            "module": {
                                "type": "string", 
                                "description": "Módulo: kubernetes.labels.module"
                            },
                            "product": {
                                "type": "string",
                                "description": "Produto: kubernetes.labels.product"
                            },
                            "domain": {
                                "type": "string",
                                "description": "Domínio: kubernetes.labels.domain"
                            },
                            "namespace": {
                                "type": "string",
                                "description": "Namespace: kubernetes.namespace_name"
                            },
                            # Filtros de Negócio
                            "user": {
                                "type": "string",
                                "description": "Usuário: user (ex: fulano@email.com.br)"
                            },
                            "tenant": {
                                "type": "string", 
                                "description": "Tenant: tenant (ex: costaesilva)"
                            },
                            "primitive": {
                                "type": "string",
                                "description": "Primitiva: primitive (ex: verifyUser)"
                            },
                            "context_id": {
                                "type": "string",
                                "description": "ID de contexto: contextId"
                            },
                            "request_id": {
                                "type": "string",
                                "description": "ID da requisição: requestId"
                            },
                            # Configurações
                            "size": {
                                "type": "integer",
                                "description": "Número de logs para retornar (default: 20, max: 100)",
                                "default": 20
                            },
                            "exclude_common_errors": {
                                "type": "boolean",
                                "description": "Excluir erros comuns (InfluxMeterRegistry, payload deserializer)",
                                "default": False
                            },
                            "message_contains": {
                                "type": "string",
                                "description": "Filtrar por texto na mensagem do log"
                            },
                            "full_message": {
                                "type": "boolean",
                                "description": "Retornar mensagem completa sem truncar (padrão: false)",
                                "default": False
                            }
                        }
                    }
                },
                {
                    "name": "compare_periods", 
                    "description": "Comparar métricas entre dois períodos - ideal para 'compare com o dia anterior'",
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "base_period": {
                                "type": "string",
                                "description": "Período atual (ex: now-1h, now-24h)",
                                "default": "now-1h"
                            },
                            "compare_period": {
                                "type": "string", 
                                "description": "Período de comparação (ex: now-25h/now-24h para dia anterior)",
                                "default": "now-25h/now-24h"
                            },
                            "metric": {
                                "type": "string",
                                "enum": ["error_count", "log_volume", "error_rate"],
                                "description": "Métrica para comparar",
                                "default": "error_count"
                            },
                            # Todos os filtros disponíveis
                            "service": {"type": "string", "description": "kubernetes.labels.service"},
                            "module": {"type": "string", "description": "kubernetes.labels.module"},
                            "product": {"type": "string", "description": "kubernetes.labels.product"},
                            "domain": {"type": "string", "description": "kubernetes.labels.domain"},
                            "namespace": {"type": "string", "description": "kubernetes.namespace_name"},
                            "user": {"type": "string", "description": "user"},
                            "tenant": {"type": "string", "description": "tenant"},
                            "primitive": {"type": "string", "description": "primitive"},
                            "log_level": {"type": "string", "description": "level"}
                        }
                    }
                },
                {
                    "name": "analyze_patterns",
                    "description": "Análise de padrões e distribuições por horário, usuário, tenant, etc",
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "time_range": {
                                "type": "string",
                                "description": "Período para análise",
                                "default": "now-24h"
                            },
                            "group_by": {
                                "type": "string", 
                                "enum": ["hour", "user", "tenant", "service", "primitive", "product", "module"],
                                "description": "Agrupar resultados por campo",
                                "default": "hour"
                            },
                            # Filtros opcionais
                            "service": {"type": "string"},
                            "module": {"type": "string"},
                            "product": {"type": "string"},
                            "namespace": {"type": "string"},
                            "user": {"type": "string"},
                            "tenant": {"type": "string"},
                            "primitive": {"type": "string"},
                            "log_level": {"type": "string"}
                        }
                    }
                },
                {
                    "name": "health_check",
                    "description": "Verificação de saúde com filtros flexíveis",
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "time_window": {
                                "type": "string",
                                "description": "Janela de tempo",
                                "default": "now-30m"
                            },
                            # Qualquer combinação de filtros
                            "service": {"type": "string"},
                            "module": {"type": "string"},
                            "product": {"type": "string"},
                            "namespace": {"type": "string"},
                            "user": {"type": "string"},
                            "tenant": {"type": "string"},
                            "primitive": {"type": "string"}
                        }
                    }
                },
                {
                    "name": "discover_services_structure",
                    "description": "Descobre dinamicamente produtos, módulos e serviços disponíveis",
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "entity_type": {
                                "type": "string",
                                "enum": ["products", "modules", "services", "users", "tenants", "primitives", "all"],
                                "description": "Tipo de entidade para descobrir",
                                "default": "all"
                            },
                            "time_range": {
                                "type": "string",
                                "description": "Período para descoberta",
                                "default": "now-24h"
                            }
                        }
                    }
                },
                {
                    "name": "get_full_log_details",
                    "description": "Busca logs com mensagem completa (sem truncamento) - ideal para análise detalhada",
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "time_range": {
                                "type": "string",
                                "description": "Período - Suporta: relativos (now-1h, now-24h), absolutos (2025-08-26T11:30:00 até 2025-08-26T12:00:00), linguagem natural (11:30 até 12:00 do dia 26 de agosto de 2025)",
                                "default": "now-1h"
                            },
                            "log_level": {
                                "type": "string",
                                "description": "Nível do log (ERROR, WARN, INFO, DEBUG) - opcional"
                            },
                            # Filtros principais
                            "service": {
                                "type": "string",
                                "description": "Serviço: kubernetes.labels.service"
                            },
                            "module": {
                                "type": "string", 
                                "description": "Módulo: kubernetes.labels.module"
                            },
                            "product": {
                                "type": "string",
                                "description": "Produto: kubernetes.labels.product"
                            },
                            "domain": {
                                "type": "string",
                                "description": "Domínio: kubernetes.labels.domain"
                            },
                            "namespace": {
                                "type": "string",
                                "description": "Namespace: kubernetes.namespace_name"
                            },
                            "user": {
                                "type": "string",
                                "description": "Usuário: user"
                            },
                            "tenant": {
                                "type": "string", 
                                "description": "Tenant: tenant"
                            },
                            "primitive": {
                                "type": "string",
                                "description": "Primitiva: primitive"
                            },
                            "context_id": {
                                "type": "string",
                                "description": "ID de contexto: contextId"
                            },
                            "request_id": {
                                "type": "string",
                                "description": "ID da requisição: requestId"
                            },
                            "message_contains": {
                                "type": "string",
                                "description": "Filtrar por texto na mensagem do log"
                            },
                            "size": {
                                "type": "integer",
                                "description": "Número máximo de logs (padrão: 10, máx: 50 para logs completos)",
                                "default": 10
                            },
                            "exclude_common_errors": {
                                "type": "boolean",
                                "description": "Excluir erros comuns (InfluxMeterRegistry, payload deserializer)",
                                "default": False
                            }
                        }
                    }
                },
                {
                    "name": "search_kong_requests",
                    "description": "Busca requisições no Kong por status code, primitiva, usuário, etc - apenas produção",
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "time_range": {
                                "type": "string",
                                "description": "Período para busca",
                                "default": "now-1h"
                            },
                            "status_code": {
                                "type": "string",
                                "description": "HTTP status code (200, 404, 500, etc)"
                            },
                            "status_range": {
                                "type": "string",
                                "enum": ["2xx", "3xx", "4xx", "5xx"],
                                "description": "Faixa de status codes"
                            },
                            "method": {
                                "type": "string",
                                "description": "Método HTTP (GET, POST, PUT, DELETE)"
                            },
                            "service": {
                                "type": "string",
                                "description": "Serviço no Kong: primitive.service"
                            },
                            "primitive_name": {
                                "type": "string",
                                "description": "Nome da primitiva: primitive.name"
                            },
                            "user": {
                                "type": "string",
                                "description": "Usuário"
                            },
                            "tenant": {
                                "type": "string",
                                "description": "Tenant"
                            },

                            "forwarded_for": {
                                "type": "string",
                                "description": "IP real do usuário (x-forwarded-for) - útil para usuários anônimos"
                            },
                            "uri_contains": {
                                "type": "string",
                                "description": "Filtrar por URI que contenha o texto"
                            },
                            "size": {
                                "type": "integer",
                                "description": "Número de requisições para retornar (default: 20, max: 100)",
                                "default": 20
                            }
                        }
                    }
                },
                {
                    "name": "correlate_kong_logstash",
                    "description": "Correlaciona erros do Kong com logs detalhados do Logstash - análise completa",
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "time_range": {
                                "type": "string",
                                "description": "Período para análise",
                                "default": "now-1h"
                            },
                            "status_code": {
                                "type": "string",
                                "description": "Status code para buscar no Kong (ex: 500, 404)",
                                "default": "500"
                            },
                            "primitive_name": {
                                "type": "string",
                                "description": "Nome da primitiva para correlação"
                            },
                            "user": {
                                "type": "string",
                                "description": "Usuario específico"
                            },
                            "tenant": {
                                "type": "string",
                                "description": "Tenant específico"
                            },
                            "max_kong_requests": {
                                "type": "integer",
                                "description": "Máximo de requisições Kong para analisar (default: 10)",
                                "default": 10
                            },
                            "include_logstash_details": {
                                "type": "boolean",
                                "description": "Incluir logs detalhados do Logstash para cada erro",
                                "default": True
                            }
                        }
                    }
                },
                {
                    "name": "kong_status_analysis",
                    "description": "Análise de padrões de status HTTP no Kong - identificar problemas de requisições",
                    "inputSchema": {
                        "type": "object",
                        "properties": {
                            "time_range": {
                                "type": "string",
                                "description": "Período para análise",
                                "default": "now-24h"
                            },
                            "group_by": {
                                "type": "string",
                                "enum": ["status_code", "primitive_name", "service", "user", "hour"],
                                "description": "Agrupar análise por campo",
                                "default": "status_code"
                            },
                            "focus_errors": {
                                "type": "boolean",
                                "description": "Focar apenas em status de erro (4xx, 5xx)",
                                "default": True
                            },
                            "service": {
                                "type": "string",
                                "description": "Filtrar por serviço específico"
                            },
                            "primitive_name": {
                                "type": "string",
                                "description": "Filtrar por primitiva específica"
                            }
                        }
                    }
                },
                {
                    "name": "diagnose_kong_fields",
                    "description": "🔍 Diagnóstica campos disponíveis no Kong para debug - mostra estrutura real dos dados",
                    "inputSchema": {
                        "type": "object",
                        "properties": {}
                    }
                }
            ]
        }
    
    async def handle_tools_call(self, params: Dict[str, Any]) -> Dict[str, Any]:
        """Execute tool calls with new flexible functions."""
        name = params.get("name")
        arguments = params.get("arguments", {})
        
        try:
            if name == "search_logs":
                result = await self.search_logs(arguments)
            elif name == "get_full_log_details":
                result = await self.get_full_log_details(arguments)
            elif name == "compare_periods":
                result = await self.compare_periods(arguments)
            elif name == "analyze_patterns":
                result = await self.analyze_patterns(arguments)
            elif name == "health_check":
                result = await self.health_check(arguments)
            elif name == "discover_services_structure":
                result = await self.discover_services_structure(arguments)
            # Ferramentas Kong (apenas produção)
            elif name == "search_kong_requests":
                result = await self.search_kong_requests(arguments)
            elif name == "correlate_kong_logstash":
                result = await self.correlate_kong_logstash(arguments)
            elif name == "kong_status_analysis":
                result = await self.kong_status_analysis(arguments)
            elif name == "diagnose_kong_fields":
                result = await self.diagnose_kong_fields()
            # Manter compatibilidade com funções antigas
            elif name == "smart_log_search":
                # Converter para nova função
                converted_args = self._convert_old_search_args(arguments)
                result = await self.search_logs(converted_args)
            elif name == "error_analysis":
                converted_args = self._convert_old_error_args(arguments)
                result = await self.search_logs(converted_args)
            elif name == "service_health_check":
                converted_args = self._convert_old_health_args(arguments)
                result = await self.health_check(converted_args)
            elif name == "comparative_analysis":
                result = await self.compare_periods(arguments)
            elif name == "trace_request":
                result = await self.trace_request(arguments)
            elif name == "get_business_context":
                result = await self.get_business_context(arguments)
            else:
                return {
                    "content": [
                        {
                            "type": "text",
                            "text": f"[ERROR] Tool '{name}' nao encontrada."
                        }
                    ],
                    "isError": True
                }
            
            return {
                "content": [
                    {
                        "type": "text", 
                        "text": json.dumps(result, indent=2, ensure_ascii=False)
                    }
                ]
            }
            
        except Exception as e:
            return {
                "content": [
                    {
                        "type": "text",
                        "text": f"[ERROR] Erro ao executar '{name}': {str(e)}"
                    }
                ],
                "isError": True
            }
    
    async def search_logs(self, args: Dict[str, Any]) -> Dict[str, Any]:
        """
        Busca UNIVERSAL de logs - como no Kibana!
        Aceita qualquer combinação de filtros.
        """
        try:
            # Parâmetros básicos
            time_range = args.get('time_range', 'now-1h')
            log_level = args.get('log_level')
            size = min(args.get('size', 20), 100)  # Max 100
            exclude_common_errors = args.get('exclude_common_errors', False)
            message_contains = args.get('message_contains')
            full_message = args.get('full_message', False)
            
            # Processar time_range para suportar múltiplos formatos
            time_result = self._process_time_range(time_range)
            if not time_result["success"]:
                print(f"[ERROR] Time range processing failed: {time_result}", file=sys.stderr)
                return {
                    "success": False,
                    "error": time_result,
                    "time_range_original": time_range
                }
            
            print(f"[DEBUG] Time range processed successfully: {time_result}", file=sys.stderr)
            
            # Construir query base com time range processado
            query = {
                "bool": {
                    "must": [
                        {"range": {self.log_schema["timestamp"]: time_result["query_format"]}}
                    ]
                }
            }
            
            # Adicionar filtros dinamicamente
            filters_applied = {}
            
            if log_level:
                query["bool"]["must"].append({
                    "term": {self.log_schema["level"]: log_level}
                })
                filters_applied["log_level"] = log_level
            
            # Filtros Kubernetes
            if args.get('service'):
                query["bool"]["must"].append({
                    "term": {self.log_schema["service"]: args['service']}
                })
                filters_applied["service"] = args['service']
                
            if args.get('module'):
                query["bool"]["must"].append({
                    "term": {self.log_schema["module"]: args['module']}
                })
                filters_applied["module"] = args['module']
                
            if args.get('product'):
                query["bool"]["must"].append({
                    "term": {self.log_schema["product"]: args['product']}
                })
                filters_applied["product"] = args['product']
                
            if args.get('domain'):
                query["bool"]["must"].append({
                    "term": {self.log_schema["domain"]: args['domain']}
                })
                filters_applied["domain"] = args['domain']
            if args.get('namespace'):
                query["bool"]["must"].append({
                    "term": {self.log_schema["namespace"]: args['namespace']}
                })
                filters_applied["namespace"] = args['namespace']
            
            # Filtros de Negócio
            if args.get('user'):
                query["bool"]["must"].append({
                    "term": {self.log_schema["user"]: args['user']}
                })
                filters_applied["user"] = args['user']
                
            if args.get('tenant'):
                query["bool"]["must"].append({
                    "term": {self.log_schema["tenant"]: args['tenant']}
                })
                filters_applied["tenant"] = args['tenant']
                
            if args.get('primitive'):
                query["bool"]["must"].append({
                    "term": {self.log_schema["primitive"]: args['primitive']}
                })
                filters_applied["primitive"] = args['primitive']
                
            if args.get('context_id'):
                query["bool"]["must"].append({
                    "term": {self.log_schema["context_id"]: args['context_id']}
                })
                filters_applied["context_id"] = args['context_id']
                
            if args.get('request_id'):
                query["bool"]["must"].append({
                    "term": {self.log_schema["request_id"]: args['request_id']}
                })
                filters_applied["request_id"] = args['request_id']
            
            # Filtro por conteúdo da mensagem - AJUSTADO: usa campo dinâmico
            if message_contains:
                query["bool"]["must"].append({
                    "match_phrase": {self.log_schema["message"]: message_contains}
                })
                filters_applied["message_contains"] = message_contains
            
            # Excluir erros comuns - AJUSTADO: usa campo dinâmico
            if exclude_common_errors:
                if "must_not" not in query["bool"]:
                    query["bool"]["must_not"] = []
                for pattern in ["InfluxMeterRegistry", "payload deserializer"]:
                    query["bool"]["must_not"].append({
                        "match_phrase": {self.log_schema["message"]: pattern}
                    })
                filters_applied["exclude_common_errors"] = True
            
            # Query Elasticsearch - AJUSTADO: inclui campo dinâmico no _source
            es_query = {
                "query": query,
                "size": size,
                "sort": [{self.log_schema["timestamp"]: {"order": "desc"}}],
                "_source": [
                    "@timestamp", "level", self.log_schema["message"],  # AJUSTADO: campo dinâmico
                    "kubernetes.container_name", "kubernetes.namespace_name",
                    "kubernetes.labels.service", "kubernetes.labels.product", "kubernetes.labels.domain", "kubernetes.labels.module",
                    "contextId", "requestId", "user", "tenant", "primitive", "kubernetes.pod_name"
                ]
            }
            
            # Executar busca com timeout apropriado
            timeout_type = 'complex' if len(filters_applied) > 3 else 'default'
            result = await self.elasticsearch_request(f"{self.index_pattern}/_search", 'POST', es_query, timeout_type)
            
            if "error" in result:
                return {
                    "success": False,
                    "error": result["error"],
                    "query_used": es_query,
                    "filters_applied": filters_applied
                }
            
            # Processar resultados
            hits = result.get('hits', {}).get('hits', [])
            total_count = result.get('hits', {}).get('total', {}).get('value', 0)
            
            return {
                "success": True,
                "total_logs": total_count,
                "returned_logs": len(hits),
                "time_range": time_result.get("original_input", time_range),  # Use processed time
                "time_processing": {
                    "original_input": time_result["original_input"],
                    "detected_format": time_result["detected_format"],
                    "elasticsearch_query": time_result["query_format"]
                },
                "filters_applied": filters_applied,
                "logs": self._format_log_results(hits, full_message),
                "query_used": es_query,
                "summary": {
                    "message": f"Encontrados {total_count} logs com os filtros aplicados",
                    "period": time_result.get("original_input", time_range),  # Use processed time
                    "filter_count": len(filters_applied),
                    "time_format_used": time_result["detected_format"]
                }
            }
            
        except Exception as e:
            print(f"[ERROR] search_logs failed: {str(e)}", file=sys.stderr)
            return {
                "success": False,
                "error": {
                    "type": "function_error",
                    "message": str(e)
                },
                "filters_attempted": args
            }
    
    async def get_full_log_details(self, args: Dict[str, Any]) -> Dict[str, Any]:
        """
        Busca logs com mensagem completa (sem truncamento) - ideal para análise detalhada.
        Limite menor de logs para evitar sobrecarga com mensagens grandes.
        """
        try:
            # Forçar full_message=True e ajustar size
            args['full_message'] = True
            args['size'] = min(args.get('size', 10), 50)  # Máximo 50 logs completos
            
            # Usar o método search_logs existente com full_message
            result = await self.search_logs(args)
            
            # Adicionar informações específicas sobre logs completos
            if result.get("success"):
                result["note"] = "Logs retornados com mensagem completa (sem truncamento)"
                result["warning"] = "Mensagens muito grandes podem afetar a performance - use filtros específicos"
                
                # Estatísticas sobre o tamanho das mensagens
                logs = result.get("logs", [])
                if logs:
                    message_lengths = [log.get("full_message_length", 0) for log in logs]
                    result["message_stats"] = {
                        "min_length": min(message_lengths) if message_lengths else 0,
                        "max_length": max(message_lengths) if message_lengths else 0,
                        "avg_length": sum(message_lengths) // len(message_lengths) if message_lengths else 0,
                        "total_logs_analyzed": len(logs),
                        "truncated_logs_count": sum(1 for log in logs if log.get("is_truncated", False))
                    }
            
            return result
            
        except Exception as e:
            print(f"[ERROR] get_full_log_details failed: {str(e)}", file=sys.stderr)
            return {
                "success": False,
                "error": {
                    "type": "function_error",
                    "message": str(e)
                },
                "filters_attempted": args
            }
    
    def _format_log_results(self, hits: List, full_message: bool = False) -> List[Dict]:
        """Formatar resultados de logs de forma clara e útil."""
        formatted = []
        
        for hit in hits:
            source = hit['_source']
            
            # AJUSTADO: Buscar mensagem usando campo dinâmico do schema
            log_message = source.get(self.log_schema["message"], '')
            if full_message:
                message = log_message
            else:
                message = log_message[:300] + ('...' if len(log_message) > 300 else '')
            
            # Extrair informações principais
            formatted_log = {
                "timestamp": source.get('@timestamp'),
                "level": source.get('level'),
                "message": message,
                "full_message_length": len(log_message),
                "is_truncated": len(log_message) > 300 and not full_message,
                "kubernetes": {
                    "service": source.get('kubernetes', {}).get('labels', {}).get('service'),
                    "product": source.get('kubernetes', {}).get('labels', {}).get('product'),
                    "domain": source.get('kubernetes', {}).get('labels', {}).get('domain'),
                    "module": source.get('kubernetes', {}).get('labels', {}).get('module'),
                    "namespace": source.get('kubernetes', {}).get('namespace_name'),
                    "container": source.get('kubernetes', {}).get('container_name'),
                    "pod": source.get('kubernetes', {}).get('pod_name')
                },
                "business": {
                    "user": source.get('user'),
                    "tenant": source.get('tenant'),
                    "primitive": source.get('primitive'),
                    "context_id": source.get('contextId'),
                    "request_id": source.get('requestId')
                }
            }
            
            # Remover campos vazios para limpar o resultado
            formatted_log["kubernetes"] = {k: v for k, v in formatted_log["kubernetes"].items() if v}
            formatted_log["business"] = {k: v for k, v in formatted_log["business"].items() if v}
            
            formatted.append(formatted_log)
        
        return formatted

    async def compare_periods(self, args: Dict[str, Any]) -> Dict[str, Any]:
        """
        Comparar métricas entre dois períodos - perfeito para 'compare com dia anterior'.
        """
        try:
            base_period = args.get('base_period', 'now-1h')
            compare_period = args.get('compare_period', 'now-25h/now-24h')
            metric = args.get('metric', 'error_count')
            
            # Processar períodos para suportar múltiplos formatos
            base_time_result = self._process_time_range(base_period)
            compare_time_result = self._process_time_range(compare_period)
            
            if not base_time_result["success"]:
                return {
                    "success": False,
                    "error": f"Erro no base_period: {base_time_result['error']}",
                    "base_period": base_period
                }
            
            if not compare_time_result["success"]:
                return {
                    "success": False,
                    "error": f"Erro no compare_period: {compare_time_result['error']}",
                    "compare_period": compare_period
                }
            
            # Construir filtros comuns para ambos os períodos
            common_filters = []
            filters_applied = {}
            
            # Adicionar todos os filtros disponíveis
            for field, es_field in [
                ('service', self.log_schema["service"]),
                ('module', self.log_schema["module"]),
                ('product', self.log_schema["product"]),
                ('domain', self.log_schema["domain"]),
                ('namespace', self.log_schema["namespace"]),
                ('user', self.log_schema["user"]),
                ('tenant', self.log_schema["tenant"]),
                ('primitive', self.log_schema["primitive"]),
                ('log_level', self.log_schema["level"])
            ]:
                if args.get(field):
                    common_filters.append({
                        "term": {es_field: args[field]}
                    })
                    filters_applied[field] = args[field]
            
            # Query para período base
            base_query = {
                "query": {
                    "bool": {
                        "must": [
                            {"range": {self.log_schema["timestamp"]: base_time_result["query_format"]}}
                        ] + common_filters
                    }
                },
                "size": 0
            }
            
            # Query para período de comparação
            compare_query = {
                "query": {
                    "bool": {
                        "must": [
                            {"range": {self.log_schema["timestamp"]: compare_time_result["query_format"]}}
                        ] + common_filters
                    }
                },
                "size": 0
            }
            
            # Executar ambas as queries com timeout para comparação
            base_result = await self.elasticsearch_request(f"{self.index_pattern}/_search", 'POST', base_query, 'comparison')
            compare_result = await self.elasticsearch_request(f"{self.index_pattern}/_search", 'POST', compare_query, 'comparison')
            
            if "error" in base_result or "error" in compare_result:
                return {
                    "success": False,
                    "error": base_result.get("error") or compare_result.get("error"),
                    "base_period": base_period,
                    "compare_period": compare_period
                }
            
            # Extrair métricas
            base_count = base_result.get('hits', {}).get('total', {}).get('value', 0)
            compare_count = compare_result.get('hits', {}).get('total', {}).get('value', 0)
            
            # Calcular diferença
            difference = base_count - compare_count
            percentage_change = ((base_count - compare_count) / max(compare_count, 1)) * 100
            
            return {
                "success": True,
                "metric": metric,
                "comparison": {
                    "base_period": {
                        "period": base_period,
                        "count": base_count,
                        "time_processing": base_time_result
                    },
                    "compare_period": {
                        "period": compare_period,
                        "count": compare_count,
                        "time_processing": compare_time_result
                    },
                    "difference": difference,
                    "percentage_change": round(percentage_change, 2),
                    "trend": "increase" if difference > 0 else "decrease" if difference < 0 else "stable"
                },
                "filters_applied": filters_applied,
                "summary": f"{metric} changed by {difference} ({percentage_change:+.1f}%) compared to {compare_period}"
            }
            
        except Exception as e:
            return {
                "success": False,
                "error": {"type": "function_error", "message": str(e)},
                "base_period": args.get('base_period', 'now-1h'),
                "compare_period": args.get('compare_period', 'now-25h/now-24h')
            }

    async def analyze_patterns(self, args: Dict[str, Any]) -> Dict[str, Any]:
        """
        Análise de padrões por hora, usuário, tenant, etc.
        """
        try:
            time_range = args.get('time_range', 'now-24h')
            group_by = args.get('group_by', 'hour')
            
            # Processar time_range se não for formato padrão do ES
            time_filter = {}
            if time_range.startswith('now-'):
                time_filter = {"gte": time_range}
            else:
                # Processar formato customizado (ex: "2025-08-26T03:00:00 até 2025-08-26T17:00:00")
                processed_time = self._process_time_range(time_range)
                if processed_time["success"]:
                    time_filter = processed_time["query_format"]
                else:
                    time_filter = {"gte": "now-24h"}  # fallback
            
            # Construir filtros
            query_filters = [{"range": {self.log_schema["timestamp"]: time_filter}}]
            filters_applied = {}
            
            for field, es_field in [
                ('service', self.log_schema["service"]),
                ('module', self.log_schema["module"]),
                ('product', self.log_schema["product"]),
                ('domain', self.log_schema["domain"]),
                ('namespace', self.log_schema["namespace"]),
                ('user', self.log_schema["user"]),
                ('tenant', self.log_schema["tenant"]),
                ('primitive', self.log_schema["primitive"]),
                ('log_level', self.log_schema["level"])
            ]:
                if args.get(field):
                    query_filters.append({"term": {es_field: args[field]}})
                    filters_applied[field] = args[field]
            
            # Configurar agregação baseada no group_by
            agg_field = None
            if group_by == "hour":
                agg_config = {
                    "date_histogram": {
                        "field": self.log_schema["timestamp"],
                        "fixed_interval": "1h",
                        "time_zone": "-03:00"  # Timezone brasileiro (UTC-3)
                    }
                }
            elif group_by == "user":
                agg_field = self.log_schema["user"]
            elif group_by == "tenant":
                agg_field = self.log_schema["tenant"]
            elif group_by == "service":
                agg_field = self.log_schema["service"]
            elif group_by == "primitive":
                agg_field = self.log_schema["primitive"]
            elif group_by == "product":
                agg_field = self.log_schema["product"]
            elif group_by == "module":
                agg_field = self.log_schema["module"]
            
            if agg_field:
                agg_config = {"terms": {"field": agg_field, "size": 50}}
            
            es_query = {
                "query": {"bool": {"must": query_filters}},
                "size": 0,
                "aggs": {"patterns": agg_config}
            }
            
            # Usar timeout complexo para agregações
            result = await self.elasticsearch_request(f"{self.index_pattern}/_search", 'POST', es_query, 'complex')
            
            if "error" in result:
                return {"success": False, "error": result["error"]}
            
            # Processar agregações
            patterns = []
            buckets = result.get('aggregations', {}).get('patterns', {}).get('buckets', [])
            
            for bucket in buckets:
                if group_by == "hour":
                    patterns.append({
                        "hour": bucket['key_as_string'],
                        "count": bucket['doc_count']
                    })
                else:
                    # Fix: Handle both string and integer keys safely
                    key_value = bucket['key']
                    patterns.append({
                        group_by: key_value,
                        "count": bucket['doc_count'],
                        "percentage": round((bucket['doc_count'] / max(total_logs, 1)) * 100, 2)
                    })
            
            return {
                "success": True,
                "group_by": group_by,
                "time_range": time_range,
                "total_logs": result.get('hits', {}).get('total', {}).get('value', 0),
                "patterns": patterns,
                "filters_applied": filters_applied,
                "top_results": patterns[:10]
            }
            
        except Exception as e:
            return {"success": False, "error": {"type": "function_error", "message": str(e)}}

    async def health_check(self, args: Dict[str, Any]) -> Dict[str, Any]:
        """
        Verificação de saúde com filtros flexíveis.
        """
        try:
            time_window = args.get('time_window', 'now-30m')
            
            # Processar time_window se não for formato padrão do ES
            time_filter = {}
            if time_window.startswith('now-'):
                time_filter = {"gte": time_window}
            else:
                # Processar formato customizado
                processed_time = self._process_time_range(time_window)
                if processed_time["success"]:
                    time_filter = processed_time["query_format"]
                else:
                    time_filter = {"gte": "now-30m"}  # fallback
            
            # Construir filtros
            query_filters = [{"range": {self.log_schema["timestamp"]: time_filter}}]
            filters_applied = {}
            
            for field, es_field in [
                ('service', self.log_schema["service"]),
                ('module', self.log_schema["module"]),
                ('product', self.log_schema["product"]),
                ('domain', self.log_schema["domain"]),
                ('namespace', self.log_schema["namespace"]),
                ('user', self.log_schema["user"]),
                ('tenant', self.log_schema["tenant"]),
                ('primitive', self.log_schema["primitive"])
            ]:
                if args.get(field):
                    query_filters.append({"term": {es_field: args[field]}})
                    filters_applied[field] = args[field]
            
            # Query com agregação por level
            es_query = {
                "query": {"bool": {"must": query_filters}},
                "size": 5,  # Poucos exemplos
                "sort": [{self.log_schema["timestamp"]: {"order": "desc"}}],
                "aggs": {
                    "log_levels": {
                        "terms": {"field": self.log_schema["level"], "size": 10}
                    }
                }
            }
            
            # Health check usa timeout default
            result = await self.elasticsearch_request(f"{self.index_pattern}/_search", 'POST', es_query, 'default')
            
            if "error" in result:
                return {"success": False, "error": result["error"]}
            
            # Analisar resultados
            total_logs = result.get('hits', {}).get('total', {}).get('value', 0)
            level_buckets = result.get('aggregations', {}).get('log_levels', {}).get('buckets', [])
            
            levels = {}
            error_count = 0
            warning_count = 0
            
            for bucket in level_buckets:
                level = bucket['key']
                count = bucket['doc_count']
                levels[level] = count
                
                if level == 'ERROR':
                    error_count = count
                elif level in ['WARN', 'WARNING']:
                    warning_count = count
            
            # Determinar status
            if error_count == 0:
                status = "healthy"
                message = "Nenhum erro detectado"
            elif error_count > 20:
                status = "critical"
                message = f"Alto volume de erros: {error_count}"
            elif error_count > 5:
                status = "warning"
                message = f"Erros detectados: {error_count}"
            else:
                status = "stable"
                message = f"Baixo volume de erros: {error_count}"
            
            return {
                "success": True,
                "status": status,
                "message": message,
                "time_window": time_window,
                "filters_applied": filters_applied,
                "metrics": {
                    "total_logs": total_logs,
                    "error_count": error_count,
                    "warning_count": warning_count,
                    "log_levels": levels
                },
                "recent_samples": self._format_log_results(result.get('hits', {}).get('hits', []))
            }
            
        except Exception as e:
            return {"success": False, "error": {"type": "function_error", "message": str(e)}}
    
    def _convert_old_search_args(self, args: Dict[str, Any]) -> Dict[str, Any]:
        """Converter argumentos da smart_log_search para search_logs."""
        converted = {
            "time_range": args.get('time_range', 'now-1h'),
            "log_level": args.get('log_level'),
            "size": 20,
            "exclude_common_errors": args.get('exclude_common', False)
        }
        
        # Converter nomes antigos
        if args.get('service_name'):
            converted['service'] = args['service_name']
        if args.get('product_name'):
            converted['product'] = args['product_name'] 
        if args.get('domain_name'):
            converted['domain'] = args['domain_name']
        if args.get('module_name'):
            converted['module'] = args['module_name']
        if args.get('namespace'):
            converted['namespace'] = args['namespace']
            
        return converted
    
    def _convert_old_error_args(self, args: Dict[str, Any]) -> Dict[str, Any]:
        """Converter argumentos da error_analysis para search_logs."""
        converted = self._convert_old_search_args(args)
        converted['log_level'] = 'ERROR'  # Forçar apenas erros
        return converted
    
    def _convert_old_health_args(self, args: Dict[str, Any]) -> Dict[str, Any]:
        """Converter argumentos da service_health_check para health_check."""
        converted = {
            "time_window": args.get('time_window', 'now-30m')
        }
        
        if args.get('service_name'):
            converted['service'] = args['service_name']
        if args.get('product_name'):
            converted['product'] = args['product_name']
        if args.get('domain_name'):
            converted['domain'] = args['domain_name']
        if args.get('module_name'):
            converted['module'] = args['module_name']
            
        return converted

    async def discover_services_structure(self, args: Dict[str, Any]) -> Dict[str, Any]:
            service_name = args.get('service_name')
            product_name = args.get('product_name')
            domain_name = args.get('domain_name')
            module_name = args.get('module_name')
            namespace = args.get('namespace') 
            time_range = args.get('time_range', 'now-1h')
            log_level = args.get('log_level', 'ERROR')
            exclude_common = args.get('exclude_common', False)
            include_context = args.get('include_context', True)
            
            # Construir query simplificada para evitar HTTP 400
            query = {
                "bool": {
                    "must": [
                        {"range": {self.log_schema["timestamp"]: {"gte": time_range}}}
                    ]
                }
            }
            
            # Adicionar filtro de level apenas se o campo existir nos logs
            if log_level:
                query["bool"]["must"].append({
                    "term": {self.log_schema["level"]: log_level}
                })
            
            # Busca DIRETA pelos campos corretos - SEM MAPEAMENTO
            if service_name:
                query["bool"]["must"].append({
                    "term": {self.log_schema["service"]: service_name}
                })
                search_info = {"type": "service", "name": service_name, "field_used": "service"}
            elif product_name:
                query["bool"]["must"].append({
                    "term": {self.log_schema["product"]: product_name}
                })
                search_info = {"type": "product", "name": product_name, "field_used": "product"}
            elif domain_name:
                query["bool"]["must"].append({
                    "term": {self.log_schema["domain"]: domain_name}
                })
                search_info = {"type": "domain", "name": domain_name, "field_used": "domain"}
            elif module_name:
                query["bool"]["must"].append({
                    "term": {self.log_schema["module"]: module_name}
                })
                search_info = {"type": "module", "name": module_name, "field_used": "module"}
            else:
                search_info = {"type": "all", "name": "all_logs", "field_used": "none"}
                
            if namespace:
                query["bool"]["must"].append({
                    "term": {self.log_schema["namespace"]: namespace}
                })
            
            # Excluir erros comuns se solicitado
            if exclude_common:
                if "must_not" not in query["bool"]:
                    query["bool"]["must_not"] = []
                for pattern in ["InfluxMeterRegistry", "payload deserializer"]:
                    query["bool"]["must_not"].append({
                        "match_phrase": {"log": pattern}
                    })
            
            # Query ES simplificada - remover agregações complexas para evitar timeout
            es_query = {
                "query": query,
                "size": 20,
                "sort": [{self.log_schema["timestamp"]: {"order": "desc"}}],
                "_source": ["@timestamp", "level", self.log_schema["message"], "kubernetes.container_name", "kubernetes.namespace_name", "kubernetes.labels.service", "kubernetes.labels.product", "kubernetes.labels.domain", "kubernetes.labels.module"]  # AJUSTADO
            }
            
            # Executar busca para descobrir estrutura
            result = await self.elasticsearch_request(f"{self.index_pattern}/_search", 'POST', es_query, 'discovery')
            
            # Verificar se houve erro
            if "error" in result:
                return {
                    "success": False,
                    "error": result["error"],
                    "query_used": es_query,
                    "search_info": search_info,
                    "filters_applied": {
                        "service": service_name,
                        "product": product_name,
                        "domain": domain_name if 'domain_name' in locals() else None,
                        "module": module_name,
                        "namespace": namespace, 
                        "level": log_level,
                        "time_range": time_range
                    }
                }
            
            # Análise contextual simplificada
            analysis = {}
            if include_context and result.get('hits'):
                analysis = await self._analyze_search_results(result, args)
                
            return {
                "success": True,
                "query_used": es_query,
                "search_info": search_info,
                "raw_result": result,
                "analysis": analysis,
                "summary": {
                    "total_errors": result.get('hits', {}).get('total', {}).get('value', 0),
                    "returned_logs": len(result.get('hits', {}).get('hits', [])),
                    "time_range": time_range,
                    "entity_searched": search_info["type"],
                    "entity_name": search_info["name"],
                    "field_used": search_info["field_used"],
                        "filters_applied": {
                        "service": service_name,
                        "product": product_name,
                        "domain": domain_name if 'domain_name' in locals() else None,
                        "module": module_name,
                        "namespace": namespace, 
                        "level": log_level,
                        "excluded_common": exclude_common
                    }
                }
            }
            
    async def discover_services_structure(self, args: Dict[str, Any]) -> Dict[str, Any]:
        """
        Descobre dinamicamente produtos, módulos, serviços, usuários, tenants e primitivas.
        """
        try:
            entity_type = args.get('entity_type', 'all')
            time_range = args.get('time_range', 'now-6h')  # Fix: Reduce default time range to prevent timeout
            
            # Query para descobrir estrutura com agregações
            aggs = {}
            
            # Optimize: Reduce sizes further and simplify nested aggregations to prevent timeouts
            if entity_type in ['products', 'all']:
                aggs['products'] = {
                    "terms": {"field": self.log_schema["product"], "size": 10}
                }
            
            if entity_type in ['modules', 'all']:
                aggs['modules'] = {
                    "terms": {"field": self.log_schema["module"], "size": 10}
                }
            
            if entity_type in ['services', 'all']:
                aggs['services'] = {
                    "terms": {"field": self.log_schema["service"], "size": 15}
                }
            
            if entity_type in ['users', 'all']:
                aggs['users'] = {
                    "terms": {"field": self.log_schema["user"], "size": 10}
                }
            
            if entity_type in ['tenants', 'all']:
                aggs['tenants'] = {
                    "terms": {"field": self.log_schema["tenant"], "size": 10}
                }
            
            if entity_type in ['primitives', 'all']:
                aggs['primitives'] = {
                    "terms": {"field": self.log_schema["primitive"], "size": 100}
                }
            
            es_query = {
                    "terms": {
                        "field": self.log_schema["service"],
                        "size": 100
                    },
                    "aggs": {
                        "product": {
                            "terms": {
                                "field": self.log_schema["product"],
                                "size": 1
                            }
                        },
                        "module": {
                            "terms": {
                                "field": self.log_schema["module"],
                                "size": 1
                            }
                        }
                    }
                }
            
            es_query = {
                "query": {
                    "bool": {
                        "must": [
                            {"range": {self.log_schema["timestamp"]: {"gte": time_range}}}
                        ]
                    }
                },
                "size": 0,  # Só queremos as agregações
                "aggs": aggs
            }
            
            # Usar timeout optimizado para descoberta estrutural
            result = await self.elasticsearch_request(f"{self.index_pattern}/_search", 'POST', es_query, 'fast')
            
            if "error" in result:
                return {
                    "success": False,
                    "error": result["error"],
                    "entity_type": entity_type
                }
            
            # Processar agregações descobertas
            discovered_structure = self._process_discovery_aggregations(result.get('aggregations', {}))
            
            # Combinar com conhecimento existente
            enhanced_structure = self._enhance_with_known_mappings(discovered_structure)
            
            return {
                "success": True,
                "entity_type": entity_type,
                "time_range": time_range,
                "discovered_structure": discovered_structure,
                "enhanced_structure": enhanced_structure,
                "recommendations": self._generate_structure_recommendations(enhanced_structure),
                "query_used": es_query
            }
            
        except Exception as e:
            print(f"[ERROR] discover_services_structure failed: {str(e)}", file=sys.stderr)
            return {
                "success": False,
                "error": {
                    "type": "function_error",
                    "message": str(e)
                },
                "entity_type": entity_type
            }
    
    def _process_discovery_aggregations(self, aggregations: Dict) -> Dict[str, Any]:
        """
        Processa as agregações do Elasticsearch para descobrir a estrutura.
        """
        structure = {
            "products": {},
            "modules": {},
            "services": {}
        }
        
        # Processar produtos descobertos
        if 'products' in aggregations:
            for product_bucket in aggregations['products'].get('buckets', []):
                product_name = product_bucket['key']
                if product_name and product_name != "":  # Filtrar valores vazios
                    services = [s['key'] for s in product_bucket.get('services', {}).get('buckets', [])]
                    structure['products'][product_name] = {
                        "services": services,
                        "service_count": len(services),
                        "log_volume": product_bucket['doc_count']
                    }
        
        # Processar módulos descobertos
        if 'modules' in aggregations:
            for module_bucket in aggregations['modules'].get('buckets', []):
                module_name = module_bucket['key']
                if module_name and module_name != "":  # Filtrar valores vazios
                    services = [s['key'] for s in module_bucket.get('services', {}).get('buckets', [])]
                    structure['modules'][module_name] = {
                        "services": services,
                        "service_count": len(services),
                        "log_volume": module_bucket['doc_count']
                    }
        
        # Processar serviços descobertos
        if 'services' in aggregations:
            for service_bucket in aggregations['services'].get('buckets', []):
                service_name = service_bucket['key']
                if service_name and service_name != "":
                    # Descobrir produto e módulo do serviço
                    product = None
                    module = None
                    
                    product_buckets = service_bucket.get('product', {}).get('buckets', [])
                    if product_buckets and product_buckets[0]['key']:
                        product = product_buckets[0]['key']
                    
                    module_buckets = service_bucket.get('module', {}).get('buckets', [])
                    if module_buckets and module_buckets[0]['key']:
                        module = module_buckets[0]['key']
                    
                    structure['services'][service_name] = {
                        "product": product,
                        "module": module,
                        "log_volume": service_bucket['doc_count']
                    }
        
        return structure
    
    def _enhance_with_known_mappings(self, discovered: Dict) -> Dict[str, Any]:
        """
        Agora retorna apenas os dados descobertos - sem mapeamentos estáticos.
        """
        enhanced = {
            "products": discovered.get('products', {}),
            "modules": discovered.get('modules', {}), 
            "services": discovered.get('services', {}),
            "mapping_status": {
                "total_products": len(discovered.get('products', {})),
                "total_modules": len(discovered.get('modules', {})),
                "total_services": len(discovered.get('services', {})),
                "discovery_method": "elasticsearch_aggregations"
            }
        }
        
        # Marcar todos como descobertos dinamicamente
        for product_name in enhanced['products']:
            enhanced['products'][product_name]['mapping_source'] = 'discovered'
            
        for module_name in enhanced['modules']:
            enhanced['modules'][module_name]['mapping_source'] = 'discovered'
        
        return enhanced
    
    def _generate_structure_recommendations(self, structure: Dict) -> List[str]:
        """
        Gera recomendações baseadas na estrutura descoberta.
        """
        recommendations = []
        
        # Verificar novos produtos descobertos - TUDO é descoberta dinâmica
        total_products = len(structure.get('products', {}))
        if total_products > 0:
            recommendations.append(f"Descobertos {total_products} produtos via Elasticsearch - todos disponíveis para busca direta")
        
        # Verificar novos módulos descobertos - TUDO é descoberta dinâmica
        total_modules = len(structure.get('modules', {}))
        if total_modules > 0:
            recommendations.append(f"Descobertos {total_modules} módulos via Elasticsearch - todos disponíveis para busca direta")
        
        # Verificar serviços órfãos (sem produto nem módulo)
        orphan_services = sum(1 for s in structure['services'].values() if not s.get('product') and not s.get('module'))
        if orphan_services > 0:
            recommendations.append(f"Encontrados {orphan_services} serviços sem produto ou módulo definido")
        
        # Sugerir uso das entidades descobertas
        if structure['products']:
            product_names = list(structure['products'].keys())[:3]
            recommendations.append(f"Produtos disponíveis para busca direta: {', '.join(product_names)}...")
        
        if structure['modules']:
            module_names = list(structure['modules'].keys())[:3]
            recommendations.append(f"Módulos disponíveis para busca direta: {', '.join(module_names)}...")
        
        recommendations.append("IMPORTANTE: Use os campos kubernetes.labels.product/module diretamente - sem mapeamentos!")
        
        return recommendations
    
    async def error_analysis(self, args: Dict[str, Any]) -> Dict[str, Any]:
        """
        Análise de erros com classificação automática por padrões conhecidos.
        Agora suporta análise por produto, módulo ou serviço específico.
        """
        try:
            service_name = args.get('service_name')
            product_name = args.get('product_name')
            module_name = args.get('module_name')
            namespace = args.get('namespace')
            time_range = args.get('time_range', 'now-1h')
            focus_anomalies = args.get('focus_anomalies', True)
            
            # Query simplificada para obter overview de erros
            query = {
                "bool": {
                    "must": [
                        {"term": {self.log_schema["level"]: "ERROR"}},
                        {"range": {self.log_schema["timestamp"]: {"gte": time_range}}}
                    ]
                }
            }
            
            # Aplicar filtros de entidade - BUSCA DIRETA (error_analysis)
            if service_name:
                query["bool"]["must"].append({
                    "term": {self.log_schema["service"]: service_name}
                })
                search_info = {"type": "service", "name": service_name, "field_used": "service"}
            elif product_name:
                query["bool"]["must"].append({
                    "term": {self.log_schema["product"]: product_name}
                })
                search_info = {"type": "product", "name": product_name, "field_used": "product"}
            elif module_name:
                query["bool"]["must"].append({
                    "term": {self.log_schema["module"]: module_name}
                })
                search_info = {"type": "module", "name": module_name, "field_used": "module"}
            else:
                search_info = {"type": "all", "name": "all_errors", "field_used": "none"}
                
            if namespace:
                query["bool"]["must"].append({
                    "term": {self.log_schema["namespace"]: namespace}
                })
                
            es_query = {
                "query": query,
                "size": 50,  # Mais logs para análise
                "sort": [{self.log_schema["timestamp"]: {"order": "desc"}}],
                "_source": ["@timestamp", "level", self.log_schema["message"], "kubernetes.container_name", "kubernetes.namespace_name", "kubernetes.labels.service", "kubernetes.labels.product", "kubernetes.labels.domain", "kubernetes.labels.module"]  # AJUSTADO
            }
            
            # Análise de erros usa timeout complexo
            result = await self.elasticsearch_request(f"{self.index_pattern}/_search", 'POST', es_query, 'complex')
            
            # Verificar se houve erro
            if "error" in result:
                return {
                    "success": False,
                    "error": result["error"],
                    "query_used": es_query,
                    "search_info": search_info
                }
            
            # Análise simples dos resultados
            hits = result.get('hits', {}).get('hits', [])
            total_errors = result.get('hits', {}).get('total', {}).get('value', 0)
            
            analysis = self._perform_enhanced_error_analysis(hits, focus_anomalies, search_info)
            
            return {
                "success": True,
                "time_range": time_range,
                "entity_analyzed": {
                    "type": search_info["type"],
                    "name": search_info["name"],
                    "field_used": search_info["field_used"]
                },
                "namespace": namespace,
                "total_errors": total_errors,
                "analyzed_sample": len(hits),
                "analysis": analysis,
                "query_used": es_query
            }
            
        except Exception as e:
            print(f"[ERROR] error_analysis failed: {str(e)}", file=sys.stderr)
            return {
                "success": False,
                "error": {
                    "type": "function_error",
                    "message": str(e)
                },
                "search_info": search_info if 'search_info' in locals() else None
            }
    
    async def service_health_check(self, args: Dict[str, Any]) -> Dict[str, Any]:
        """
        Verificação de saúde do serviço com diagnóstico automático.
        Agora suporta verificação de saúde por produto, módulo ou serviço específico.
        """
        try:
            service_name = args.get('service_name')
            product_name = args.get('product_name')
            module_name = args.get('module_name')
            time_window = args.get('time_window', 'now-30m')
            
            if not service_name and not product_name and not module_name:
                return {
                    "success": False,
                    "error": {
                        "type": "validation_error",
                        "message": "É necessário fornecer service_name, product_name ou module_name para verificação de saúde"
                    }
                }
            
            # Query básica primeiro - sem agregações complexas
            query = {
                "bool": {
                    "must": [
                        {"range": {self.log_schema["timestamp"]: {"gte": time_window}}}
                    ]
                }
            }
            
            # Aplicar filtros de entidade - BUSCA DIRETA (service_health_check)
            if service_name:
                query["bool"]["must"].append({
                    "term": {self.log_schema["service"]: service_name}
                })
                search_info = {"type": "service", "name": service_name, "field_used": "service"}
            elif product_name:
                query["bool"]["must"].append({
                    "term": {self.log_schema["product"]: product_name}
                })
                search_info = {"type": "product", "name": product_name, "field_used": "product"}
            elif module_name:
                query["bool"]["must"].append({
                    "term": {self.log_schema["module"]: module_name}
                })
                search_info = {"type": "module", "name": module_name, "field_used": "module"}
            
            # Aplicar filtros de entidade - BUSCA DIRETA (service_health_check)
            if service_name:
                query["bool"]["must"].append({
                    "term": {self.log_schema["service"]: service_name}
                })
            elif product_name:
                query["bool"]["must"].append({
                    "term": {self.log_schema["product"]: product_name}
                })
            elif module_name:
                query["bool"]["must"].append({
                    "term": {self.log_schema["module"]: module_name}
                })
            
            es_query = {
                "query": query,
                "size": 20,  # Poucos logs de exemplo
                "sort": [{self.log_schema["timestamp"]: {"order": "desc"}}],
                "_source": ["@timestamp", "level", self.log_schema["message"], "kubernetes.container_name", "kubernetes.pod_name", "kubernetes.labels.service", "kubernetes.labels.product", "kubernetes.labels.domain", "kubernetes.labels.module"]  # AJUSTADO
            }
            
            # Health check usa timeout default
            result = await self.elasticsearch_request(f"{self.index_pattern}/_search", 'POST', es_query, 'default')
            
            # Verificar se houve erro
            if "error" in result:
                return {
                    "success": False,
                    "entity": {
                        "type": search_info["type"],
                        "name": search_info["name"]
                    },
                    "error": result["error"],
                    "query_used": es_query
                }
            
            # Análise simples baseada nos logs retornados
            hits = result.get('hits', {}).get('hits', [])
            total_logs = result.get('hits', {}).get('total', {}).get('value', 0)
            
            # Contar erros nos logs retornados (análise simples)
            error_count = 0
            warning_count = 0
            recent_logs = []
            services_found = set();

            for hit in hits:
                source = hit['_source']
                level = source.get('level', '').upper()
                service = source.get('kubernetes', {}).get('labels', {}).get('service')
                if service:
                    services_found.add(service)
                
                if level == 'ERROR':
                    error_count += 1
                elif level == 'WARN' or level == 'WARNING':
                    warning_count += 1
                    
                recent_logs.append({
                    "timestamp": source.get('@timestamp'),
                    "level": level,
                    "message": source.get(self.log_schema["message"], '')[:200],  # AJUSTADO: campo dinâmico
                    "service": service,
                    "container": source.get('kubernetes', {}).get('container_name')
                })
            
            # Diagnóstico baseado na entidade
            diagnosis = self._enhanced_health_diagnosis(
                search_info, 
                error_count, 
                warning_count, 
                len(hits), 
                total_logs,
                services_found
            )
            
            return {
                "success": True,
                "entity": {
                    "type": search_info["type"],
                    "name": search_info["name"],
                    "field_used": search_info["field_used"]
                },
                "time_window": time_window,
                "health_summary": {
                    "total_logs": total_logs,
                    "error_count": error_count,
                    "warning_count": warning_count,
                    "sample_size": len(hits),
                    "services_active": list(services_found)
                },
                "diagnosis": diagnosis,
                "recent_logs": recent_logs[:5],  # Apenas 5 mais recentes
                "query_used": es_query
            }
            
        except Exception as e:
            print(f"[ERROR] service_health_check failed: {str(e)}", file=sys.stderr)
            return {
                "success": False,
                "entity": {
                    "type": args.get('product_name') and 'product' or args.get('module_name') and 'module' or 'service',
                    "name": args.get('service_name') or args.get('product_name') or args.get('module_name')
                },
                "error": {
                    "type": "function_error",
                    "message": str(e)
                }
            }
    
    async def comparative_analysis(self, args: Dict[str, Any]) -> Dict[str, Any]:
        """
        Análise comparativa simplificada entre períodos ou entidades.
        """
        try:
            comparison_type = args.get('comparison_type', 'time_periods')
            base_period = args.get('base_period', 'now-1h')
            compare_period = args.get('compare_period', 'now-25h/now-24h')
            metric = args.get('metric', 'error_count')
            
            return {
                "success": True,
                "comparison_type": comparison_type,
                "base_period": base_period,
                "compare_period": compare_period,
                "metric": metric,
                "status": "simplified_implementation",
                "message": "Funcionalidade em desenvolvimento - implementação completa em próxima versão",
                "available_data": {
                    "description": "Esta ferramenta fornecerá análise comparativa completa",
                    "planned_features": [
                        "Comparação temporal de métricas",
                        "Análise de tendências",
                        "Detecção de anomalias entre períodos"
                    ]
                }
            }
            
        except Exception as e:
            print(f"[ERROR] comparative_analysis failed: {str(e)}", file=sys.stderr)
            return {
                "success": False,
                "error": {
                    "type": "function_error",
                    "message": str(e)
                }
            }
    
    async def trace_request(self, args: Dict[str, Any]) -> Dict[str, Any]:
        """
        Rastreamento de requisições simplificado.
        """
        try:
            context_id = args.get('context_id')
            request_id = args.get('request_id') 
            include_related = args.get('include_related', True)
            
            if not context_id and not request_id:
                return {
                    "success": False,
                    "error": {
                        "type": "validation_error",
                        "message": "É necessário fornecer context_id ou request_id"
                    }
                }
            
            # Query simplificada
            query = {"bool": {"should": []}}
            
            if context_id:
                query["bool"]["should"].append({
                    "term": {self.log_schema["context_id"]: context_id}
                })
                
            if request_id:
                query["bool"]["should"].append({
                    "term": {self.log_schema["request_id"]: request_id}
                })
                
            es_query = {
                "query": query,
                "size": 50,
                "sort": [{self.log_schema["timestamp"]: {"order": "asc"}}],
                "_source": [
                    "@timestamp", "level", self.log_schema["message"], "kubernetes.container_name",  # AJUSTADO
                    "contextId", "requestId", "user", "primitive", "tenant"
                ]
            }
            
            # Rastreamento usa timeout default
            result = await self.elasticsearch_request(f"{self.index_pattern}/_search", 'POST', es_query, 'default')
            
            # Verificar se houve erro
            if "error" in result:
                return {
                    "success": False,
                    "error": result["error"],
                    "trace_ids": {"context_id": context_id, "request_id": request_id}
                }
            
            # Análise simplificada da jornada
            hits = result.get('hits', {}).get('hits', [])
            journey_analysis = self._analyze_simple_journey(hits, include_related)
            
            return {
                "success": True,
                "trace_ids": {"context_id": context_id, "request_id": request_id},
                "journey_analysis": journey_analysis,
                "raw_logs": hits,
                "summary": {
                    "total_logs": len(hits),
                    "services_involved": journey_analysis.get("services_count", 0),
                    "error_count": journey_analysis.get("error_count", 0)
                }
            }
            
        except Exception as e:
            print(f"[ERROR] trace_request failed: {str(e)}", file=sys.stderr)
            return {
                "success": False,
                "error": {
                    "type": "function_error",
                    "message": str(e)
                }
            }
    
    async def get_business_context(self, args: Dict[str, Any]) -> Dict[str, Any]:
        """
        Fornece contexto sobre namespaces, serviços, produtos, módulos e padrões de erro.
        """
        entity_type = args.get('entity_type', 'all')
        entity_name = args.get('entity_name')
        
        context = {}
        
        if entity_type in ['namespace', 'all']:
            context['namespaces'] = self.business_context['namespaces']
            if entity_name and entity_name in self.business_context['namespaces']:
                context['specific_namespace'] = {
                    entity_name: self.business_context['namespaces'][entity_name]
                }
        
        if entity_type in ['product', 'all']:
            context['products_note'] = "ATENÇÃO: Não há produtos mapeados estaticamente. Use discover_services_structure para encontrar todos os produtos disponíveis."
        
        if entity_type in ['module', 'all']:
            context['modules_note'] = "ATENÇÃO: Não há módulos mapeados estaticamente. Use discover_services_structure para encontrar todos os módulos disponíveis."
                
        if entity_type in ['error_pattern', 'all']:
            context['error_patterns'] = self.business_context['common_error_patterns']
            if entity_name:
                matching_patterns = {
                    k: v for k, v in self.business_context['common_error_patterns'].items()
                    if entity_name.lower() in k.lower()
                }
                if matching_patterns:
                    context['matching_patterns'] = matching_patterns
                    
        if entity_type == 'all':
            context['log_schema'] = self.log_schema
            
        # Adicionar mapeamentos reversos para facilitar uso
        if entity_type in ['service', 'all']:
            context['service_mappings'] = self._generate_service_mappings()
            
        return {
            "entity_type": entity_type,
            "entity_name": entity_name,
            "business_context": context,
            "usage_tips": {
                "field_usage": "Use sempre .keyword para terms queries (ex: level.keyword, not level)",
                "time_ranges": "Formatos suportados: now-1h, now-24h, now-7d",
                "performance": "Para queries grandes, use size=0 e agregações",
                "common_filters": "Exclua erros comuns com must_not + wildcard",
                "entity_search": {
                    "by_service": "Use service_name diretamente",
                    "by_product": "Use product_name para buscar todos os serviços do produto",
                    "by_module": "Use module_name para buscar todos os serviços do módulo",
                    "discovery": "Use discover_services_structure para encontrar novos produtos/módulos"
                },
                "important_notes": {
                    "static_mappings": "Os produtos e módulos listados são apenas EXEMPLOS conhecidos",
                    "dynamic_discovery": "Para encontrar TODOS os produtos/módulos use discover_services_structure",
                    "coverage": "O mapeamento estático é parcial - há muitos outros produtos e módulos no sistema"
                }
            }
        }
    
    def _generate_service_mappings(self) -> Dict[str, Any]:
        """
        Gera mapeamentos reversos para facilitar a navegação.
        """
        mappings = {
            "service_to_product": {},
            "service_to_module": {},
            "product_services": {},
            "module_services": {}
        }
        
        # Nota: Mapeamentos estáticos removidos - usar discover_services_structure
        # Os campos kubernetes.labels.product e kubernetes.labels.module 
        # funcionam perfeitamente por si só, sem necessidade de mapeamento
        
        return mappings
    
    def _perform_enhanced_error_analysis(self, hits: List, focus_anomalies: bool, search_info: Dict) -> Dict[str, Any]:
        """Análise de erros SIMPLIFICADA e funcional."""
        analysis = {
            "total_errors": len(hits),
            "entity_analyzed": search_info,
            "error_samples": [],
            "recommendations": []
        }
        
        if not hits:
            analysis["recommendations"].append("Nenhum erro encontrado no período analisado")
            return analysis
        
        # Pegar alguns exemplos de erro
        for hit in hits[:5]:  # Apenas 5 exemplos
            source = hit['_source']
            analysis["error_samples"].append({
                "timestamp": source.get('@timestamp'),
                "service": source.get('kubernetes', {}).get('labels', {}).get('service', 'unknown'),
                "message": source.get('log', '')[:150]  # Truncar mensagem
            })
        
        # Recomendações simples baseadas no tipo de busca
        if search_info["type"] == "module":
            analysis["recommendations"].append(f"Analisando erros do módulo '{search_info['name']}' usando busca direta por kubernetes.labels.module")
        elif search_info["type"] == "product":
            analysis["recommendations"].append(f"Analisando erros do produto '{search_info['name']}' usando busca direta por kubernetes.labels.product")
        elif search_info["type"] == "service":
            analysis["recommendations"].append(f"Analisando erros do serviço '{search_info['name']}' usando busca direta por kubernetes.labels.service")
        
        return analysis
    
    def _enhanced_health_diagnosis(self, search_info: Dict, error_count: int, warning_count: int, 
                                 sample_size: int, total_logs: int, services_found: set) -> Dict[str, Any]:
        """Diagnóstico de saúde SIMPLIFICADO."""
        
        # Status simples baseado em contagens
        if error_count == 0:
            status = "healthy"
            message = "Nenhum erro encontrado no período analisado"
        elif error_count > 10:
            status = "critical" 
            message = f"Alto volume de erros detectado: {error_count}"
        elif error_count > 5:
            status = "warning"
            message = f"Volume moderado de erros: {error_count}"
        else:
            status = "stable"
            message = f"Baixo volume de erros: {error_count}"
        
        return {
            "status": status,
            "message": message,
            "entity_analyzed": search_info,
            "metrics": {
                "error_count": error_count,
                "warning_count": warning_count,
                "total_logs": total_logs,
                "active_services": len(services_found)
            },
            "recommendations": [
                f"Monitorar continuamente {search_info['type']} '{search_info['name']}'",
                "Usar busca direta pelos campos kubernetes.labels é mais eficiente"
            ]
        }
    
    def _perform_simple_error_analysis(self, hits: List, focus_anomalies: bool) -> Dict[str, Any]:
        """Análise simples de erros sem agregações complexas."""
        analysis = {
            "service_distribution": {},
            "known_patterns": [],
            "anomalies": [],
            "recommendations": [],
            "severity_assessment": "unknown"
        }
        
        if not hits:
            return analysis
        
        # Analisar distribuição por serviço
        for hit in hits:
            source = hit['_source']
            service = source.get('kubernetes', {}).get('container_name', 'unknown')
            
            if service not in analysis["service_distribution"]:
                analysis["service_distribution"][service] = 0
            analysis["service_distribution"][service] += 1
        
        # Identificar padrões conhecidos - AJUSTADO: usa campo dinâmico
        pattern_counts = {}
        for hit in hits:
            log_message = hit['_source'].get(self.log_schema["message"], '').lower()
            for pattern, info in self.business_context['common_error_patterns'].items():
                if pattern.lower() in log_message:
                    if pattern not in pattern_counts:
                        pattern_counts[pattern] = 0
                    pattern_counts[pattern] += 1
                    
                    analysis["known_patterns"].append({
                        "pattern": pattern,
                        "count": pattern_counts[pattern],
                        "severity": info["severity"],
                        "description": info["description"]
                    })
        
        # Identificar anomalias (serviços com muitos erros)
        total_errors = len(hits)
        for service, count in analysis["service_distribution"].items():
            percentage = (count / total_errors * 100) if total_errors > 0 else 0
            if percentage > 40 and focus_anomalies:
                analysis["anomalies"].append({
                    "type": "service_concentration",
                    "service": service,
                    "error_count": count,
                    "percentage": round(percentage, 1)
                })
        
        # Avaliação de severidade
        critical_patterns = [p for p in analysis["known_patterns"] if p["severity"] == "High"]
        if critical_patterns or analysis["anomalies"]:
            analysis["severity_assessment"] = "high"
            analysis["recommendations"].append("Investigar anomalias e padrões críticos identificados")
        elif analysis["known_patterns"]:
            analysis["severity_assessment"] = "medium"
            analysis["recommendations"].append("Monitorar padrões de erro conhecidos")
        else:
            analysis["severity_assessment"] = "low"
            analysis["recommendations"].append("Erros sem padrões conhecidos - investigar individualmente")
        
        return analysis
    
    def _analyze_simple_journey(self, hits: List, include_related: bool) -> Dict[str, Any]:
        """Análise simplificada da jornada de requisição."""
        if not hits:
            return {"error": "Nenhum log encontrado para rastreamento"}
        
        # Análise temporal básica
        first_log = hits[0]['_source']
        last_log = hits[-1]['_source']
        
        # Serviços envolvidos
        services = set()
        error_count = 0
        
        for hit in hits:
            source = hit['_source']
            service = source.get('kubernetes', {}).get('container_name', 'unknown')
            services.add(service)
            
            if source.get('level') == 'ERROR':
                error_count += 1
        
        return {
            "start_time": first_log.get('@timestamp'),
            "end_time": last_log.get('@timestamp'),
            "services_involved": list(services),
            "services_count": len(services),
            "error_count": error_count,
            "total_logs": len(hits),
            "journey_summary": f"Requisição passou por {len(services)} serviços com {error_count} erros em {len(hits)} logs"
        }
    
    # === FERRAMENTAS KONG (APENAS PRODUÇÃO) ===
    
    async def search_kong_requests(self, args: Dict[str, Any]) -> Dict[str, Any]:
        """
        Busca requisições no Kong por status code, primitiva, usuário, etc.
        Disponível apenas em ambiente de produção.
        """
        try:
            # Verificar se Kong está disponível
            if not self.kong_available:
                return {
                    "success": False,
                    "error": {
                        "type": "environment_restriction",
                        "message": f"Kong não disponível no ambiente: {self.environment}. Kong disponível apenas em produção."
                    },
                    "environment": self.environment
                }
            
            # Parâmetros básicos
            time_range = args.get('time_range', 'now-1h')
            status_code = args.get('status_code')
            status_range = args.get('status_range')
            method = args.get('method')
            size = min(args.get('size', 20), 100)
            
            # Processar time_range
            time_result = self._process_time_range(time_range)
            if not time_result["success"]:
                return {
                    "success": False,
                    "error": time_result,
                    "time_range_original": time_range
                }
            
            # Construir query Kong
            query = {
                "bool": {
                    "must": [
                        {"range": {self.kong_schema["timestamp"]: time_result["query_format"]}}
                    ]
                }
            }
            
            filters_applied = {}
            
            # Filtro por status code específico (response.status é campo numérico)
            if status_code:
                query["bool"]["must"].append({
                    "term": {self.kong_schema["status_code"]: int(status_code)}
                })
                filters_applied["status_code"] = status_code
            
            # Filtro por faixa de status (response.status é campo numérico)
            elif status_range:
                if status_range == "2xx":
                    range_filter = {"gte": 200, "lt": 300}
                elif status_range == "3xx":
                    range_filter = {"gte": 300, "lt": 400}
                elif status_range == "4xx":
                    range_filter = {"gte": 400, "lt": 500}
                elif status_range == "5xx":
                    range_filter = {"gte": 500, "lt": 600}
                
                query["bool"]["must"].append({
                    "range": {self.kong_schema["status_code"]: range_filter}
                })
                filters_applied["status_range"] = status_range
            
            # Outros filtros Kong
            if method:
                # Para term queries em campos de texto, usar .keyword
                method_field = self.kong_schema_agg["method"]
                query["bool"]["must"].append({
                    "term": {method_field: method}
                })
                filters_applied["method"] = method
            
            if args.get('service'):
                # Use .keyword version para term queries em campos de texto
                service_field = self.kong_schema_agg["service"]
                query["bool"]["must"].append({
                    "term": {service_field: args['service']}
                })
                filters_applied["service"] = args['service']
            
            if args.get('primitive_name'):
                # Use .keyword version para term queries em campos de texto
                primitive_field = self.kong_schema_agg["primitive_name"]
                query["bool"]["must"].append({
                    "term": {primitive_field: args['primitive_name']}
                })
                filters_applied["primitive_name"] = args['primitive_name']
            
            # Filtros comuns entre Kong e Logstash
            if args.get('user'):
                # Para term queries em campos de texto, usar .keyword
                user_field = self.kong_schema_agg["user"]
                query["bool"]["must"].append({
                    "term": {user_field: args['user']}
                })
                filters_applied["user"] = args['user']
            
            if args.get('tenant'):
                # Para term queries em campos de texto, usar .keyword
                tenant_field = self.kong_schema_agg["tenant"]
                query["bool"]["must"].append({
                    "term": {tenant_field: args['tenant']}
                })
                filters_applied["tenant"] = args['tenant']
            
            # Filtros específicos do Kong
            if args.get('forwarded_for'):
                # Headers precisam usar .keyword para term queries
                forwarded_for_field = f"{self.kong_schema['forwarded_for']}.keyword"
                query["bool"]["must"].append({
                    "term": {forwarded_for_field: args['forwarded_for']}
                })
                filters_applied["forwarded_for"] = args['forwarded_for']
            
            if args.get('uri_contains'):
                # URI para wildcard - usar .keyword version para eficiência
                uri_field = self.kong_schema_agg["uri"]
                query["bool"]["must"].append({
                    "wildcard": {uri_field: f"*{args['uri_contains']}*"}
                })
                filters_applied["uri_contains"] = args['uri_contains']
            
            # Query Elasticsearch para Kong
            es_query = {
                "query": query,
                "size": size,
                "sort": [{self.kong_schema["timestamp"]: {"order": "desc"}}],
                "_source": [
                    "@timestamp", "response.status", "request.method", "request.uri",
                    "primitive.service", "primitive.name", "primitive.domain", "primitive.full_name",
                    "request.headers.x-user-id", "request.headers.x-tenant", 
                    "latencies.request", "client_ip", "route.name", "request.url",
                    "request.headers.x-forwarded-for", "request.headers.x-request-id"
                ]
            }
            
            # Executar busca Kong
            result = await self.elasticsearch_request(f"{self.kong_index_pattern}/_search", 'POST', es_query, 'default')
            
            if "error" in result:
                return {
                    "success": False,
                    "error": result["error"],
                    "query_used": es_query,
                    "filters_applied": filters_applied,
                    "index": self.kong_index_pattern
                }
            
            # Processar resultados Kong
            hits = result.get('hits', {}).get('hits', [])
            total_count = result.get('hits', {}).get('total', {}).get('value', 0)
            

            
            return {
                "success": True,
                "source": "kong",
                "index": self.kong_index_pattern,
                "total_requests": total_count,
                "returned_requests": len(hits),
                "time_range": time_range,
                "filters_applied": filters_applied,
                "requests": self._format_kong_results(hits),
                "query_used": es_query,
                "summary": {
                    "message": f"Encontradas {total_count} requisições Kong com os filtros aplicados",
                    "period": time_range,
                    "filter_count": len(filters_applied)
                }
            }
            
        except Exception as e:
            print(f"[ERROR] search_kong_requests failed: {str(e)}", file=sys.stderr)
            return {
                "success": False,
                "error": {
                    "type": "function_error",
                    "message": str(e)
                },
                "filters_attempted": args,
                "environment": self.environment
            }
    
    async def diagnose_kong_fields(self) -> Dict[str, Any]:
        """
        Diagnóstica campos disponíveis no Kong para debug.
        Executa uma query simples para ver estrutura real dos dados.
        """
        try:
            if not self.kong_available:
                return {
                    "success": False,
                    "error": "Kong não disponível no ambiente atual"
                }
            
            # Query simples para pegar 1 documento e ver todos os campos
            simple_query = {
                "query": {"match_all": {}},
                "size": 1,
                "_source": "*",  # Pegar todos os campos
                "sort": [{"@timestamp": {"order": "desc"}}]
            }
            
            result = await self.elasticsearch_request(f"{self.kong_index_pattern}/_search", 'POST', simple_query, 'default')
            
            if "error" in result:
                return {
                    "success": False,
                    "error": result["error"]
                }
            
            hits = result.get('hits', {}).get('hits', [])
            if not hits:
                return {
                    "success": True,
                    "message": "Kong index exists but no documents found",
                    "total_docs": result.get('hits', {}).get('total', {}).get('value', 0)
                }
            
            # Analisar estrutura do primeiro documento
            sample_doc = hits[0]['_source']
            
            return {
                "success": True,
                "sample_document": sample_doc,
                "total_docs": result.get('hits', {}).get('total', {}).get('value', 0),
                "analysis": {
                    "has_response_status_flat": "response.status" in sample_doc,
                    "has_primitive_service_flat": "primitive.service" in sample_doc,
                    "has_primitive_name_flat": "primitive.name" in sample_doc,
                    "sample_status_value": sample_doc.get("response.status"),
                    "sample_service_value": sample_doc.get("primitive.service"),
                    "sample_primitive_name": sample_doc.get("primitive.name"),
                    "available_fields": list(sample_doc.keys()),
                    "primitive_fields": [f for f in sample_doc.keys() if f.startswith("primitive.")],
                    "response_fields": list(sample_doc.get("response", {}).keys()) if "response" in sample_doc else [],
                    "request_fields": list(sample_doc.get("request", {}).keys()) if "request" in sample_doc else []
                }
            }
            
        except Exception as e:
            return {
                "success": False,
                "error": str(e)
            }
    
    def _format_kong_results(self, hits: List) -> List[Dict]:
        """Formatar resultados do Kong de forma clara e útil."""
        formatted = []
        
        for hit in hits:
            source = hit['_source']
            
            # Acessar campos diretos (estrutura flat do Kong)
            formatted_request = {
                "timestamp": source.get('@timestamp'),
                "status_code": source.get('response.status'),
                "method": source.get('request.method'),
                "uri": source.get('request.uri'),
                "kong": {
                    "service": source.get('primitive.service'),
                    "primitive_name": source.get('primitive.name'),
                    "primitive_full_name": source.get('primitive.full_name'),
                    "route_name": source.get('route.name'),
                    "response_time_ms": source.get('latencies.request'),
                    "client_ip": source.get('client_ip'),
                    "domain": source.get('primitive.domain'),
                    "request_url": source.get('request.url'),
                    "forwarded_for": source.get('request.headers.x-forwarded-for'),
                    "request_id": source.get('request.headers.x-request-id')
                },
                "business": {
                    "user": source.get('request.headers.x-user-id'),
                    "tenant": source.get('request.headers.x-tenant')
                }
            }
            
            # Remover campos vazios
            formatted_request["kong"] = {k: v for k, v in formatted_request["kong"].items() if v}
            formatted_request["business"] = {k: v for k, v in formatted_request["business"].items() if v}
            
            formatted.append(formatted_request)
        
        return formatted
    
    async def correlate_kong_logstash(self, args: Dict[str, Any]) -> Dict[str, Any]:
        """
        Correlaciona erros do Kong com logs detalhados do Logstash.
        Busca status de erro no Kong e depois busca logs relacionados no Logstash.
        """
        try:
            # Verificar se Kong está disponível
            if not self.kong_available:
                return {
                    "success": False,
                    "error": {
                        "type": "environment_restriction",
                        "message": f"Correlação Kong-Logstash não disponível no ambiente: {self.environment}. Kong disponível apenas em produção."
                    },
                    "environment": self.environment
                }
            
            time_range = args.get('time_range', 'now-1h')
            status_code = args.get('status_code', '500')
            primitive_name = args.get('primitive_name')
            user = args.get('user')
            tenant = args.get('tenant')
            max_kong_requests = args.get('max_kong_requests', 10)
            include_logstash_details = args.get('include_logstash_details', True)
            
            # Etapa 1: Buscar erros no Kong
            kong_args = {
                "time_range": time_range,
                "status_code": status_code,
                "size": max_kong_requests
            }
            
            if primitive_name:
                kong_args["primitive_name"] = primitive_name
            if user:
                kong_args["user"] = user
            if tenant:
                kong_args["tenant"] = tenant
            
            kong_result = await self.search_kong_requests(kong_args)
            
            if not kong_result.get("success"):
                return kong_result  # Retornar erro do Kong
            
            kong_requests = kong_result.get("requests", [])
            correlations = []
            
            # Etapa 2: Para cada erro Kong, buscar logs Logstash correspondentes
            for kong_req in kong_requests:
                correlation = {
                    "kong_request": kong_req,
                    "logstash_logs": [],
                    "correlation_status": "not_attempted"
                }
                
                if include_logstash_details:
                    # Construir filtros para busca no Logstash
                    logstash_args = {
                        "time_range": time_range,
                        "log_level": "ERROR",  # Focar em erros
                        "size": 5  # Poucos logs por correlação
                    }
                    
                    # Usar campos comuns para correlação (user, tenant, primitive_name)
                    business = kong_req.get("business", {})
                    kong_info = kong_req.get("kong", {})
                    
                    if business.get('user'):
                        logstash_args["user"] = business['user']
                    if business.get('tenant'):
                        logstash_args["tenant"] = business['tenant']
                    
                    # Converter primitive_name do Kong para primitive do Logstash
                    if kong_info.get('primitive_name'):
                        logstash_args["primitive"] = kong_info['primitive_name']
                    
                    # Ajustar time_range para buscar em janela próxima ao erro Kong
                    kong_timestamp = kong_req.get('timestamp')
                    if kong_timestamp:
                        # Buscar logs 1 minuto antes e depois do erro Kong
                        from datetime import datetime, timedelta
                        try:
                            kong_dt = datetime.fromisoformat(kong_timestamp.replace('Z', '+00:00'))
                            start_dt = kong_dt - timedelta(minutes=1)
                            end_dt = kong_dt + timedelta(minutes=1)
                            logstash_args["time_range"] = f"{start_dt.isoformat()} até {end_dt.isoformat()}"
                        except:
                            pass  # Usar time_range original se parsing falhar
                    
                    # Buscar logs Logstash relacionados
                    logstash_result = await self.search_logs(logstash_args)
                    
                    if logstash_result.get("success"):
                        correlation["logstash_logs"] = logstash_result.get("logs", [])
                        correlation["correlation_status"] = "found" if correlation["logstash_logs"] else "no_logs_found"
                        correlation["logstash_filters_used"] = logstash_result.get("filters_applied", {})
                    else:
                        correlation["correlation_status"] = "logstash_error"
                        correlation["logstash_error"] = logstash_result.get("error")
                
                correlations.append(correlation)
            
            # Análise da correlação
            total_kong_errors = len(kong_requests)
            correlated_with_logs = sum(1 for c in correlations if c.get("correlation_status") == "found")
            
            return {
                "success": True,
                "correlation_type": "kong_logstash",
                "time_range": time_range,
                "search_criteria": {
                    "status_code": status_code,
                    "primitive_name": primitive_name,
                    "user": user,
                    "tenant": tenant
                },
                "summary": {
                    "total_kong_errors": total_kong_errors,
                    "correlated_with_logstash": correlated_with_logs,
                    "correlation_rate": f"{(correlated_with_logs/max(total_kong_errors,1)*100):.1f}%",
                    "include_logstash_details": include_logstash_details
                },
                "correlations": correlations,
                "kong_source": kong_result,
                "analysis": {
                    "most_affected_users": self._analyze_kong_users(kong_requests),
                    "error_distribution": self._analyze_kong_error_distribution(kong_requests),
                    "recommendation": self._generate_correlation_recommendations(correlations)
                }
            }
            
        except Exception as e:
            print(f"[ERROR] correlate_kong_logstash failed: {str(e)}", file=sys.stderr)
            return {
                "success": False,
                "error": {
                    "type": "function_error", 
                    "message": str(e)
                },
                "correlation_attempted": args
            }
    
    def _analyze_kong_users(self, kong_requests: List) -> List[Dict]:
        """Analisa usuários mais afetados nos erros Kong."""
        user_counts = {}
        for req in kong_requests:
            user = req.get('business', {}).get('user')
            if user:
                user_counts[user] = user_counts.get(user, 0) + 1
        
        return [{"user": user, "error_count": count} 
                for user, count in sorted(user_counts.items(), key=lambda x: x[1], reverse=True)[:5]]
    
    def _analyze_kong_error_distribution(self, kong_requests: List) -> Dict:
        """Analisa distribuição de erros Kong por primitiva."""
        primitive_counts = {}
        total_response_time = 0
        count_with_time = 0
        
        for req in kong_requests:
            primitive = req.get('kong', {}).get('primitive_name')
            if primitive:
                primitive_counts[primitive] = primitive_counts.get(primitive, 0) + 1
            
            response_time = req.get('kong', {}).get('response_time_ms')
            if response_time and isinstance(response_time, (int, float)):
                total_response_time += response_time
                count_with_time += 1
        
        return {
            "by_primitive": [
                {"primitive": prim, "error_count": count} 
                for prim, count in sorted(primitive_counts.items(), key=lambda x: x[1], reverse=True)
            ],
            "avg_response_time_ms": round(total_response_time / max(count_with_time, 1), 2) if count_with_time > 0 else None,
            "total_errors": len(kong_requests)
        }
    
    def _generate_correlation_recommendations(self, correlations: List) -> List[str]:
        """Gera recomendações baseadas na correlação Kong-Logstash."""
        recommendations = []
        
        found_count = sum(1 for c in correlations if c.get("correlation_status") == "found")
        total_count = len(correlations)
        
        if found_count == 0:
            recommendations.append("Nenhuma correlação encontrada - verificar se os campos de correlação (user, tenant) estão preenchidos corretamente no Kong e Logstash. NOTA: request_id não correlaciona entre Kong e Logstash pois são campos diferentes.")
        elif found_count < total_count * 0.5:
            recommendations.append(f"Baixa taxa de correlação ({found_count}/{total_count}) - verificar sincronização de logs ou critérios de busca")
        else:
            recommendations.append(f"Boa correlação encontrada ({found_count}/{total_count}) - analisar logs detalhados para identificar causas dos erros")
        
        # Analisar padrões nos logs correlacionados
        error_patterns = set()
        for correlation in correlations:
            for log in correlation.get("logstash_logs", []):
                message = log.get("message", "").lower()
                if "connection" in message:
                    error_patterns.add("connection_issues")
                elif "timeout" in message:
                    error_patterns.add("timeout_issues")
                elif "database" in message:
                    error_patterns.add("database_issues")
        
        if error_patterns:
            recommendations.append(f"Padrões identificados nos logs: {', '.join(error_patterns)}")
        
        return recommendations
    
    async def kong_status_analysis(self, args: Dict[str, Any]) -> Dict[str, Any]:
        """
        Análise de padrões de status HTTP no Kong.
        Identifica problemas de requisições por status code, primitiva, etc.
        """
        try:
            # Verificar se Kong está disponível
            if not self.kong_available:
                return {
                    "success": False,
                    "error": {
                        "type": "environment_restriction",
                        "message": f"Análise Kong não disponível no ambiente: {self.environment}. Kong disponível apenas em produção."
                    },
                    "environment": self.environment
                }
            
            time_range = args.get('time_range', 'now-24h')
            group_by = args.get('group_by', 'status_code')
            focus_errors = args.get('focus_errors', True)
            service = args.get('service')
            primitive_name = args.get('primitive_name')
            
            # Processar time_range - ensure it's a string
            time_range = str(time_range)  # Fix: Force string conversion
            time_result = self._process_time_range(time_range)
            if not time_result["success"]:
                return {
                    "success": False,
                    "error": time_result,
                    "time_range_original": time_range
                }
            
            # Construir query base
            query = {
                "bool": {
                    "must": [
                        {"range": {self.kong_schema["timestamp"]: time_result["query_format"]}}
                    ]
                }
            }
            
            filters_applied = {}
            
            # Filtrar apenas erros se solicitado (response.status é campo numérico)
            if focus_errors:
                query["bool"]["must"].append({
                    "range": {self.kong_schema["status_code"]: {"gte": 400}}
                })
                filters_applied["focus_errors"] = True
            
            # Filtros opcionais
            if service:
                query["bool"]["must"].append({
                    "term": {self.kong_schema["service"]: service}
                })
                filters_applied["service"] = service
            
            if primitive_name:
                query["bool"]["must"].append({
                    "term": {self.kong_schema["primitive_name"]: primitive_name}
                })
                filters_applied["primitive_name"] = primitive_name
            
            # Configurar agregação baseada no group_by (usar kong_schema_agg para agregações)
            agg_config = {}
            if group_by == "status_code":
                agg_config = {"terms": {"field": self.kong_schema_agg["status_code"], "size": 20}}
            elif group_by == "primitive_name":
                agg_config = {"terms": {"field": self.kong_schema_agg["primitive_name"], "size": 50}}
            elif group_by == "service":
                agg_config = {"terms": {"field": self.kong_schema_agg["service"], "size": 50}}
            elif group_by == "user":
                agg_config = {"terms": {"field": self.kong_schema_agg["user"], "size": 100}}
            elif group_by == "hour":
                agg_config = {
                    "date_histogram": {
                        "field": self.kong_schema["timestamp"],
                        "fixed_interval": "1h",
                        "time_zone": "-03:00"  # Timezone brasileiro
                    }
                }
            
            # Query com agregações
            es_query = {
                "query": query,
                "size": 0,  # Só queremos agregações
                "aggs": {
                    "analysis": agg_config,
                    "stats": {
                        "stats": {"field": self.kong_schema_agg["response_time"]}
                    }
                }
            }
            
            # Executar análise Kong
            result = await self.elasticsearch_request(f"{self.kong_index_pattern}/_search", 'POST', es_query, 'complex')
            
            if "error" in result:
                return {
                    "success": False,
                    "error": result["error"],
                    "query_used": es_query,
                    "filters_applied": filters_applied,
                    "index": self.kong_index_pattern
                }
            
            # Processar resultados da análise
            buckets = result.get('aggregations', {}).get('analysis', {}).get('buckets', [])
            stats = result.get('aggregations', {}).get('stats', {})
            total_requests = result.get('hits', {}).get('total', {}).get('value', 0)
            
            patterns = []
            try:
                for bucket in buckets:
                    if group_by == "hour":
                        patterns.append({
                            "hour": bucket['key_as_string'],
                            "request_count": bucket['doc_count']
                        })
                    else:
                        # Fix: Handle both string and integer keys safely
                        key_value = bucket['key']
                        patterns.append({
                            group_by: key_value,
                            "request_count": bucket['doc_count'],
                            "percentage": round((bucket['doc_count'] / max(total_logs, 1)) * 100, 2)
                        })
            except Exception as bucket_error:
                print(f"[ERROR] bucket processing failed: {str(bucket_error)}", file=sys.stderr)
                print(f"[ERROR] bucket data: {bucket}", file=sys.stderr)
                raise bucket_error
            
            return {
                "success": True,
                "source": "kong_analysis",
                "index": self.kong_index_pattern,
                "analysis_type": group_by,
                "time_range": time_range,
                "filters_applied": filters_applied,
                "summary": {
                    "total_requests": total_requests,
                    "focus_errors": focus_errors,
                    "patterns_found": len(patterns)
                },
                "patterns": patterns,
                "performance_stats": {
                    "avg_response_time_ms": stats.get('avg'),
                    "min_response_time_ms": stats.get('min'),
                    "max_response_time_ms": stats.get('max'),
                    "response_time_count": stats.get('count', 0)
                },
                "top_issues": patterns[:10],  # Top 10 problemas
                "recommendations": self._generate_kong_analysis_recommendations(patterns, group_by, focus_errors) if patterns else []
            }
            
        except Exception as e:
            import traceback
            print(f"[ERROR] kong_status_analysis failed: {str(e)}", file=sys.stderr)
            print(f"[ERROR] Traceback: {traceback.format_exc()}", file=sys.stderr)
            return {
                "success": False,
                "error": {
                    "type": "function_error",
                    "message": str(e),
                    "traceback": traceback.format_exc()
                },
                "analysis_attempted": args
            }
    
    def _generate_kong_analysis_recommendations(self, patterns: List, group_by: str, focus_errors: bool) -> List[str]:
        """Gera recomendações baseadas na análise Kong."""
        recommendations = []
        
        if not patterns:
            recommendations.append("Nenhum padrão encontrado - verificar filtros ou período de análise")
            return recommendations
        
        top_pattern = patterns[0] if patterns else None
        
        if group_by == "status_code":
            if focus_errors:
                recommendations.append(f"Status code mais frequente: {top_pattern.get('status_code')} ({top_pattern.get('request_count')} ocorrências)")
                # Identificar se são 4xx ou 5xx
                status = top_pattern.get('status_code', 0)
                if 400 <= status < 500:
                    recommendations.append("Erros 4xx indicam problemas no cliente - verificar validações de entrada")
                elif 500 <= status < 600:
                    recommendations.append("Erros 5xx indicam problemas no servidor - verificar logs detalhados no Logstash")
            
        elif group_by == "primitive_name":
            recommendations.append(f"Primitiva mais afetada: {top_pattern.get('primitive_name')} ({top_pattern.get('request_count')} erros)")
            recommendations.append("Use correlate_kong_logstash para investigar erros específicos desta primitiva")
        
        elif group_by == "user":
            recommendations.append(f"Usuário mais afetado: {top_pattern.get('user')} ({top_pattern.get('request_count')} erros)")
            recommendations.append("Investigar se é problema específico do usuário ou padrão mais amplo")
        
        # Recomendações gerais
        if len(patterns) > 10:
            recommendations.append(f"Muitos padrões identificados ({len(patterns)}) - focar nos top 10 para priorização")
        
        return recommendations
    
    # Métodos de análise contextual simplificados
    
    async def _analyze_search_results(self, result: Dict, args: Dict) -> Dict[str, Any]:
        """Análise contextual simplificada dos resultados de busca."""
        analysis = {
            "patterns_detected": [],
            "recommendations": [],
            "business_impact": "unknown"
        }
        
        try:
            # Análise de padrões nos logs
            hits = result.get('hits', {}).get('hits', [])
            for hit in hits[:10]:  # Analisar até 10 logs
                log_message = hit.get('_source', {}).get('log', '')
                service = hit.get('_source', {}).get('kubernetes', {}).get('container_name', 'unknown')
                
                # Detectar padrões conhecidos
                for pattern, info in self.business_context['common_error_patterns'].items():
                    if pattern.lower() in log_message.lower():
                        analysis["patterns_detected"].append({
                            "pattern": pattern,
                            "service": service,
                            "severity": info["severity"],
                            "description": info["description"],
                            "impact": info["impact"]
                        })
            
            # Recomendações baseadas em padrões
            if analysis["patterns_detected"]:
                critical_patterns = [p for p in analysis["patterns_detected"] if p["severity"] == "High"]
                if critical_patterns:
                    analysis["recommendations"].append("Investigar imediatamente erros de alta severidade")
                    analysis["business_impact"] = "high"
                else:
                    analysis["recommendations"].append("Monitorar padrões de erro conhecidos")
                    analysis["business_impact"] = "medium"
        except Exception as e:
            print(f"[ERROR] _analyze_search_results failed: {str(e)}", file=sys.stderr)
        
        return analysis
    
    # Métodos de comunicação com Elasticsearch (reutilizados da versão original)
    
    async def elasticsearch_request(self, path: str, method: str = 'GET', data: Dict = None, timeout_type: str = 'default') -> Dict[str, Any]:
        """Execute request to Elasticsearch via Kibana proxy with flexible timeout."""
        import urllib.parse
        
        # Selecionar timeout apropriado
        timeout = self.timeouts.get(timeout_type, self.timeouts['default'])
        
        try:
            params = urllib.parse.urlencode({
                'method': method,
                'path': path
            })
            url = f"{self.kibana_base}/api/console/proxy?{params}"
            
            req = urllib.request.Request(url)
            req.add_header("Content-Type", "application/json")
            
            # Detectar se é OpenSearch Dashboards e usar header apropriado
            if self._is_opensearch_environment():
                req.add_header("osd-xsrf", "true")
                primary_system = "OpenSearch"
                fallback_header = "kbn-xsrf"
                print(f"[OPENSEARCH] Using OpenSearch Dashboards headers for {self.environment}", file=sys.stderr)
            else:
                req.add_header("kbn-xsrf", "true")
                primary_system = "Kibana"
                fallback_header = "osd-xsrf"
                print(f"[KIBANA] Using Kibana headers for {self.environment}", file=sys.stderr)
            
            if data:
                req.data = json.dumps(data).encode()
            else:
                req.data = b''
                
            req.get_method = lambda: 'POST'
            
            context = ssl.create_default_context()
            context.check_hostname = False
            context.verify_mode = ssl.CERT_NONE
            
            print(f"[ES] Executing: {method} {path} (timeout: {timeout}s)", file=sys.stderr)
            if data:
                print(f"[ES] Query: {json.dumps(data, indent=2)[:500]}...", file=sys.stderr)
            
            with urllib.request.urlopen(req, context=context, timeout=timeout) as response:
                result = json.loads(response.read().decode())
                print(f"[ES] Success: {response.status}", file=sys.stderr)
                return result
                
        except urllib.error.HTTPError as e:
            error_body = e.read().decode() if e.fp else "No error details"
            
            # Fallback automático para problemas de XSRF header
            if e.code == 400 and ("xsrf" in error_body.lower() or "osd-xsrf" in error_body.lower() or "kbn-xsrf" in error_body.lower()):
                print(f"[FALLBACK] HTTP 400 com erro XSRF detectado, tentando header alternativo", file=sys.stderr)
                try:
                    # Criar nova requisição com header alternativo
                    fallback_req = urllib.request.Request(url)
                    fallback_req.add_header("Content-Type", "application/json")
                    fallback_req.add_header(fallback_header, "true")
                    
                    if data:
                        fallback_req.data = json.dumps(data).encode()
                    else:
                        fallback_req.data = b''
                        
                    fallback_req.get_method = lambda: 'POST'
                    
                    print(f"[FALLBACK] Tentando com header '{fallback_header}' em vez de '{primary_system.lower()}-xsrf'", file=sys.stderr)
                    
                    with urllib.request.urlopen(fallback_req, context=context, timeout=timeout) as response:
                        result = json.loads(response.read().decode())
                        print(f"[FALLBACK] Sucesso com header alternativo! Status: {response.status}", file=sys.stderr)
                        return result
                        
                except Exception as fallback_error:
                    print(f"[FALLBACK] Falhou também: {str(fallback_error)}", file=sys.stderr)
            
            print(f"[ES] HTTP Error {e.code}: {error_body}", file=sys.stderr)
            return {
                "error": {
                    "type": "http_error",
                    "status": e.code,
                    "message": f"HTTP {e.code}: {e.reason}",
                    "details": error_body
                }
            }
        except urllib.error.URLError as e:
            print(f"[ES] URL Error: {str(e)}", file=sys.stderr)
            return {
                "error": {
                    "type": "connection_error",
                    "message": f"Connection failed: {str(e)}"
                }
            }
        except Exception as e:
            print(f"[ES] Unexpected error: {str(e)}", file=sys.stderr)
            return {
                "error": {
                    "type": "unexpected_error",
                    "message": str(e)
                }
            }
    
    async def handle_message(self, message: Dict[str, Any]) -> Dict[str, Any]:
        """Handle incoming MCP messages."""
        method = message.get("method")
        params = message.get("params", {})
        msg_id = message.get("id")
        
        print(f"[MSG] MCP Message: method={method}, id={msg_id}", file=sys.stderr)
        
        try:
            if method == "initialize":
                result = await self.handle_initialize(params)
            elif method == "initialized" or method == "notifications/initialized":
                print("[INIT] Cliente MCP inicializado", file=sys.stderr)
                return None
            elif method == "tools/list":
                result = await self.handle_tools_list(params)
                # Prefixo por ambiente: com dois servidores deste script no mesmo agente,
                # nomes iguais colidem e o cliente (kiro-cli) mantem so o ultimo.
                prefixo = getattr(self, "tool_prefix", "")
                if prefixo:
                    for t in result.get("tools", []):
                        t["name"] = prefixo + t["name"]
            elif method == "tools/call":
                prefixo = getattr(self, "tool_prefix", "")
                nome = params.get("name", "")
                if prefixo and nome.startswith(prefixo):
                    params = {**params, "name": nome[len(prefixo):]}
                result = await self.handle_tools_call(params)
            else:
                raise ValueError(f"Method '{method}' nao suportado")
            
            if msg_id is None:
                return None
            
            response = {
                "jsonrpc": "2.0",
                "id": msg_id,
                "result": result
            }
            
            print(f"[RESPONSE] MCP Response: id={msg_id}", file=sys.stderr)
            return response
            
        except Exception as e:
            if msg_id is None:
                print(f"[ERROR] MCP Notification Error: method={method}, error={str(e)}", file=sys.stderr)
                return None
            
            error_response = {
                "jsonrpc": "2.0",
                "id": msg_id,
                "error": {
                    "code": -32000,
                    "message": str(e)
                }
            }
            
            print(f"[ERROR] MCP Error: id={msg_id}, error={str(e)}", file=sys.stderr)
            return error_response


async def main():
    """Main MCP server loop."""
    import argparse
    
    # Parse argumentos da linha de comando
    parser = argparse.ArgumentParser(description='Elasticsearch MCP Server')
    parser.add_argument('--env', '--environment', 
                       choices=['production_platform', 'production_legacy', 'homolog'],
                       help='Ambiente de execução (production_platform = Kibana Plataforma, production_legacy = Kibana Legado HCM, homolog)')
    
    parser.add_argument('--tool-prefix', default='',
                       help='Prefixo nos nomes das ferramentas (ex.: platform_). Use quando houver '
                            'mais de uma instancia deste servidor no mesmo agente.')
    
    args = parser.parse_args()
    
    # Inicializar servidor com ambiente especificado
    server = ElasticsearchMCPServer(environment=args.env)
    server.tool_prefix = args.tool_prefix
    if args.tool_prefix:
        print(f"[FERRAMENTAS] Prefixo: {args.tool_prefix}", file=sys.stderr)
    
    print("[INICIO] Elasticsearch MCP Server iniciado", file=sys.stderr)
    print("[PROTOCOLO] MCP 2024-11-05", file=sys.stderr)
    print("[RECURSOS] Analise contextual + Queries otimizadas", file=sys.stderr)
    print("[AGUARDANDO] Conexao do GitHub Copilot...", file=sys.stderr)
    
    try:
        while True:
            try:
                line = await asyncio.get_event_loop().run_in_executor(None, sys.stdin.readline)
                if not line:
                    break
                
                line = line.strip()
                if not line:
                    continue
                    
                print(f"[RECEIVED] {line}", file=sys.stderr)
                
                try:
                    message = json.loads(line)
                except json.JSONDecodeError as e:
                    print(f"[ERROR] Invalid JSON: {line} - Error: {e}", file=sys.stderr)
                    continue
                
                if not isinstance(message, dict):
                    print(f"[ERROR] Message is not a dict: {message}", file=sys.stderr)
                    continue
                
                msg_id = message.get("id")
                method = message.get("method", "")
                
                notification_methods = ["initialized", "notifications/initialized", "notifications/cancelled"]
                is_notification = method in notification_methods or method.startswith("notifications/")
                
                if msg_id is None and not is_notification:
                    print(f"[ERROR] Message without valid ID: {message}", file=sys.stderr)
                    continue
                
                response = await server.handle_message(message)
                
                if response:
                    response_json = json.dumps(response)
                    print(f"[SENDING] {response_json}", file=sys.stderr)
                    print(response_json, flush=True)
                
            except json.JSONDecodeError as e:
                print(f"[ERROR] Erro JSON: {e}", file=sys.stderr)
            except Exception as e:
                print(f"[ERROR] Erro: {e}", file=sys.stderr)
                import traceback
                traceback.print_exc(file=sys.stderr)
                
    except KeyboardInterrupt:
        print("[STOP] Servidor parado pelo usuario", file=sys.stderr)
    except Exception as e:
        print(f"[FATAL] Erro fatal: {e}", file=sys.stderr)
        import traceback
        traceback.print_exc(file=sys.stderr)


if __name__ == "__main__":
    asyncio.run(main())
