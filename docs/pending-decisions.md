# Decisões pendentes (produto)

Itens identificados na análise de 2026-07-10 que **não são bugs**, mas dependem de
uma definição de produto antes de serem implementados. Registrados aqui para não
se perderem.

## 1. `infoAlerts` — campo sem efeito

`NotificationSettings.infoAlerts` (Prisma) existe apenas no banco. A função `evaluateAlertLevel` (`apps/api/src/utils/notifications/evaluate-alert-level.ts`)
só produz três níveis — `normal`, `warning`, `critical`. Não há um nível "info".

Opções:

- **Remover o campo** (`infoAlerts`) via migração, se não houver intenção de usá-lo.
- **Implementar um nível `info`**: definir um terceiro threshold (ex.: uma margem
  externa maior que a de `warning`) e ligar `infoAlerts` a ele em `agentWs`.

## 2. Faixas de temperatura e pressão

Instrumentos descobertos pelo coletor usam a faixa provisória de -100 a 100.
A coleta e os alertas continuam ativos, mas essa faixa ampla pode deixar de
sinalizar desvios importantes. Em **Configurações → Instrumentos**, revise os
limites de cada instrumento e salve as alterações.
A interface exibe pressão em bar sem converter os valores. Confirme essa unidade
no Sitrad antes de informar os valores.

A migração preserva as faixas personalizadas válidas. A troca de identificador
do sensor ou de tipo pelo coletor solicita nova revisão e mantém os números.
Ainda falta definir se há faixas iniciais adequadas para cada aplicação.

---

Para contexto das correções já aplicadas (cooldown de alertas, `isActive` no
WS de dashboard, CORS, vazamento de memória), ver o histórico de commits.
