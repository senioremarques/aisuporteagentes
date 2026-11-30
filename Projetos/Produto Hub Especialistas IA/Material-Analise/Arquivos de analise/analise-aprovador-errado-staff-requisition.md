# Análise: Aprovador Errado em Requisição de Pessoal (Staff Requisition)

**Data:** 2026-07-30  
**Repositório:** `recruitment-backend`  
**Componente:** Fluxo de aprovação hierárquica — Staff Requisition

---

## 1. Cenário reportado

O solicitante **Vander Fernandes Oliveira** (employeeId: `03BD3F409F504A25991C20178592B6BA`) abriu uma requisição de pessoal. Na tabela `HIERARCHYITEM`, o parent direto de Vander é **Rodrigo Tomaszewski Ferreira**. No entanto, o sistema atribuiu a tarefa de aprovação para **Evandro Mario Gomes** — que é "irmão" de Rodrigo na árvore (ambos reportam para a mesma gestora superior, Adriana da Silva Santos).

**Dados relevantes do banco:**

| Tabela | Campo | Valor |
|---|---|---|
| `HIERARCHYITEM` | IDs dos registros de Vander | `914C5A65...` e `0BF895CF...` |
| `FLOWPROCESS` | `REQUESTER` | `03BD3F409F504A25991C20178592B6BA` |
| `FLOWPROCESSHISTORY` | `APPROVER` (gravado incorretamente) | Evandro Mario Gomes |

**Flags de sistema:**

| Flag | Valor |
|---|---|
| `MANAGEMENT_PANEL_NEW_HIERARCHY_SUPPORT` | `FALSE` |
| `LEGACY_MULTI_MANAGER_SUPPORT` | `FALSE` |

---

## 2. Árvore hierárquica

```
Adriana da Silva Santos  (gestora superior)
├── Rodrigo Tomaszewski Ferreira   ← parent CORRETO de Vander
│   └── Vander Fernandes Oliveira  ← solicitante
└── Evandro Mario Gomes            ← irmão de Rodrigo, mesmo nível
```

---

## 3. Fluxo completo de chamadas

### 3.1 — Criação da requisição

**`StaffRequisitionApi.createStaffRequisition`**  
`java/impl/src/main/java/br/com/senior/hcm/recruitment/staffrequisition/StaffRequisitionApi.java` — linha 75

```java
public StaffRequisition createStaffRequisition(StaffRequisition toCreate) {
    return staffRequisitionController.createAndMap(toCreate);
}
```

---

**`StaffRequisitionController.create`**  
`java/impl/src/main/java/br/com/senior/hcm/controller/staffrequisition/StaffRequisitionController.java` — linha 162

```java
public StaffRequisitionEntity create(StaffRequisition dto) {
    validateStaffRequisition(dto);                    // campos obrigatórios: empresa, cargo, grupo de posto
    allowVacancyAvailableOnStaffRequisition(dto);     // headcount check

    StaffRequisitionEntity entity = staffRequisitionMapper.toEntity(dto);
    entity.setStatus(StaffRequisitionStatus.IN_DEFINITION);
    staffRequisitionRepository.save(entity);          // REQUESTER = employeeId de Vander
    return entity;
}
```

Neste ponto, o campo `REQUESTER` da tabela `STAFF_REQUISITION` recebe o `employeeId` de Vander (`03BD3F40...`). Nenhuma referência a `workstation` ou `hierarchyitem` é armazenada.

---

### 3.2 — Envio para aprovação

**`StaffRequisitionController.sendStaffRequisitionToAprovation`**  
`java/impl/src/main/java/br/com/senior/hcm/controller/staffrequisition/StaffRequisitionController.java` — linha 398

```java
public SimpleResponse sendStaffRequisitionToAprovation(SendStaffRequisitionToAprovationInput dto) {
    StaffRequisitionEntity entity = staffRequisitionRepository.findOneOrFail(dto.id);
    FlowProcessSettingsEntity settings = flowProcessSettingsRepository.findOneByProcessType(entity.getReason().uniqueKey());

    // Validações de guarda
    if (settings.getFlow() == null) throw ApiException.forbiddenProcessTypeIsNotConfigured(...);
    if (entity.getStatus() != StaffRequisitionStatus.IN_DEFINITION) throw ApiException.forbiddenStaffRequisitionIsNotInDefinition(...);

    allowVacancyAvailableOnStaffRequisition(staffRequisition);  // headcount revalidado
    entity.setStatus(StaffRequisitionStatus.IN_APPROVAL);

    FlowProcess process = new FlowProcess();
    process.processType   = ProcessTypeConverter.convert(entity.getReason());
    process.requesterId   = entity.getRequesterId();   // ← "03BD3F40..." — apenas o employeeId
    process.detail        = flowProcessDetails.getStafRequisitionDetail(entity);
    process.referenceDate = dto.referenceDate;

    flowProcessController.create(process);   // ← delega para o controller de fluxo
    staffRequisitionRepository.save(entity);
}
```

`entity.getRequesterId()` retorna `requester.getId()` — o ID do `EmployeeEntity`. Apenas a string do ID é passada para frente. Nenhuma informação sobre qual `workstation` ou `hierarchyitem` é o principal de Vander.

---

### 3.3 — Criação do processo de fluxo

**`FlowProcessController.create`**  
`java/impl/src/main/java/br/com/senior/hcm/controller/flowprocess/FlowProcessController.java` — linha 59

```java
public FlowProcessEntity create(FlowProcess dto) {
    EmployeeEntity employee = employeeRepository.findOneOrFail(dto.requesterId);  // carrega Vander pelo ID

    FlowProcessSettingsEntity flowProcessSettings = flowProcessSettingsRepository.findOneByProcessType(processType.uniqueKey());
    if (flowProcessSettings == null) throw new ServiceException(...);

    FlowProcessEntity entity = flowProcessMapper.toEntity(dto);
    entity.setRequester(employee);               // EmployeeEntity de Vander — um único registro
    entity.setProcessType(processType);
    entity.setFlow(flowProcessSettings.getFlow());
    entity.setStatus(FlowProcessStatus.IN_PROGRESS);

    flowProcessRepository.save(entity);

    flowProcessHistoryController.startApprovalFlowProcess(entity, dto.referenceDate);  // ← inicia aprovação
    return entity;
}
```

O `FlowProcessEntity.requesterId` (coluna `REQUESTER` em `FLOWPROCESS`) recebe o `employeeId` de Vander. O `EmployeeEntity` carregado é único — não há ambiguidade até este ponto.

---

### 3.4 — Inicialização do primeiro passo de aprovação

**`FlowProcessHistoryController.startApprovalFlowProcess`**  
`java/impl/src/main/java/br/com/senior/hcm/controller/flowprocesshistory/FlowProcessHistoryController.java` — linha 489

```java
public void startApprovalFlowProcess(FlowProcessEntity flowProcess, LocalDate referenceDate) {
    List<FlowStepEntity> flowSteps = Fn.maybe(flowProcess.getFlow(), FlowEntity::getFlowSteps);
    if (CollectionUtils.isEmpty(flowSteps)) throw ApiException.badRequestShouldHaveAtLeastOneFlowStep();

    Collections.sort(flowSteps, (o1, o2) -> o1.getSequence().compareTo(o2.getSequence()));
    FlowStepEntity flowStep = flowSteps.get(0);   // primeiro passo do fluxo (menor sequência)

    FlowProcessHistoryEntity newFlowProcessHistory = new FlowProcessHistoryEntity();

    if (flowStep.getType() == FlowStepType.HIERARCHY) {
        Optional<EmployeeEntity> leaderOpt = hierarchyItemController.getActiveParentOfEmployee(
            flowProcess.getRequesterId(),   // ← "03BD3F40..."
            referenceDate,
            1                              // ← 1 nível acima
        );
        PersonEntity newApprover = null;
        if (leaderOpt.isPresent()) {
            newApprover = Fn.maybe(leaderOpt.get(), EmployeeEntity::getPerson);
        }
        newFlowProcessHistory.setApprover(newApprover);   // ← aprovador definido aqui e persistido abaixo
    }

    newFlowProcessHistory.setSequence(1L);
    newFlowProcessHistory.setFlowProcess(flowProcess);
    newFlowProcessHistory.setFlowStep(flowStep);
    flowProcessHistoryRepository.saveAndFlush(newFlowProcessHistory);  // ← grava APPROVER no banco

    applicationContext.publishEvent(new CreateFlowProcessPendingApprovalEvent(...)); // notificação enviada
}
```

O aprovador que será gravado na tabela `FLOWPROCESSHISTORY` e para quem a notificação será enviada é determinado **exclusivamente** pelo retorno de `getActiveParentOfEmployee`.

---

### 3.5 — Resolução do superior hierárquico

**`HierarchyItemController.getActiveParentOfEmployee`**  
`java/impl/src/main/java/br/com/senior/hcm/controller/hierarchyitem/HierarchyItemController.java` — linha 51

```java
public Optional<EmployeeEntity> getActiveParentOfEmployee(String employeeId, LocalDate referenceDate, int quantity) {
    Optional<HierarchyEntity> hierarchy = hierarchyRepository.getEmployeeHierarchy(employeeId, referenceDate);
    EmployeeEntity employee = employeeRepository.findOneOrFail(employeeId);

    if (hierarchy.isPresent()) {
        for (int index = 0; index < quantity; index++) {    // executa 1 vez (quantity = 1)
            EmployeeEntity firstActiveParentOfEmployee = getFirstActiveParentOfEmployee(employee, hierarchy.get(), referenceDate);
            if (firstActiveParentOfEmployee == null) {
                return Optional.empty();
            }
            employee = firstActiveParentOfEmployee;
        }
    } else {
        throw new ServiceException(ErrorCategory.BAD_REQUEST, ...);
    }

    if (employee != null && !employee.getId().equals(employeeId)) {
        return Optional.of(employee);
    }
    return Optional.empty();
}
```

**`HierarchyRepositoryImpl.getEmployeeHierarchy`**  
`java/impl/src/main/java/br/com/senior/hcm/model/hierarchy/HierarchyRepositoryImpl.java` — linha 112

```java
public Optional<HierarchyEntity> getEmployeeHierarchy(String employeeId, LocalDate referenceDate) {
    List<HierarchyEntity> hierarchies = getHierarchies(Arrays.asList(employeeId), referenceDate);
    if (CollectionUtils.isEmpty(hierarchies)) return Optional.empty();
    return Optional.ofNullable(hierarchies.get(0));
}
```

`buildGetHierarchiesQuery` resolve a hierarquia pelo caminho: `employee → employer (filial) → headQuarter (empresa) → companyHierarchy → hierarchy`. Para Vander com um único employeeId e uma única empresa, retorna uma única hierarquia. O `get(0)` é seguro neste contexto.

---

### 3.6 — Busca do item de hierarquia e seu pai — ponto de quebra

**`HierarchyItemRepositoryImpl.findFirstActiveParentOfEmployee`**  
`java/impl/src/main/java/br/com/senior/hcm/model/hierarchyitem/HierarchyItemRepositoryImpl.java` — linha 23

```java
@Override
public Optional<EmployeeEntity> findFirstActiveParentOfEmployee(
        EmployeeEntity employee, HierarchyEntity hierarchy, LocalDate referenceDate) {

    QHierarchyItemEntity hierarchyItem = new QHierarchyItemEntity("hierarchyItem");

    JPAQuery<HierarchyItemEntity> query = select(hierarchyItem).from(hierarchyItem);
    query.where(
        hierarchyItem.hierarchyId.eq(hierarchy.getId())
        .and(hierarchyItem.workstation.occupantId.eq(employee.getId()))
    );
    // sem ORDER BY
    // sem LIMIT

    Iterable<HierarchyItemEntity> findAll = query.fetch();

    for (HierarchyItemEntity hierarchyItemEntity : findAll) {
        EmployeeEntity active = hierarchyItemEntity.getFirstActiveParent(null, referenceDate);
        if (active != null) {
            return Optional.of(active);   // retorna no primeiro que tiver pai ativo — o loop encerra aqui
        }
    }
    return Optional.empty();
}
```

**SQL equivalente gerado pelo QueryDSL:**

```sql
SELECT hi.*
FROM   HIERARCHYITEM hi
JOIN   WORKSTATION   w  ON  w.ID = hi.WORKSTATION
WHERE  hi.HIERARCHY  = '<hierarchy-id>'
  AND  w.OCCUPANT    = '03BD3F409F504A25991C20178592B6BA'
-- sem ORDER BY
-- sem LIMIT
```

Para Vander, esta query retorna **dois registros**: `914C5A65...` e `0BF895CF...`.

---

**`HierarchyItemEntity.getFirstActiveParent`**  
`java/impl/src/main/java/br/com/senior/hcm/model/hierarchyitem/HierarchyItemEntity.java` — linha 157

```java
public EmployeeEntity getFirstActiveParent(HierarchyItemEntity hierarchyItem, LocalDate referenceDate) {
    hierarchyItem = Fn.maybeOrElse(hierarchyItem, h -> h, this);  // se null, usa o próprio item
    HierarchyItemEntity parent = hierarchyItem.getParent();       // lê a FK PARENT do item

    if (parent == null) {
        return null;    // item raiz — sem pai
    }

    EmployeeEntity occupant = parent.getOccupant();    // quem ocupa o workstation do pai
    if (occupant != null && (
            occupant.getDismissalDate() == null ||
            occupant.getDismissalDate().equals(referenceDate) ||
            occupant.getDismissalDate().isAfter(referenceDate))) {
        return occupant;    // retorna o ocupante ativo do pai
    }
    return getFirstActiveParent(parent, referenceDate);  // sobe mais um nível se o pai não tem ocupante ativo
}
```

---

## 4. Onde o fluxo quebra

O `for` em `findFirstActiveParentOfEmployee` (Passo 3.6) itera sobre os registros retornados pelo banco na ordem em que o banco os entrega:

```
findAll = [registro_A, registro_B]   ← ordem definida pelo banco, não pelo código
```

**Iteração sobre `registro_A`:**
- `registro_A.getFirstActiveParent(null, date)` lê `registro_A.getParent()` — o `HierarchyItemEntity` pai de `registro_A`
- Lê o ocupante ativo do workstation daquele pai
- Se o ocupante está ativo → `return Optional.of(ocupante)` — **o loop encerra imediatamente**
- `registro_B` **nunca é processado**

O aprovador gravado em `FLOWPROCESSHISTORY.APPROVER` é o ocupante do pai do **primeiro** registro que o banco retorna para Vander. Como não há `ORDER BY` na query, a ordem é determinada internamente pelo banco (ordem de inserção, índices físicos, plano de execução) — **não pelo código**.

### Representação da execução com o dado real

```
findAll = [0BF895CF..., 914C5A65...]   ← banco retornou 0BF895CF primeiro

Iteração 1: 0BF895CF
  └─ getFirstActiveParent()
       └─ parent = HierarchyItemEntity do pai de 0BF895CF
            └─ occupant = Evandro Mario Gomes (ativo)
                 └─ return Optional.of(Evandro)   ← LOOP ENCERRA

914C5A65 (com Rodrigo como pai) → NUNCA PROCESSADO
```

```
flowProcessHistory.setApprover(Evandro)    ← aprovador gravado incorretamente
flowProcessHistoryRepository.saveAndFlush()
applicationContext.publishEvent(...)        ← notificação enviada para Evandro
```

---

## 5. Observação na interface `HierarchyItemRepositoryCustom`

`java/impl/src/main/java/br/com/senior/hcm/model/hierarchyitem/HierarchyItemRepositoryCustom.java` — Javadoc do método `getPosition`:

> **IMPORTANTE:** Caso o colaborador seja o ocupante de mais de uma `Workstation` será considerada a primeira, lembrando que caso isso ocorra, **a base do cliente pode ser considerada como inconsistente**.

O próprio código documenta o cenário de múltiplos registros como uma situação de base inconsistente, mas não aplica nenhum critério de ordenação em `findFirstActiveParentOfEmployee` para tornar a seleção determinística nesse caso.

---

## 6. Mapa completo da cadeia de chamadas

```
StaffRequisitionApi.createStaffRequisition(dto)
  └─ StaffRequisitionController.createAndMap(dto)
       ├─ validateStaffRequisition()                          [empresa, cargo, grupo de posto]
       ├─ allowVacancyAvailableOnStaffRequisition()           [headcount]
       └─ staffRequisitionRepository.save()
            STAFF_REQUISITION.REQUESTER = "03BD3F40..."

                 [ ... ]

StaffRequisitionApi.sendStaffRequisitionToAprovation(id)
  └─ StaffRequisitionController.sendStaffRequisitionToAprovation(dto)
       ├─ verifica status == IN_DEFINITION
       ├─ allowVacancyAvailableOnStaffRequisition()           [headcount revalidado]
       ├─ status = IN_APPROVAL
       ├─ process.requesterId = entity.getRequesterId()       ["03BD3F40..."]
       └─ FlowProcessController.create(process)
            ├─ employeeRepository.findOneOrFail("03BD3F40...")
            ├─ entity.setRequester(employee)
            ├─ flowProcessRepository.save()
            │    FLOWPROCESS.REQUESTER = "03BD3F40..."
            └─ FlowProcessHistoryController.startApprovalFlowProcess(entity, date)
                 ├─ ordena flowSteps por sequence, pega flowSteps.get(0)
                 ├─ flowStep.type == HIERARCHY → entra no bloco
                 └─ HierarchyItemController.getActiveParentOfEmployee("03BD3F40...", date, 1)
                      ├─ HierarchyRepositoryImpl.getEmployeeHierarchy("03BD3F40...", date)
                      │    └─ [SQL] employee → filial → headQuarter → companyHierarchy → hierarchy
                      │         retorna uma única HierarchyEntity
                      ├─ employeeRepository.findOneOrFail("03BD3F40...")
                      └─ [loop 1x] getFirstActiveParentOfEmployee(vander, hierarchy, date)
                           └─ HierarchyItemRepositoryImpl.findFirstActiveParentOfEmployee()
                                │
                                │  SELECT hi.*
                                │  FROM   HIERARCHYITEM hi
                                │  JOIN   WORKSTATION w ON w.ID = hi.WORKSTATION
                                │  WHERE  hi.HIERARCHY = '<id>'
                                │    AND  w.OCCUPANT   = '03BD3F40...'
                                │  -- SEM ORDER BY, SEM LIMIT
                                │
                                ├─ findAll = [0BF895CF..., 914C5A65...]   ← ordem do banco
                                │
                                ├─ for 0BF895CF:
                                │    └─ getFirstActiveParent(null, date)
                                │         ├─ parent = pai de 0BF895CF na árvore
                                │         └─ occupant ativo = Evandro Mario Gomes
                                │              └─ return Optional.of(Evandro)  ← RETORNA AQUI
                                │
                                └─ 914C5A65 (pai = Rodrigo) → NUNCA ALCANÇADO

                 └─ flowProcessHistory.setApprover(Evandro.getPerson())
                 └─ flowProcessHistoryRepository.saveAndFlush()
                      FLOWPROCESSHISTORY.APPROVER = Evandro Mario Gomes  ← gravado
                 └─ applicationContext.publishEvent(CreateFlowProcessPendingApprovalEvent)
                      tarefa enviada para Evandro Mario Gomes  ← notificação disparada
```

---

## 7. Arquivos envolvidos

| Arquivo | Linha | Papel no fluxo |
|---|---|---|
| `recruitment/staffrequisition/StaffRequisitionApi.java` | 75 | Ponto de entrada da criação |
| `controller/staffrequisition/StaffRequisitionController.java` | 162, 398 | Criação e envio para aprovação |
| `controller/flowprocess/FlowProcessController.java` | 59 | Criação do processo de fluxo |
| `controller/flowprocesshistory/FlowProcessHistoryController.java` | 489 | Inicialização do primeiro passo |
| `controller/hierarchyitem/HierarchyItemController.java` | 51 | Resolução do superior hierárquico |
| `model/hierarchy/HierarchyRepositoryImpl.java` | 112 | Busca da hierarquia da empresa |
| `model/hierarchyitem/HierarchyItemRepositoryImpl.java` | **23** | **Query sem ORDER BY — ponto de quebra** |
| `model/hierarchyitem/HierarchyItemEntity.java` | 157 | Travessia do pai na árvore |
