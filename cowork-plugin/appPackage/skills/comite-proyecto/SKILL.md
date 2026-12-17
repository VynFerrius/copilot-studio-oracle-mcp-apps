---
name: comite-proyecto
description: |
  Prepara el comité de seguimiento de un proyecto con datos en directo de Oracle (ERP y Data Warehouse).
  Úsala cuando el usuario diga "prepara el comité de…", "qué llevo al comité del proyecto…",
  "agenda del comité", "cómo va el proyecto X" o pida un documento o presentación de seguimiento de un proyecto.
---

# Comité de proyecto

## Datos
Llama UNA vez a la herramienta `ficha_proyecto` del conector Oracle con el identificador (PRY-002) o parte del nombre ("ticketing").
Si devuelve varias coincidencias, pregunta cuál. Usa solo cifras devueltas por la herramienta; nunca las inventes. Los datos son ficticios de demostración.

## Análisis
- Situación: semáforo, margen actual, avance físico frente a presupuesto consumido (desviación en puntos).
- Tendencia: margen del primer y del último cierre del Data Warehouse y su dirección.
- Hitos: cada hito con alerta abierta, días de retraso e importe facturable en juego.
- Caja: facturado, cobrado y pendiente de cobro.
- Cruce: diferencia entre operacional y último cierre del DW, indicando que no son periodos equivalentes.

## Resultado
1. Responde en el chat con la agenda (máximo 15 líneas, importes en M€ con un decimal) y 2-3 decisiones propuestas.
2. Si el usuario pide un documento o presentación, crea en su espacio de trabajo un Word "Comité - <proyecto>.docx" o un PowerPoint de 4-5 diapositivas (situación, tendencia, hitos, caja, decisiones) con esos mismos datos.
3. Ofrece registrar las decisiones como nota del proyecto (ver la skill alertas-oracle).
