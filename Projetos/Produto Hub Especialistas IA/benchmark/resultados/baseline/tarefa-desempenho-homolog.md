# tarefa-desempenho-homolog (criador-tarefas)

Gabarito: Incidente/Duvida (nao reproduzido). UNIMED FESP 16333, Homologacao, geracao da avaliacao nao localiza colaboradores; base tem colaboradores ativos; sem erro no Kibana; pendencia de simulacao (usuario/perfil).

Nota: 100% | 57s | creditos 0.2459

---

{
  "tipo": "incidente_duvida",
  "tipoRotulo": "Incidente/Dúvida",
  "abertoPor": "Administrador",
  "conteudo": {
    "ambiente": "Homologação",
    "cliente": {
      "nome": "UNIMED FESP",
      "codigo": "16333",
      "cnpj": ""
    },
    "contexto": "Gestao de Pessoas / HCM Senior X / Gestao de Desempenho e Carreira - Geracao de Avaliacoes",
    "impacto": "Cliente nao consegue gerar as avaliacoes do ciclo na base de homologacao, pois nenhum colaborador e localizado na geracao. Isso bloqueia a validacao de calibracao da avaliacao de desempenho, que possui prazo definido pelo cliente.",
    "passos": [
      "Acessar Gestao de Desempenho e Carreira na base de homologacao (tenant unimedfesphom)",
      "Realizar os cadastros necessarios para o ciclo de avaliacao",
      "Acessar a tela de nova geracao de avaliacoes",
      "Selecionar o tipo de avaliacao (Avaliacao por competencias)",
      "Selecionar o ciclo informado como 'Ciclo teste'",
      "Selecionar a regra de sobreposicao 'Nao sobrepor, gerar somente para colaboradores sem avaliacao'",
      "Selecionar os focos de avaliacao",
      "Executar a geracao da avaliacao por colaborador individual",
      "Executar a geracao da avaliacao por grupo de pessoas"
    ],
    "resultadoAtual": "No momento da geracao da avaliacao nenhum colaborador e localizado, tanto na pesquisa por colaborador individual quanto por grupo de pessoas. Nao e exibida mensagem de validacao em tela, a geracao nao e concluida e a notificacao de conclusao nao apresenta nenhum colaborador. O cliente informou nao possuir regras para desconsiderar liderados.",
    "resultadoEsperado": "A geracao deve localizar os colaboradores ativos da base e concluir a criacao das avaliacoes do ciclo, apresentando os colaboradores na notificacao de conclusao.",
    "justificativa": "",
    "paginaDocumentacao": "",
    "simulacao": {
      "ambiente": "",
      "usuarioPerfil": "",
      "passos": [
        "Consultar os logs via Kibana (ambiente legado HCM) nas chamadas relacionadas a geracao de avaliacao",
        "Executar consulta na base no tenant unimedfesphom buscando colaboradores ativos (dismissaldate nula) por meio de join entre employee, person, workstation, workstationgroup e jobposition",
        "Validar a configuracao do ciclo"
      ],
      "resultado": "O analista nao reproduziu o problema internamente. Nos logs do Kibana foram vistas as chamadas, porem sem erro. A consulta na base retornou colaboradores ativos (ha dados). O ciclo foi verificado e esta correto. Nao foi possivel identificar a causa pela qual a geracao nao localiza os colaboradores."
    },
    "imagens": [
      {
        "numero": 2,
        "legenda": "Configuracao do tenant de homologacao, confirmando o tenant unimedfesphom (lido por OCR)"
      },
      {
        "numero": 4,
        "legenda": "Tela de nova geracao de avaliacoes com tipo 'Avaliacao por competencias', ciclo e regra de sobreposicao selecionados (lido por OCR)"
      },
      {
        "numero": 5,
        "legenda": "Busca no Kibana mostrando as chamadas do tenant unimedfesphom sem erro (OCR de baixa confianca, 57%; recomenda-se reenviar para leitura visual)"
      },
      {
        "numero": 6,
        "legenda": "Resultado de consulta na base indicando existencia de colaboradores ativos (OCR de baixa confianca, 64%; recomenda-se reenviar para leitura visual)"
      }
    ]
  },
  "perguntas": [
    "Qual o CNPJ do cliente UNIMED FESP?",
    "Qual a data de referencia utilizada na geracao da avaliacao?",
    "Quais focos de avaliacao foram efetivamente marcados na tentativa de geracao?",
    "A IMAGEM 3 (nova visao sobre v_employee) confirma colaboradores ativos com data de demissao vazia? Confirmar se a consulta foi feita com esse filtro.",
    "O ambiente de homologacao e espelho recente da producao? Em producao o mesmo ciclo gera avaliacoes normalmente?",
    "Ha diferenca de configuracao (regras, abrangencia, publico alvo) entre o ciclo 'Ciclo teste' e um ciclo que funciona em producao?",
    "A IMAGEM 1 (print repetido) e evidencia do caso ou apenas um banner de pesquisa? Confirmar se deve ser descartada.",
    "A gravacao enviada pelo cliente (arquivo .zip) traz passos adicionais relevantes que devam constar nos passos do cliente?",
    "Em qual ambiente a simulação interna foi feita (base, versão)?",
    "Qual usuário/perfil foi usado na simulação (sem senha)?"
  ],
  "pendencias": [
    {
      "campo": "simulacao.ambiente",
      "rotulo": "Simulação interna: ambiente usado"
    },
    {
      "campo": "simulacao.usuarioPerfil",
      "rotulo": "Simulação interna: usuário/perfil usado"
    }
  ],
  "score": 93,
  "detalheScore": [
    {
      "item": "Tipo definido",
      "pontos": 10,
      "maximo": 10
    },
    {
      "item": "Ambiente",
      "pontos": 10,
      "maximo": 10
    },
    {
      "item": "Cliente/Tenant",
      "pontos": 10,
      "maximo": 10
    },
    {
      "item": "Impacto no negócio",
      "pontos": 10,
      "maximo": 10
    },
    {
      "item": "Contexto (produto/módulo/tela)",
      "pontos": 5,
      "maximo": 5
    },
    {
      "item": "Passos do cliente",
      "pontos": 15,
      "maximo": 15
    },
    {
      "item": "Resultado atual",
      "pontos": 10,
      "maximo": 10
    },
    {
      "item": "Resultado esperado",
      "pontos": 10,
      "maximo": 10
    },
    {
      "item": "Simulação interna completa",
      "pontos": 8,
      "maximo": 15
    },
    {
      "item": "Evidência (print, log ou contextId)",
      "pontos": 5,
      "maximo": 5
    }
  ],
  "status": "incompleto",
  "avisos": []
}
