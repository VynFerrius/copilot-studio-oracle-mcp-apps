---
name: reunion-cuenta
description: |
  Prepara una reunión con un cliente combinando la entrega de sus proyectos y las oportunidades comerciales en Oracle.
  Úsala cuando el usuario diga "prepara la reunión con…", "briefing de la cuenta…", "qué le cuento a…"
  o "cómo vamos con el cliente…".
---

# Reunión de cuenta

## Datos
Llama UNA vez a `ficha_cliente` con el identificador (CLI-002) o parte del nombre ("Ferrovías").
Si hay varias coincidencias, pregunta cuál. No inventes datos; son ficticios de demostración.

## Resultado
Escribe un briefing (máximo 15 líneas, importes en M€):
1. Relación: importe contratado, ingresos reconocidos y número de proyectos.
2. Entrega: cada proyecto con su semáforo; si está en ámbar o rojo, el motivo (margen o alertas).
3. Oportunidades: fase, importe, probabilidad y fecha de cierre.
4. Mensajes clave: 2-3 mensajes, reconociendo los problemas de entrega antes de hablar de nuevas oportunidades.
5. Siguiente paso comercial para la oportunidad más relevante.

Si el usuario lo pide, crea un Word "Reunión - <cliente>.docx" con el briefing o un borrador de correo de convocatoria.
