# Recordatorios de turnos por WhatsApp

Todos los días, a la hora que elijas:

1. Lee en **Calendly** quién reservó y quién canceló.
2. Lo anota en **Notion**, en una lista con una fila por persona: nombre, WhatsApp, próximo turno, etapa y notas. Es tu mini CRM.
3. Lee en **respond.io** qué contestaron los que ya recibieron el aviso, y anota "Confirmó" o "Quiere cambiar".
4. A los que tienen turno mañana les manda una plantilla de WhatsApp.

Si un turno te lo piden por teléfono, agregás la fila en Notion y también recibe el aviso.

## Verlo ahora

```bash
npm run recordatorios demo
```

Usa datos inventados y no sale nada a internet.

## Qué hace falta

| | Para qué | Costo |
|---|---|---|
| respond.io | Mandar el WhatsApp | Plan Growth y saldo de WhatsApp. En la prueba gratis llegás hasta el ensayo, porque [no se puede cargar saldo](https://respond.io/help/organization-settings/whatsapp-fees) |
| Notion | La lista | Gratis. Un espacio nuevo de una sola persona tiene [5.000 bloques](https://developers.notion.com/reference/workspace-block-limits), y cada cliente ocupa uno. Si sumás a otra persona al espacio, baja a 1.000 |
| Calendly | Las reservas | Gratis, con [un tipo de evento](https://calendly.com/pricing). Es opcional |
| GitHub | El reloj, para no dejar tu computadora prendida | Gratis para este uso |

Escribile solo a gente que te dio permiso.

## Instalarlo con Claude

Abrí Claude Code y pegá esto:

```text
Descargá https://github.com/carlosmori/respondio-dashboard-claude, entrá a la carpeta y leé el CLAUDE.md y docs/RECORDATORIOS.md. Quiero los recordatorios de turnos. Guiame de a un paso y sin palabras técnicas.

Mi negocio: [QUÉ HACÉS]. Mi ciudad: [CIUDAD]. Quiero que salga a las [HORA].

Primero mostrame la demostración. Las llaves las cargo yo en el cartel, no me las pidas acá. No mandes ningún mensaje sin mostrarme antes el ensayo, y no actives el envío diario hasta que yo escriba ACTIVALO.
```

## Los pasos

### 1. La plantilla

En respond.io: **Configuración → Canales → tu WhatsApp → Plantillas**. Categoría **utilidad**, idioma español, nombre `recordatorio_turno`:

```text
Hola {{1}}, te recordamos tu turno de mañana a las {{2}}. ¿Nos confirmás?
```

Con dos botones de respuesta rápida: `Confirmo` y `Necesito cambiarlo`. Meta pide un ejemplo por cada hueco, como "Ana" y "14:00". Suele tardar hasta un día en aprobarla.

### 2. La pregunta en Calendly

En tu tipo de evento: **More options → Invitee form → Add new question**. Escribí `Tu WhatsApp, para mandarte el recordatorio`, marcala como **obligatoria** y elegí la respuesta **Phone number**. De ahí sale el teléfono. ([Guía de Calendly](https://calendly.com/help/how-to-add-or-remove-invitee-questions))

**Usá el evento que ya tenés.** El plan gratis permite uno solo activo: si creás otro, Calendly apaga el anterior sin avisar (comprobado el 30/12/2026).

### 3. Las tres llaves

| Llave | Dónde se crea |
|---|---|
| Calendly | [Developer → Personal access tokens](https://calendly.com/app/developer?tab=personal_access_tokens). Permisos: `users:read` y `scheduled_events:read` ([guía](https://developer.calendly.com/docs/authentication/how-to-authenticate-with-personal-access-tokens)) |
| Notion | [app.notion.com/developers/connections](https://app.notion.com/developers/connections) → New connection → API token. Después, en **Content access**, elegí una sola página: ahí va a crear la lista ([guía](https://developers.notion.com/guides/connections-and-tokens/internal-connections)) |
| respond.io | Configuración → Integraciones → API de desarrollador → Añadir token de acceso |

```bash
npm run recordatorios llaves
```

Pide una por una, sin mostrarlas, las prueba y las guarda en `.env`. No las pegues en el chat de Claude.

### 4. La lista en Notion

```bash
npm run recordatorios base
```

Crea la tabla, un calendario y un tablero por estado. Podés sumar columnas y vistas. Si le cambiás el nombre a una que usa el programa, frena y te avisa.

### 5. Probar

```bash
npm run recordatorios anotar
npm run recordatorios ver
```

El primero pasa los turnos a Notion. El segundo muestra a quién le escribiría, sin mandar nada.

Para el primer envío de verdad, poné tu número en `recordatorios.json`, reservate un turno para mañana y corré `npm run recordatorios enviar`:

```json
"soloEstosTelefonos": ["+5491155550101"]
```

### 6. El reloj

Va en un repositorio **privado** tuyo, porque adentro están los ajustes de tu negocio. Pedile a Claude que lo suba, o a mano:

```bash
git remote rename origin original
gh repo create recordatorios-de-mi-negocio --private --source . --remote origin
npm run recordatorios reloj
git add -A && git commit -m "Recordatorios" && git push -u origin main
gh repo set-default "$(git remote get-url origin)"
gh secret set -f .env
```

En la pestaña **Actions** de tu repositorio podés correr un ensayo. Para que mande todos los días, vaciá `soloEstosTelefonos` y creá la variable `ENVIO_ACTIVADO` con el valor `si`. Para frenarlo, borrala.

## Los frenos

- **Ensayo por defecto.** Sin la variable `ENVIO_ACTIVADO`, el reloj no manda ni anota nada.
- **Máximo por día.** 20, hasta que lo cambies.
- **No repite.** Primero anota y después manda. Si algo se corta en el medio, es preferible un aviso de menos que uno repetido.
- **Saltea y avisa** a quien le falta el nombre, la hora o un WhatsApp completo.
- **Frena ante un error**, para no repetirlo con el resto.
- **Hora del negocio.** Todo se calcula con `zonaHoraria`, también el reloj.
- **No pisa tus datos.** Si ya existe el contacto en respond.io, no lo cambia. La columna Notas es tuya: el programa no la lee.

## Los ajustes

En `recordatorios.json`:

| Ajuste | Qué hace |
|---|---|
| `zonaHoraria` | La de tu negocio, como `America/Argentina/Buenos_Aires` |
| `hora` | A qué hora sale. Conviene un minuto raro, como 9:07: en punto [GitHub se demora más](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule). Si la cambiás, corré `reloj` de nuevo y subilo |
| `maximoPorDia` | Cuántos avisos por día como mucho |
| `soloEstosTelefonos` | Lista de prueba. Vacía, le escribe a todos |
| `plantilla`, `idioma` | Los de respond.io, escritos igual |
| `canalId` | Cuál WhatsApp usar, si tenés más de uno |
| `respuestas` | El texto de tus botones |
| `calendly.pregunta` | Una palabra de la pregunta donde dejan el teléfono |
| `calendly.soloEventos` | Los eventos que cuentan como turno. Vacío, todos |
| `calendly` | Con `null` no usa Calendly: cargás los turnos en Notion |

## Lo que conviene saber

- Avisa el día anterior. Quien reserva después de la hora del reloj para el día siguiente no recibe aviso.
- Hay una fila por teléfono. Si una persona reserva para dos hijos con el mismo número, se anota el turno más cercano y sale un solo aviso.
- "Enviado" quiere decir que respond.io lo aceptó. A los pocos segundos y en la corrida siguiente se fija si WhatsApp lo rechazó, y anota "No le llegó".
- Las respuestas se leen una vez por día. Si alguien quiere cambiar el turno, el mensaje ya está en tu bandeja de respond.io.
- El reloj de GitHub puede salir unos minutos tarde.
- La llave de Calendly deja de andar si cambiás tu correo o tu contraseña de ahí.
- El conector de Claude (MCP) sirve para pedirle cosas en el chat, no para el envío diario: necesita que inicies sesión.

## Si algo falla

| Qué dice | Qué hacer |
|---|---|
| "No aceptó la llave" | `npm run recordatorios llaves notion`, o la que sea, y subila de nuevo a GitHub |
| "La conexión de Notion no ve ninguna página" | En Notion, abrí la página, tres puntitos, Conexiones, y sumá la tuya |
| "Todavía no está aprobada" | Esperá a Meta, o mirá en respond.io por qué la rechazó |
| "Le falta un WhatsApp completo" | Corregilo en Notion con el código de país: `+54 9 11 …` |
| "No se sabe si salió" | Miralo en respond.io antes de volver a escribirle |
