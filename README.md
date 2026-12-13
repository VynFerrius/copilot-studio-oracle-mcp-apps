# Agente de Copilot Studio conectado a Oracle con MCP Apps

Demo de un agente de **Copilot Studio (harness nuevo)** que consulta en directo un **Oracle** con dos fuentes —un **ERP de proyectos** (operacional) y un **Data Warehouse** de cierres mensuales— y responde con **paneles interactivos (MCP Apps)**. Incluye skills de negocio y **dos acciones de escritura** con confirmación y auditoría.

> Todos los datos son **ficticios**. El repositorio no contiene claves, identificadores de tenant/entorno ni datos reales.

| Panel de negocio | Ficha de proyecto | Tendencia en el DW |
|---|---|---|
| ![](docs/01-panel-negocio.png) | ![](docs/02-ficha-proyecto.png) | ![](docs/03-tendencia-dw.png) |

| Cuenta de cliente | Revisión de mercado |
|---|---|
| ![](docs/04-cuenta-cliente.png) | ![](docs/05-mercado.png) |

---

## 1. Caso de uso

Una **directora de proyecto** o un **responsable de mercado** pregunta en lenguaje natural y recibe **un único panel** por respuesta:

| Modo | Ejemplo | Resultado |
|---|---|---|
| 🔎 Consulta | «¿Cómo va el negocio?» | Ingresos, margen, cartera, cobros, proyectos en riesgo (semáforo), mercados y pipeline |
| 🔎 Consulta | «Analiza el proyecto de ticketing» | Ficha con pestañas *Resumen*, *Tendencia DW* y *Operacional vs DW* |
| 🧠 Skill | «Prepara el comité del proyecto de ticketing» | Panel → botón **📋 Preparar comité** → agenda con decisiones |
| 🧠 Skill | «Prepara la reunión con Ferrovías Ibéricas» | Panel → **📋 Preparar reunión** → briefing comercial |
| ✅ Acción | «Resuelve la alerta HIT-005: plan de recuperación aprobado…» | Pide confirmación → escribe en Oracle → ficha actualizada |
| ✅ Acción | «Añade una nota al proyecto PRY-001: …» | Pide confirmación → nota auditada |

La historia de la demo: el proyecto *Ticketing de alta velocidad* pasa de **+6 % a −6,5 %** de margen en seis cierres, con dos hitos retrasados y el coste 4,6 puntos por delante del avance.

---

## 2. Arquitectura

```mermaid
flowchart LR
    U[Usuario] --> CS[Copilot Studio<br/>agente harness nuevo]
    CS -- conector personalizado MCP<br/>x-api-key --> MCP[Servidor MCP Node.js<br/>+ MCP Apps UI]
    subgraph VM[VM Azure · Docker]
        CADDY[Caddy HTTPS] --> MCP
        MCP -- FIN_READER solo SELECT --> ORA[(Oracle Database Free<br/>FIN_OP + FIN_DW)]
        MCP -- FIN_WRITER INSERT notas<br/>UPDATE HITOS.REVISION --> ORA
    end
```

- **Oracle Database Free** (imagen oficial `container-registry.oracle.com/database/free:latest-lite`) en una VM Linux de Azure.
- **Esquemas**: `FIN_OP` (clientes, proyectos, hitos, oportunidades, notas) y `FIN_DW` (cierres mensuales). Ver [`backend/seed.sql`](backend/seed.sql).
- **Servidor MCP** ([`backend/mcp.mjs`](backend/mcp.mjs)) con el SDK oficial `@modelcontextprotocol/sdk` + `@modelcontextprotocol/ext-apps`. Transporte *Streamable HTTP* sin estado.
- **Mínimo privilegio**: las consultas usan `FIN_READER` (solo `SELECT`); las escrituras, `FIN_WRITER` (solo `INSERT` en notas y `UPDATE` de una columna). No hay SQL libre: solo herramientas concretas con bind variables.
- **Exposición**: solo 80/443 (Caddy + Let's Encrypt). El puerto de Oracle nunca se publica. Clave de API en cabecera `x-api-key`.

### Herramientas MCP

| Herramienta | Tipo | Qué devuelve |
|---|---|---|
| `panel_negocio` | Lectura | Panel ejecutivo |
| `ficha_proyecto(proyecto)` | Lectura | Ficha + hitos + notas + cierres DW + cruce (acepta ID o nombre) |
| `ficha_cliente(cliente)` | Lectura | Cuenta: proyectos y oportunidades |
| `pipeline_ventas(mercado?)` | Lectura | Embudo comercial (+ proyectos del mercado) |
| `comprobar_oracle` | Lectura | Versión real y volumen de datos |
| `registrar_nota` | Escritura | Nota auditada; requiere `confirmado=true` |
| `resolver_alerta` | Escritura | Alerta de hito → `RESUELTA` + nota; requiere `confirmado=true` |

Todas declaran `_meta.ui.resourceUri = ui://oracle-business/panel.html`, que el servidor sirve con MIME `text/html;profile=mcp-app` ([docs de MCP Apps en Copilot Studio](https://learn.microsoft.com/microsoft-copilot-studio/agents-experience/mcp-apps)).

---

## 3. Montarlo paso a paso

### Requisitos
- Suscripción de Azure y Azure CLI con sesión iniciada (`az login`).
- Entorno de Power Platform con Copilot Studio y permisos de maker.
- PowerShell 7 y Node.js 22 (solo para pruebas locales).

### 3.1 VM y red
```powershell
./infra/01-crear-vm.ps1 -ResourceGroup rg-oracle-mcp-demo -Location swedencentral -DnsLabel <etiqueta-unica>
```
Crea la VM sin puertos de administración (todo se hace con `az vm run-command`), abre solo 80/443 en los NSG de la NIC **y de la subred**, y da a la identidad de la VM permiso para desasignarse a sí misma.

### 3.2 Oracle, datos, servidor MCP y HTTPS
```powershell
./infra/02-desplegar.ps1 -ResourceGroup rg-oracle-mcp-demo -Fqdn <etiqueta-unica>.swedencentral.cloudapp.azure.com
```
- Genera contraseñas aleatorias y las guarda cifradas en `~/.oracle-mcp-demo` (fuera del repo).
- Arranca Oracle Free, carga [`seed.sql`](backend/seed.sql) y [`migrate-writes.sql`](backend/migrate-writes.sql), compila la UI, ejecuta las pruebas y levanta la API y Caddy.
- Programa un **apagado automático** (`ExpiryHours`, 48 h por defecto) para controlar el coste.
- Actualizaciones: `-UpdateOnly` (código/UI) y `-UpdateOnly -Reseed` (restaurar datos de demo).

### 3.3 Conector personalizado MCP
```powershell
./infra/03-crear-conector.ps1 -EnvironmentId <id-entorno> -OrgUrl https://<org>.crm4.dynamics.com -Fqdn <fqdn>
```
Crea el conector (operación `POST /mcp` con `x-ms-agentic-protocol: mcp-streamable-1.0` y autenticación por clave de API), la conexión y la referencia de conexión. **Espera 2-5 minutos** antes de usarlo.

### 3.4 Agente
Crea el agente con el **harness nuevo** desde el portal o con el MCP de Copilot Studio (`manage_agents create`) usando [`agent/agent-definition.template.json`](agent/agent-definition.template.json):
- Instrucciones: [`agent/instrucciones.md`](agent/instrucciones.md)
- Skills: [`agent/skills/`](agent/skills)
- Herramienta: el conector MCP del paso anterior (`McpTool`, `operationId: InvokeMCP`).

### 3.5 Evaluaciones
[`agent/evaluaciones.json`](agent/evaluaciones.json): 10 casos (*compareMeaning*, 70) sobre confirmaciones, límites, inyección y alcance. Requiere una conexión **Microsoft Copilot Studio** en el entorno.

### 3.6 Pruebas del servidor
```powershell
cd backend; npm ci; npm test   # lógica de negocio y validaciones
```

---

## 4. Lecciones aprendidas

| Problema | Causa | Solución |
|---|---|---|
| Salían 2-4 cajas por respuesta | Cada llamada a herramienta pinta su panel y el agente encadenaba varias | Una herramienta = una vista completa (búsqueda por nombre incluida, pestañas en el panel) + instrucción «una herramienta por turno, sin texto» |
| Caja y luego texto | El modelo resumía el panel | «El panel ES la respuesta»; las skills funcionan **en dos tiempos**: panel → botón → solo texto |
| Los botones no continuaban la conversación | `callServerTool` actualiza en el sitio | Botones de navegación con `app.sendMessage` (`ui/message`); escrituras con `callServerTool` y confirmación en el panel |
| Herramientas nuevas invisibles para el agente | Copilot Studio **cachea la lista de herramientas por conector** y no vuelve a llamar a `tools/list` | Crear un conector nuevo al cambiar el catálogo |
| Herramienta ignorada | Esquema con `const` (`z.literal(true)`) | Usar `boolean` y validar `true` en el servidor |
| «The agent could not be read or validated» al enlazar el conector | Propagación del conector recién creado | Esperar unos minutos |
| Evaluaciones de turnos con panel | Sin texto que comparar | Evaluar en el agente los comportamientos con texto; verificar paneles con logs `mcp_methods` |
| Tildes rotas en Oracle | SQL*Plus sin UTF-8 | `NLS_LANG=AMERICAN_AMERICA.AL32UTF8` y `NLS_LENGTH_SEMANTICS=CHAR` |
| Fallo al crear la IP pública | Característica de red no registrada en la suscripción | `az feature register --namespace Microsoft.Network --name AllowBringYourOwnPublicIpAddress` |
| Certificado HTTPS no se emitía | NSG de la **subred** bloqueaba el 80 | Abrir 80/443 también en el NSG de la subred |

MCP Apps se muestra en el chat de prueba de Copilot Studio y en Microsoft Copilot; **no** en Teams ni en el web chat.

---

## 5. Coste y seguridad
- VM pequeña (2 vCPU / 4 GB) con apagado automático; Oracle Database Free es gratuito.
- Las escrituras requieren confirmación del usuario y `confirmado=true`; el servidor lo vuelve a comprobar. Cada escritura deja una nota con autor y fecha.
- La conexión del conector usa la clave del *maker*: el autor auditado es el agente, no el usuario final. En un piloto real, usar **OAuth con Entra ID** para actuar con la identidad de cada persona.

## 6. De demo a piloto
- Desplegar el servidor MCP en la red del cliente (o en su Azure con conectividad privada) contra su Oracle, con un usuario de solo lectura sobre vistas acordadas.
- Autenticación Entra ID por usuario.
- Publicar en Teams / Microsoft 365 Copilot y reutilizar el mismo servidor MCP desde otros clientes MCP.
