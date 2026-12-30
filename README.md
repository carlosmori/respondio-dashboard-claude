# Panel de respond.io para hacer con Claude

Un panel que corre en tu computadora y contesta tres preguntas sobre tus chats de respond.io:

1. **¿A quién no le contesté?** Quién espera, qué escribió y cuánto te queda para escribirle por WhatsApp sin plantilla. También los que tu agente de IA derivó a una persona y nadie siguió.
2. **¿Cuánto tardamos y quién atiende?** La demora típica, los que esperaron de más, a qué hora pasa y qué hizo cada persona.
3. **¿Dónde se traba la gente?** En qué etapa hay más contactos sin un mensaje hace días.

El panel solo lee: no manda mensajes ni cambia nada en tu cuenta. Los [recordatorios de turnos](#recordatorios-de-turnos) son un módulo aparte, apagado hasta que lo actives.

![El panel con datos inventados](docs/panel.png)

## Instalarlo

Necesitás [Node.js](https://nodejs.org) 20 o más nuevo, [Claude Code](https://claude.com/claude-code) y una cuenta de respond.io.

### Con Claude

Abrí Claude Code y pegá esto:

```text
Descargá https://github.com/carlosmori/respondio-dashboard-claude, entrá a la carpeta, leé el CLAUDE.md y guiame para instalarlo. Primero mostrame el panel con datos inventados.
```

### A mano

```bash
git clone https://github.com/carlosmori/respondio-dashboard-claude.git
cd respondio-dashboard-claude
npm run demo
```

No hay nada más que instalar. `npm run demo` abre el panel con un negocio inventado, sin cuenta ni llave.

## Conectar tu cuenta

### 1. Creá la llave

En respond.io, en español:

**Configuración → Integraciones → Explorar → Herramientas para desarrolladores → API de desarrollador → Gestionar → Añadir token de acceso**

En inglés: Settings → Integrations → Developer API → Add Access Token. "Token de acceso" es el nombre que le da respond.io a la llave. Copiala.

La API viene [desde el plan Growth](https://respond.io/help/integrations/developer-api). La prueba gratis de 7 días [incluye las funciones de Growth](https://respond.io/pricing), salvo las difusiones.

### 2. Pegala en un solo lugar

```bash
npm run llave
```

Pegás la llave y apretás Enter. No se ve mientras la escribís. El programa la prueba y la guarda en el archivo `.env`, que git ignora.

**No la pegues en el chat de Claude**, ni en un mensaje, ni en una captura: quien la tiene puede leer y escribir en tu cuenta. Si se te escapó, borrala en respond.io y creá otra.

### 3. Abrí el panel

```bash
npm start
```

Se abre en `http://localhost:4321`. La primera lectura puede tardar alrededor de un minuto si tenés muchos chats. Para cerrarlo: `Ctrl + C`.

## Las dos formas de conectar Claude

| | Conector de respond.io | Este panel |
|---|---|---|
| Cómo entra | Iniciás sesión en respond.io | Con la llave, guardada en tu computadora |
| Para qué sirve | Pedirle cosas a Claude en el chat | Ver los números siempre igual, sin pedirlos |
| Qué puede hacer | Lo mismo que tu usuario, también mandar mensajes | Solo leer |
| Quién ve los datos | Claude lee lo que le pedís | Van de respond.io a tu computadora. No pasan por Claude |

Son independientes: podés usar uno, el otro o los dos.

**Para sumar el conector:** en Claude, abrí los conectores, buscá respond.io e iniciá sesión. Si usás Claude Code en la terminal:

```bash
claude mcp add --transport http respondio https://mcp.respond.io/mcp
```

Después, dentro de Claude Code, escribí `/mcp` e iniciá sesión. Más detalles en la [guía oficial](https://respond.io/help/integrations/model-context-protocol-mcp).

## Hacelo tuyo

Abrí Claude Code en la carpeta y pedile lo que quieras cambiar:

```text
Poné el nombre de mi negocio y mis etapas en orden: Nuevo, Presupuesto, Seña, Cliente. "Cliente" es la etapa final.
```

```text
Usá los colores de mi marca: #0F766E.
```

```text
Agregá una tarjeta con los chats que esperan y no tienen a nadie asignado.
```

Los ajustes comunes están en `config.json`:

| Ajuste | Qué hace |
|---|---|
| `negocio` | El nombre que se ve arriba |
| `etapas` | Tus etapas, en orden y escritas igual que en respond.io |
| `etapasFinales` | Las que no cuentan como traba, por ejemplo "Cliente" |
| `minutosObjetivo` | Desde cuándo una espera es larga |
| `diasSinMovimiento` | Desde cuándo un contacto está quieto |
| `respuestasQueCuentan` | `user` es tu equipo; `ai_agent`, el agente de IA; `echo`, lo escrito desde el celular. Se pueden sumar `api`, `workflow` y `broadcast` |
| `maxConversaciones` | Cuántos chats lee. Más chats, más espera |
| `maxContactos` | Cuántos contactos trae |
| `zonaHoraria` | `null` usa la de tu computadora |
| `puerto` | Dónde se abre |

## Recordatorios de turnos

Aparte del panel, este repositorio trae un módulo que avisa los turnos de mañana por WhatsApp: los lee de Calendly, los anota en una lista de Notion y manda una plantilla con respond.io.

```bash
npm run recordatorios demo
```

Lo muestra con datos inventados. No manda nada hasta que vos lo actives. La guía está en [docs/RECORDATORIOS.md](docs/RECORDATORIOS.md).

## Lo que la API no permite

La [API de respond.io](https://developers.respond.io/docs/api) no entrega los Reportes. Por eso el panel no muestra algunos números, y en su lugar pone otros que sí se pueden calcular:

| Lo que falta | Lo que ves |
|---|---|
| La "primera respuesta" de Reportes | La demora de cada respuesta, calculada con los mensajes. Puede no coincidir con Reportes |
| Cuánto tiempo lleva alguien en una etapa | Cuántos contactos de esa etapa no tienen mensajes hace días |
| El paso de una etapa a otra y la conversión | Cuántos contactos hay hoy en cada etapa |
| El orden de tus etapas | Lo escribís en `config.json` |
| Tiempo de resolución | Nada: la API no dice cuándo se abrió ni se cerró cada conversación |

Para esos números, exportá los Reportes en CSV y dáselos a Claude.

Dos cosas más para saber:

- Los mensajes no traen la hora en un campo propio. Se saca de su número de identificación, que es la hora exacta en los datos que probamos, pero respond.io no lo garantiza por escrito.
- El límite es de [5 pedidos por segundo](https://developers.respond.io/). El panel lo respeta y lee hasta 300 chats, los abiertos primero. Si quedaron chats afuera, lo dice abajo.

## Tus datos

- El panel escucha solo en tu computadora. Nadie más en tu red puede abrirlo.
- La llave nunca llega al navegador ni a los registros.
- Los chats quedan en la memoria mientras el panel está abierto. No se guardan en el disco.
- No hay estadísticas de uso ni servicios de terceros.
- El panel no le manda tus chats a Claude. Si le pegás una captura o le pedís que los lea, ahí sí los ve.

## Si algo falla

| Qué pasa | Qué hacer |
|---|---|
| "No aceptó la llave" | Creá otra y corré `npm run llave` |
| "La llave no tiene permiso" | Revisá que tu plan sea Growth o superior, o que la prueba siga activa |
| Alguien figura esperando y ya está resuelto | Cerrá la conversación en respond.io y tocá Actualizar |
| `node: command not found` | Instalá Node.js y abrí la terminal de nuevo |

## Para quien programa

Node sin dependencias. `src/respondio.mjs` habla con la API, `src/metricas.mjs` hace las cuentas y `publico/` dibuja. Las pruebas corren con `npm test`.

Licencia [MIT](LICENSE). Proyecto independiente, sin relación oficial con respond.io ni con Anthropic.
