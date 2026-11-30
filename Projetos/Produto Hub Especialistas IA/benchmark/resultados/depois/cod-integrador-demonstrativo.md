# cod-integrador-demonstrativo (consulta-codigo)

Gabarito: PaymentAccountWorkflow (fluxo payment-account, R046ICO) busca o PAYROLL_REGISTER (registro do demonstrativo) pela chave empresa;tipo;cadastro;calculo = 1;1;800037;516 via DatabaseMappingId.getSingleOrFail. O demonstrativo desse colaborador/calculo nao foi integrado (ou faltou carga inicial); na migracao inicial a conta e ignorada. Corrigir integrando o demonstrativo e reprocessando.

Nota: 100% | 89s | creditos 1.4641

---

## Resposta direta
O erro ocorre no **Integrador HCM / PLATAFORMA X** (microserviço `hcm-integracao`), ao sincronizar o fluxo `payment-account` (tabela G5 `R046ICO` — contas bancárias do demonstrativo). Para cada conta, o integrador precisa do **demonstrativo de pagamento correspondente** (coleção `PAYROLL_REGISTER`, rotulada "Payment statements"). Ele monta a chave G5 do demonstrativo `{ empresa;tipoColaborador;cadastro;códigoCálculo }` — no seu caso `{ 1;1;800037;516 }` — e consulta a META local (tabela de de-para G5↔SeniorX). Como **não existe esse demonstrativo mapeado na META**, lança `IllegalArgumentException` com a mensagem citada.

Em resumo: a dependência que falta é o **registro de demonstrativo de pagamento (payroll-register / "Payment statements")** da chave empresa 1, tipo 1, cadastro 800037, cálculo 516. A conta bancária não pode ser integrada porque o demonstrativo-pai não foi integrado antes (ou sua carga inicial não rodou).

## Como o código faz
O `build` monta a chave do demonstrativo e exige que ele exista via `getSingleOrFail`:

[PaymentAccountWorkflow.java (linha 157)](vscode://file/C:/Users/evan.marques/Desktop/Workstation/Projetos/Projetos%20Plataforma%20SeniorX/Projetos%20Gest%C3%A3o%20de%20pessoas%20HCM/Integrador%20HCM/hcm-integracao/src/hcm-integration/src/main/java/com/senior/hcm/integration/workflows/paymentaccount/PaymentAccountWorkflow.java:157)

```java
String payrollRegisterG5Id = workflowContext.getDatabaseMapping().buildId(g5Company, g5EmployeeType, g5EmployeeCode, g5CalculationCode);
String payrollRegisterId = null;
try {
    payrollRegisterId = workflowContext.getDatabaseMapping().getSingleOrFail(PAYROLL_REGISTER, payrollRegisterG5Id);
} catch (IllegalArgumentException e) {
    if (!isFlowExecuted()) {
        return Optional.empty(); // carga inicial: ignora conta sem demonstrativo
    }
    throw e; // execução normal: propaga o erro
}
```

Quando a chave não é achada na META, `getSingleOrFail` lança a mensagem exata do erro (rótulo da coleção + chave):

[DatabaseMappingId.java (linha 304)](vscode://file/C:/Users/evan.marques/Desktop/Workstation/Projetos/Projetos%20Plataforma%20SeniorX/Projetos%20Gest%C3%A3o%20de%20pessoas%20HCM/Integrador%20HCM/hcm-integracao/src/hcm-integration/src/main/java/com/senior/hcm/integration/meta/DatabaseMappingId.java:304)

```java
return Optional.ofNullable(get(collectionName, sourceIds, true))
    .orElseThrow(() -> new IllegalArgumentException(String.format(isVowel(collectionNameFirstLetter) ? NULL_TARGET_ID_VOWEL : NULL_TARGET_ID_CONSONANT,
        collectionName == null ? "A collection not provided" : collectionName.getValue(), sourceIds)));
```

Regras e detalhes confirmados:
- O rótulo "Payment statements" vem de `PAYROLL_REGISTER("Payment statements")` em `CollectionName` (por isso "a Payment statements" — consoante). Linha ~69 do enum.
- A chave `{ 1;1;800037;516 }` tem 4 campos = empresa, tipo colaborador, cadastro, código de cálculo (os 4 argumentos de `buildId`). Observe que o `R046ICO` tem PK de 5 campos (inclui `SEQCON`), mas a dependência consultada é a do **demonstrativo**, de 4 campos.
- Comportamento condicional: na **carga inicial** (`!isFlowExecuted()`) contas sem demonstrativo são apenas ignoradas ("Ignorado no mapeamento"); em **sincronia normal** o erro é propagado e vira erro de sincronia (`SyncError`).
- `get(...)` ainda tenta um retry limpando a META local em integradores auxiliares, mas só para as coleções de `COLLECTIONS_USED_IN_AUXILIARY_INTEGRATORS` (que **não** inclui `PAYROLL_REGISTER`); logo, para esse caso não há auto-recuperação.

Correção prática: garantir que o **fluxo payroll-register (demonstrativo) seja integrado com sucesso** para empresa 1 / tipo 1 / cadastro 800037 / cálculo 516 antes do payment-account. Isso significa reprocessar/reexecutar a integração do demonstrativo daquele colaborador (ou verificar por que ele não entrou — ex.: fora da janela de meses retroativos de `integration.payrollregister.month.number`, ou carga inicial não concluída). Uma vez o demonstrativo presente na META, a conta bancária volta a sincronizar.

## Lacunas e pontos não confirmados
- Por que o demonstrativo `516` especificamente não foi integrado (janela retroativa, falha anterior ou carga inicial incompleta) — **não confirmado**; depende dos logs/estado da META daquele tenant, não do código.
- Não li o fluxo `PayrollRegisterWorkflow` para confirmar os critérios exatos que fariam esse cálculo `516` ser (ou não) elegível à integração — **não confirmado**.
- O índice do MCP não cobre o projeto `hcm-integracao`; as evidências acima foram lidas diretamente do disco (fs_read), não do grafo.

## Próximo passo sugerido
Reprocessar a integração do fluxo **payroll-register (demonstrativo de pagamento)** para a chave `empresa 1 / tipo 1 / cadastro 800037 / cálculo 516`; confirmando que o registro passou a existir na META, reexecutar o fluxo **payment-account**. Se quiser, posso abrir o `PayrollRegisterWorkflow`/`SyncPayrollExecutor` para detalhar os critérios de elegibilidade do demonstrativo e identificar por que o cálculo 516 não entrou.
