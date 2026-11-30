# cod-integrador-demonstrativo (consulta-codigo)

Gabarito: PaymentAccountWorkflow (fluxo payment-account, R046ICO) busca o PAYROLL_REGISTER (registro do demonstrativo) pela chave empresa;tipo;cadastro;calculo = 1;1;800037;516 via DatabaseMappingId.getSingleOrFail. O demonstrativo desse colaborador/calculo nao foi integrado (ou faltou carga inicial); na migracao inicial a conta e ignorada. Corrigir integrando o demonstrativo e reprocessando.

Nota: 50% | 99s | creditos 3.1356

---

## Resposta direta

O erro é do Integrador HCM (PLATAFORMA X - hcm-integracao, app Java G5→SeniorX; LEGADO XT como origem dos dados). Ele ocorre ao sincronizar a conta de pagamento (`payment-account`, tabela G5 `R046ICO`). O integrador tenta vincular esse registro ao seu **demonstrativo de pagamento pai** (`Payment statement`) no SeniorX usando a chave `{1;1;800037;516}` = `empresa=1; tipo de colaborador=1; cadastro=800037; código de cálculo=516`. Como o demonstrativo com essa chave **não existe no SeniorX**, a conta de pagamento não pode ser integrada.

A dependência que falta é o **demonstrativo de pagamento** (payment statement) do colaborador 800037, cálculo 516 — no G5 é a tabela `R046IDP` (cabeçalho do demonstrativo). Ou ele nunca foi integrado (carga inicial do demonstrativo não executada / módulo não habilitado), ou falhou/foi filtrado por data na integração anterior.

## Como o código faz

A relação pai→filho está explícita na própria query de sincronização da conta de pagamento. O `payment-account` (`R046ICO`) só é lido quando existe o demonstrativo (`R046IDP`) correspondente, via JOIN pela chave composta `NUMEMP, TIPCOL, NUMCAD, CODCAL`:

[hcm-integracao/.../queries/g5-sync-payment-account-query.sql (linha 13)](vscode://file/C:/Users/evan.marques/Desktop/Workstation/Projetos/Projetos%20Plataforma%20SeniorX/Projetos%20Gest%C3%A3o%20de%20pessoas%20HCM/Integrador%20HCM/hcm-integracao/src/hcm-integration/queries/g5-sync-payment-account-query.sql:13)

```sql
FROM R046ICO ico
JOIN R046IDP idp ON idp.NUMEMP = ico.NUMEMP AND idp.TIPCOL = ico.TIPCOL
                AND idp.NUMCAD = ico.NUMCAD AND idp.CODCAL = ico.CODCAL
...
AND idp.DATPAG >= ?
```

A query simples (busca unitária de uma conta) usa a chave de 5 partes incluindo `SEQCON`:

[hcm-integracao/.../queries/g5-payment-account-query.sql (linha 13)](vscode://file/C:/Users/evan.marques/Desktop/Workstation/Projetos/Projetos%20Plataforma%20SeniorX/Projetos%20Gest%C3%A3o%20de%20pessoas%20HCM/Integrador%20HCM/hcm-integracao/src/hcm-integration/queries/g5-payment-account-query.sql:13)

```sql
FROM R046ICO ico
LEFT JOIN R012BAN ban ON ico.CODBAN = ban.CODBAN
WHERE ico.NUMEMP = ? and ico.TIPCOL = ? and ico.NUMCAD = ? and ico.CODCAL = ? and ico.SEQCON = ?
```

Interpretação da chave do erro `{1;1;800037;516}` (4 partes = chave do demonstrativo pai, sem `SEQCON`): empresa 1, tipo de colaborador 1, cadastro 800037, cálculo 516. A mensagem "linked to a Payment statements ... not found in SeniorX ... likely a failure during integration or its initial load was not executed" é a validação de dependência do integrador: antes de gravar a conta, ele resolve o demonstrativo pai no SeniorX; não encontrando, aborta aquele registro. Note também o filtro `idp.DATPAG >= ?` e `#INTEGRATIONMODULES#`/`#COMPANYFILTER#` — se o demonstrativo pai estiver fora do período/filtro de módulos/empresas, ele não foi integrado e a conta filha ficará órfã.

## Lacunas e pontos não confirmados

- Não localizei no índice o trecho Java que **monta literalmente** a string de erro ("This record is linked to a..."); o template provavelmente está em classe de resolução de dependência/resource bundle não indexada do `hcm-integration`. Portanto a frase exata é citada a partir do seu enunciado, não confirmada no fonte — mas o modelo de dados e a dependência R046ICO→R046IDP estão confirmados nas queries acima.
- O nome lógico "Payment statement" mapear para `R046IDP` é inferência pela estrutura do JOIN (não li o workflow/EDL que nomeia a primitiva).

## Próximo passo sugerido

1. No SeniorX, verificar se o demonstrativo de pagamento do colaborador 800037 / cálculo 516 / empresa 1 existe. Se não, **reintegrar primeiro o demonstrativo** (payment statement) e depois a conta de pagamento.
2. Conferir se o período (`DATPAG`) do cálculo 516 está dentro da data-base configurada da integração e se o módulo/empresa estão habilitados nos filtros (`#INTEGRATIONMODULES#`, `#COMPANYFILTER#`).
3. Se quiser, eu abro o fonte Java do `hcm-integration` (pasta de resolução de dependências/resource bundle) para confirmar a frase exata do erro e a ordem de integração — me autorize a leitura dirigida nessa pasta.
