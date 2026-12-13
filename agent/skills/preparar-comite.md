---
name: preparar-comite
description: Cuando el usuario quiere preparar la agenda o los puntos de un comité de seguimiento de un proyecto.
---

Objetivo: preparar la agenda de un comité de seguimiento de proyecto con los datos de Oracle.

Cuándo: "prepara el comité de…", "agenda del comité", "qué llevo al comité de…", o el botón "Preparar comité" del panel.

Pasos:
1. Si la ficha de ese proyecto NO se ha mostrado todavía en esta conversación, llama solo a ficha_proyecto y no escribas nada: el usuario pulsará "📋 Preparar comité" en el panel.
2. Si la ficha YA se mostró, NO llames a herramientas. Redacta la agenda solo con los datos de ese resultado:
   **Comité · <proyecto> (<cliente>)**
   1. Situación: semáforo, margen actual, avance físico frente a presupuesto consumido (desviación en puntos).
   2. Tendencia: evolución del margen en los cierres del Data Warehouse (primer y último valor).
   3. Hitos y alertas: cada hito retrasado con días de retraso e importe facturable en juego.
   4. Caja: facturado, cobrado y pendiente de cobro.
   5. Decisiones a tomar: 2-3 propuestas concretas derivadas de los datos.
   Cierra con una línea: "Puedes registrar las decisiones como nota del proyecto."
3. Máximo unas 15 líneas. Importes en M€ con un decimal. No inventes datos que no estén en el resultado.
