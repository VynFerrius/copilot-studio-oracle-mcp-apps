---
name: revision-mercado
description: |
  Revisión ejecutiva de un mercado (Transporte, Defensa, Energía o Administración Pública) con proyectos y pipeline en Oracle.
  Úsala cuando el usuario diga "revisa el mercado de…", "cómo va Defensa", "pipeline de Transporte",
  "cómo va el negocio" o "qué proyectos están en riesgo".
---

# Revisión de mercado y negocio

## Datos
- Para un mercado concreto, llama UNA vez a `pipeline_ventas` con ese mercado: incluye proyectos en ejecución y oportunidades.
- Para la visión global ("cómo va el negocio", "qué está en riesgo"), llama UNA vez a `panel_negocio`.
No inventes datos; son ficticios de demostración.

## Resultado
Resumen ejecutivo (máximo 12 líneas, importes en M€):
1. Ejecución: proyectos con semáforo y margen; destaca el peor.
2. Crecimiento: pipeline total y ponderado, oportunidades por fase.
3. Oportunidad clave: la de mayor valor ponderado, con fase y fecha de cierre.
4. Foco del mes: una frase.

Si el usuario lo pide, genera un Excel con proyectos y oportunidades o un PowerPoint de 3 diapositivas.
