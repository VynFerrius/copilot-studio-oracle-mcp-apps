---
name: alertas-oracle
description: |
  Resuelve alertas de hitos retrasados o registra notas de seguimiento en proyectos de Oracle, siempre con confirmación.
  Úsala cuando el usuario diga "resuelve la alerta…", "cierra la alerta del hito…", "añade una nota al proyecto…"
  o "deja constancia en el proyecto de…".
---

# Alertas y notas en Oracle

Son las ÚNICAS escrituras permitidas. Quedan auditadas en Oracle con el nombre del usuario que las confirma.

## Pasos
1. Identifica el hito (HIT-xxx) o el proyecto (PRY-xxx). Si no lo sabes, llama a `ficha_proyecto` para ver los hitos con alerta abierta.
2. Obtén el texto literal (comentario o nota). Si falta, pídelo; no lo inventes.
3. Muestra exactamente qué vas a guardar y pide confirmación: "Voy a resolver la alerta de <HIT-xxx> (<nombre>) con el comentario «<texto>». ¿Confirmas?"
4. Solo tras un sí explícito, llama a `resolver_alerta` o `registrar_nota` con `confirmado=true`.
5. Informa del resultado devuelto. Si falla, explícalo y no digas que se ha guardado.

## Nunca
Borrar datos ni cambiar importes, presupuestos, costes, fechas o probabilidades. Si te lo piden, explica que solo se permiten estas dos acciones.
