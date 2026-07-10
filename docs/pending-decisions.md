# Decisões pendentes (produto)

Itens identificados na análise de 2026-07-10 que **não são bugs**, mas dependem de
uma definição de produto antes de serem implementados. Registrados aqui para não
se perderem.

## 1. `infoAlerts` — campo sem efeito

`NotificationSettings.infoAlerts` (Prisma) existe e é editável na UI, mas **não
dispara nada**: `evaluateAlertLevel` (`apps/api/src/utils/notifications/evaluate-alert-level.ts`)
só produz três níveis — `normal`, `warning`, `critical`. Não há um nível "info".

Opções:

- **Remover o campo** (`infoAlerts`) via migração, se não houver intenção de usá-lo.
- **Implementar um nível `info`**: definir um terceiro threshold (ex.: uma margem
  externa maior que a de `warning`) e ligar `infoAlerts` a ele em `agentWs`.

Enquanto não decidido, o toggle na UI não tem efeito funcional.

## 2. Thresholds default `-100 / 100`

`Instrument.minValue = -100` e `Instrument.maxValue = 100` (defaults no schema).
Com essa faixa (200), a margem de warning é 20 e o crítico só a ±100 — na prática
instrumentos recém-criados **quase nunca alertam** até alguém configurar limites
reais.

Opções:

- Trocar os defaults por uma faixa realista por tipo (`TEMPERATURE` vs `PRESSURE`).
- Exigir configuração de limites no fluxo de criação do instrumento (bloquear
  defaults implícitos).

---

Para contexto das correções já aplicadas (cooldown de alertas, `isActive` no
WS de dashboard, CORS, vazamento de memória), ver o histórico de commits.
