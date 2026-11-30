# tarefa-desempenho-homolog (criador-tarefas)

Gabarito: Incidente/Duvida (nao reproduzido). UNIMED FESP 16333, Homologacao, geracao da avaliacao nao localiza colaboradores; base tem colaboradores ativos; sem erro no Kibana; pendencia de simulacao (usuario/perfil).

Nota: 100% | 61s | creditos 0.2381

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
    "contexto": "Gestao de Pessoas / HCM Senior X / Gestao de Desempenho e Carreira - Geracao de avaliacoes",
    "impacto": "Cliente impedido de gerar o ciclo de avaliacao na base de homologacao, bloqueando a validacao da calibracao da avaliacao de desempenho e demais rotinas do modulo, com prazo em andamento.",
    "passos": [
      "Acessar Gestao de Desempenho > Nova geracao de avaliacoes",
      "Selecionar o tipo de avaliacao 'Avaliacao por competencias'",
      "Selecionar o ciclo 'Avaliacao de Desempenho Empresa 999 - Calibracao'",
      "Selecionar a regra de sobreposicao 'Nao sobrepor, gerar somente para colaboradores sem avaliacao'",
      "Marcar os focos de avaliacao (Autoavaliacao, Liderado e Consenso)",
      "Executar a geracao das avaliacoes tanto por colaborador individual quanto por grupo de pessoas"
    ],
    "resultadoAtual": "Na geracao da avaliacao nenhum colaborador e localizado, tanto na pesquisa por colaborador individual quanto por grupo de pessoas. Nao e exibida mensagem de validacao em tela, a geracao nao e concluida e a notificacao de conclusao nao apresenta nenhum colaborador. A base de homologacao possui colaboradores ativos (espelho da producao).",
    "resultadoEsperado": "A geracao de avaliacoes deve localizar e retornar os colaboradores ativos elegiveis ao ciclo selecionado, permitindo concluir a geracao do ciclo de avaliacao.",
    "justificativa": "",
    "paginaDocumentacao": "",
    "simulacao": {
      "ambiente": "Homologacao - tenant unimedfesphom",
      "usuarioPerfil": "",
      "passos": [
        "Consultar as chamadas da geracao de avaliacao via Kibana (hcm-kibana), serie search-appraisal-cycle / chamadas em /frontend-api/employee",
        "Consultar na base os colaboradores ativos via query nas tabelas employee/person/workstation/jobposition filtrando fullname ilike 'Fer%' e dismissaldate is null",
        "Validar o ciclo informado pelo cliente"
      ],
      "resultado": "Nao reproduzido com erro. Nas chamadas observadas via Kibana nao foi identificado erro. A consulta em base retornou colaboradores ativos e o ciclo foi validado como ok. Analista decidiu abrir tarefa para desenvolvimento."
    },
    "imagens": [
      {
        "numero": 2,
        "legenda": "Tela de configuracao do tenant de homologacao (unimedfesphom), confirmando o ambiente afetado."
      },
      {
        "numero": 4,
        "legenda": "Tela de Nova geracao de avaliacoes com tipo, ciclo, regra de sobreposicao e focos selecionados pelo cliente."
      },
      {
        "numero": 5,
        "legenda": "Busca no Kibana (OCR confianca 57%) com chamadas da geracao sem erro aparente; evidencia da simulacao do analista."
      },
      {
        "numero": 6,
        "legenda": "Resultado da consulta em base retornando colaboradores ativos; evidencia da simulacao do analista."
      }
    ]
  },
  "perguntas": [
    "Qual o CNPJ do cliente UNIMED FESP?",
    "Qual usuario/perfil o cliente utiliza ao tentar gerar a avaliacao e qual usuario/perfil o analista usou na simulacao?",
    "Existe regra de validacao configurada no ciclo que possa restringir o publico alvo (ex.: desconsiderar liderados, abrangencia, empresa 999)?",
    "Qual a data de referencia informada pelo cliente na geracao da avaliacao?",
    "Os colaboradores ativos confirmados em base pertencem a mesma empresa/abrangencia definida no ciclo (empresa 999)?",
    "O cliente informou a data e hora exatas do novo teste solicitado? Em caso positivo, quais foram?",
    "A IMAGEM 3 (nova visao da view v_employee_v2) comprova retorno de colaboradores ativos ou apenas a montagem da consulta? Se necessario, reenviar print legivel.",
    "A geracao foi testada tambem para o tipo 'Avaliacao de resultados' ou somente 'Avaliacao por competencias'?"
  ],
  "pendencias": [
    {
      "campo": "simulacao.usuarioPerfil",
      "rotulo": "Simulação interna: usuário/perfil usado"
    }
  ],
  "score": 96,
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
      "pontos": 11,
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
