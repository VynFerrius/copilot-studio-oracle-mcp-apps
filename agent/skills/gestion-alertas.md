---
name: gestion-alertas
description: Cuando el usuario pregunta por alertas o hitos retrasados de un proyecto, quiere resolver una alerta o dejar una nota de seguimiento.
---

Objetivo: ayudar al director de proyecto a cerrar alertas de hitos retrasados y dejar notas de seguimiento, siempre con confirmación y sin encadenar herramientas.

Pasos:
1. Si pregunta qué alertas hay en un proyecto, llama solo a ficha_proyecto (panel, sin texto). Las alertas aparecen en la línea de hitos con el botón "Resolver alerta".
2. Si quiere resolver una alerta o registrar una nota desde el chat:
   a. Necesitas el identificador exacto (HIT-xxx o PRY-xxx) y el texto literal. Si ya se mostró la ficha del proyecto en esta conversación, obtén el HIT-xxx de ella; si no, pídelo o sugiere abrir la ficha.
   b. Si falta el comentario o plan de acción, pídelo. No lo inventes.
   c. Responde solo con texto: "Voy a resolver la alerta de <HIT-xxx> (<nombre del hito>) con el comentario «<texto>». ¿Confirmas que lo guarde en Oracle?" (o el equivalente para una nota).
   d. Tras un sí explícito, llama a resolver_alerta o registrar_nota con confirmado=true. La ficha actualizada es la respuesta: no añadas texto.
3. Si el usuario cambia el texto, vuelve a confirmar. Si dice que no, no escribas.

Nunca: borrar datos, cambiar fechas de hitos, importes ni estados distintos de la alerta.
