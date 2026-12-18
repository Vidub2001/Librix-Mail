<div align="center">

<img src="docs/img/icon.png" width="104" height="104" alt="">

# Librix Mail

**Todas tus cuentas de correo en una sola bandeja de entrada, con calendario y contactos.**<br>
Cliente de correo libre para Linux y Windows, escrito en Rust con Tauri.

*Vortex Mail ahora se llama Librix Mail.*

[![Release](https://img.shields.io/github/v/release/Vidub2001/Librix-Mail?color=1976d2)](https://github.com/Vidub2001/Librix-Mail/releases/latest)
[![License: GPL-3.0-or-later](https://img.shields.io/badge/license-GPL--3.0--or--later-3cc48a)](LICENSE)
![Linux | Windows](https://img.shields.io/badge/platform-Linux%20%7C%20Windows-0b2545)
![Rust | Tauri 2](https://img.shields.io/badge/Rust-Tauri%202-ef5a5f)

[**Descargar**](https://github.com/Vidub2001/Librix-Mail/releases/latest) · [Sitio web](https://librixmail.fr/es/) · [Preguntas frecuentes](https://librixmail.fr/es/faq.html) · [Guías](https://librixmail.fr/es/guides/) · [Compilación](docs/COMPILATION.es.md) · [Modelo de amenazas](docs/MODELE-MENACE.es.md)

[Français](README.fr.md) · [English](README.md) · **Español**

<br>

<picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/hero-dark.webp"><img src="docs/img/hero-light.webp" alt="Librix Mail: bandeja de entrada unificada con un mensaje abierto" width="100%"></picture>

</div>

## Por qué Librix Mail

- **Una bandeja para todas tus cuentas.** Gmail, Outlook.com, cuentas personales de O365 y cualquier servidor IMAP, unificadas o lado a lado.
- **Archivar entre cuentas.** Arrastra un mensaje de una cuenta a una carpeta de otra, o deja que lo hagan las reglas. Los movimientos quedan registrados: no se pierde ni se duplica nada si la red se corta.
- **Calendario y contactos.** Google, Outlook.com, CalDAV y CardDAV, además de calendarios y libretas «En este equipo». Responde a las invitaciones desde el mensaje.
- **Privado por diseño.** Ningún servidor de Librix Mail, sin publicidad ni telemetría. Los mensajes se muestran sin scripts, las imágenes remotas esperan tu permiso y la caché local está cifrada.
- **S/MIME.** Firma y cifra tus mensajes, comprueba las firmas que recibes.
- **Se adapta a tu forma de trabajar.** Sin conexión, reglas, recordatorios, búsqueda precisa, versión portátil para Windows e interfaz en francés, inglés y español.

<table>
<tr>
<td width="33%" align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/agenda-dark.webp"><img src="docs/img/agenda-light.webp" alt="Calendario semanal con citas de varias cuentas"></picture><br><sub>Calendario</sub></td>
<td width="33%" align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/fiche-dark.webp"><img src="docs/img/fiche-light.webp" alt="Detalle de una cita en el calendario"></picture><br><sub>Invitaciones</sub></td>
<td width="33%" align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/redaction-dark.webp"><img src="docs/img/redaction-light.webp" alt="Ventana de redacción"></picture><br><sub>Redacción</sub></td>
</tr>
</table>

## Descargar

Las versiones se compilan a partir de este repositorio con GitHub Actions. Cada una incluye `SHA256SUMS` para comprobar los archivos.

| Sistema | Archivo |
|---|---|
| Ubuntu, Debian | paquete `.deb` |
| Cualquier distribución Linux | `AppImage` |
| Cualquier distribución Linux, en entorno aislado | `.flatpak` (pronto en Flathub) |
| Ubuntu y distribuciones con snapd | Snap Store: `sudo snap install librixmail` |
| Windows 10 y 11 | instalador `.exe` |
| Windows, sin instalación | versión portátil `.zip` |

Los archivos de Windows aún no están firmados: Windows puede mostrar un aviso en la primera instalación.

Flatpak: `flatpak install --user ./Librix.Mail_x86_64.flatpak`. Snap: después conecta el llavero,
`sudo snap connect librixmail:password-manager-service`.
Los datos del Flatpak y del Snap están separados de los del `.deb`: para cambiar, exporta una copia de seguridad
(Ajustes › Copia de seguridad) e impórtala en la nueva instalación.

> **Estado:** versión 0.8.1, usada a diario por su autor. Se agradecen los comentarios y los avisos de errores.

## Funciones

<details>
<summary><strong>Todas las funciones</strong></summary>

**Correo**
- Cuentas IMAP/SMTP: SSL/TLS o STARTTLS; contraseña o inicio de sesión OAuth2 (Outlook.com, cuentas
  personales de O365, Gmail).
- Carpetas unificadas (Bandeja de entrada, Enviados, Borradores…) o cuentas separadas, en el orden
  que elijas; gestión completa de carpetas (crear, renombrar, mover, eliminar, vaciar).
- **Conversaciones**: mensajes de una misma conversación agrupados en la lista (tus respuestas
  incluidas), desplegables y mostrados bajo el asunto en el panel de lectura; sin agrupar si se
  prefiere, en todas partes o por carpeta.
- Lectura: HTML aislado y sin scripts, imágenes remotas bloqueadas por defecto (siempre mostradas para un remitente de confianza autenticado), adjuntos (abrir,
  guardar), invitaciones de calendario añadidas,
  actualizadas o retiradas (cancelación) con un clic; respuesta al organizador (Aceptar, Quizás,
  Rechazar), enviada o no, a elección.
- Firmas S/MIME recibidas comprobadas: firmante de confianza, dirección del remitente, mensaje
  modificado tras la firma señalado; detalles del certificado. Autoridades del sistema reservadas
  al correo, o colocadas en la carpeta `smime/autorites` de la configuración.
- Mensajes firmados con S/MIME: certificado por cuenta importado de un archivo .p12 (clave
  guardada en el llavero), botón «Firmar» al redactar, firma predeterminada opcional.
- Mensajes cifrados con S/MIME: leídos con ese mismo certificado, descifrados en memoria (nada
  sin cifrar en el disco); enviados cifrados con el botón «Cifrar», gracias a los certificados de
  los corresponsales guardados de sus mensajes firmados; AES-256-GCM para los corresponsales que
  lo leen, AES-CBC si no.
- Redacción: HTML o texto sin formato (formato predeterminado configurable), hasta cinco firmas por cuenta (con formato y en texto simple),
  plantillas de mensajes, **deshacer el envío** y **envío programado**, responder y reenviar, adjuntos con arrastrar y soltar, borradores guardados automáticamente,
  sugerencias de destinatarios, **aviso de adjunto olvidado**.
- Atajos de teclado (responder, reenviar, leído, marca de seguimiento, archivar, mensaje
  siguiente…), mostrados con la tecla «?» o F1; F1 abre también la ayuda en el
  calendario, los contactos y la ventana de redacción.
- **Paleta de comandos** (Ctrl+K): se escriben unas letras, se elige un comando y este se ejecuta
  sobre el mensaje actual; cada comando recuerda su atajo, y un comando que no se puede aplicar en
  ese momento sigue en la lista con el motivo.
- **Todo con el teclado**: F6 pasa de una zona de la ventana a otra, L de un enlace a otro en el
  mensaje abierto (su dirección real se muestra antes de abrirlo), y cada elemento tiene su menú
  contextual: mensajes, carpetas, contactos, citas, adjuntos.
- **Accesibilidad**: contraste de los textos medido en los tres temas, en claro y en oscuro; se
  respetan los modos de más contraste y de contraste alto del sistema; se sigue el tamaño de texto
  del sistema; ninguna información depende solo del color.
- **Etiquetas**: las cinco de Thunderbird (Importante, Trabajo, Personal, Por hacer, Más tarde) y
  las suyas (nombre, color), guardadas como palabras clave IMAP en el servidor, así que Thunderbird
  también las ve; en la lista y el panel de lectura, búsqueda con `label:`, reglas, teclas 1 a 9.
- **Recordármelo más tarde**: el mensaje se aparta en una carpeta «Más tarde» del servidor y
  vuelve a la bandeja de entrada, sin leer, a la hora elegida.
- **Acuses de lectura** (RFC 8098): se piden al redactar; las solicitudes recibidas se responden
  con confirmación (por defecto), siempre o nunca.
- **Impresión** de un mensaje (Ctrl+P), con su encabezado (remitente, destinatarios, fecha,
  adjuntos).
- **Darse de baja** de las listas de correo: en un clic (RFC 8058), por correo o desde la página de
  la lista, solo para un remitente autenticado.
- **Vista previa de los adjuntos**: imágenes y PDF mostrados en una ventana aparte, sin scripts ni
  acceso a la red.
- **Seguimientos**: «Avisarme si no hay respuesta» en un mensaje enviado; al vencer, una
  notificación y la carpeta «Pendientes de seguimiento».
- **Carpetas de búsqueda**: una búsqueda guardada aparece en el panel de carpetas y se vuelve a
  lanzar con un clic.
- **Respuesta de ausencia**: escrita en el servidor (Sieve, u Outlook.com mediante su API), que
  responde aunque Librix Mail esté cerrado; para un servidor sin contestador, Librix Mail responde
  por sí mismo mientras está abierto, una vez por remitente y solo a sus corresponsales.
- Mover y eliminar entre cuentas, con diario: un movimiento interrumpido (corte de red, aplicación
  cerrada) se reanuda en el siguiente inicio, sin duplicados ni pérdidas. Clic derecho › «Mover»:
  carpetas recientes, búsqueda entre las carpetas de todas las cuentas o una carpeta nueva en la
  cuenta elegida.
- Importación y exportación de mensajes: un mensaje en `.eml`, una carpeta en `.mbox` (Descargas); importación de `.eml` y `.mbox` (incluidos los exportados por otros programas de correo) en la carpeta elegida.
- Importación y exportación de calendarios (`.ics`) y libretas de direcciones (`.vcf`), sin duplicados al importar dos veces.
- Búsqueda en todas las carpetas de todas las cuentas, incluido el contenido de los mensajes, con criterios: `from:`, `to:`, `subject:`, `before:2026-11-16`, `after:`, `is:unread`, `is:flagged`, `has:attachment`, `"frase exacta"`, `-palabra` para excluir. El contenido de los mensajes guardados en el ordenador se indexa en la caché cifrada; los resultados llegan por páginas, sin límite.
- **Carpetas grandes**: la lista solo dibuja lo que se ve; una carpeta de decenas de miles de
  mensajes se abre y se desplaza al instante, con una regla de años para ir a un año. La
  selección, Ctrl+A y el movimiento de muchos mensajes funcionan en toda la carpeta.
- **Correo no deseado**: «Marcar como correo no deseado» y «No es correo no deseado» (Mayús+J),
  con «Deshacer». Un filtro local aprende de sus avisos (o de sus carpetas, si lo pide), sin IA
  ni petición a terceros, y clasifica el correo no deseado nuevo después de 20 avisos en cada
  sentido; nunca un contacto, una dirección a la que ha escrito ni un mensaje con firma
  verificada. Sus reglas se aplican antes.
- **Emojis** en la redacción: selector (Ctrl+Mayús+E) con búsqueda, recientes y tono de piel;
  `:)`, `<3` o `lol` escritos en el cuerpo se convierten en emojis.
- Correo nuevo en tiempo real (IMAP IDLE) y notificaciones de escritorio; sincronización automática
  configurable, incremental en servidores CONDSTORE / QRESYNC (rápida en carpetas grandes).
- **Reglas**: condiciones (remitente, destinatarios, asunto, inicio del mensaje, tiene adjunto) y
  acciones (mover a una carpeta de cualquier cuenta, marcar como leído, marcar con indicador,
  eliminar); se aplican al correo nuevo o a petición; se pueden crear directamente desde un mensaje
  (clic derecho).
- **Segundo plano**: al cerrar la ventana, Librix Mail sigue en el área de notificación (ajustable
  en Ajustes › General); el correo, las reglas y los recordatorios siguen funcionando. Las
  notificaciones de correo nuevo llegan después de las reglas (ninguna para un mensaje que
  eliminan), dos reglas que se devuelven un mensaje ya no lo hacen circular, y los recordatorios
  perdidos con la aplicación cerrada se resumen al iniciar.
- **Notificaciones de escritorio** (Linux y Windows): una por cuenta, que suma los mensajes
  nuevos. Un clic abre la ventana en lo que anuncia: el mensaje si es uno solo, la bandeja de
  entrada de la cuenta si son varios, el calendario en el día de la cita para un recordatorio o
  una invitación. La notificación desaparece sola cuando sus mensajes se leen, se eliminan o se
  mueven, en Librix Mail o en otro lugar. El modo «no molestar» es el del sistema: Librix Mail no
  emite ningún sonido por sí mismo.
- Sin conexión: caché local completa; las acciones se ponen en cola y se repiten cuando vuelve la
  red. La descarga del contenido de los mensajes se ajusta cuenta por cuenta.
- Aviso de nueva versión, como mucho una vez al día (desactivable en Ajustes › General), o
  búsqueda a petición en Ajustes › Acerca de.

**Calendario y contactos**
- Gmail (OAuth2 de Google, CalDAV/CardDAV), Outlook.com, Mailo/Netcourrier y cualquier servidor
  CalDAV/CardDAV; además, calendarios y libretas de direcciones locales «En este equipo».
- Vistas de semana, mes y año; colores por calendario; números de semana (ISO 8601, semana que
  contiene el 1 de enero o primera semana completa); primer día de la semana y escala de la
  cuadrícula configurables; vista de semana en jornada laboral (de 8 h a 20 h) o día completo.
- **Citas movidas con el ratón** en las vistas de semana y mes, con la misma duración; para una
  serie, solo esa repetición o toda la serie.
- Eventos: repetición (incluidas reglas personalizadas: días de la semana, intervalo, día del mes,
  fin), **recordatorios** (notificaciones de escritorio, sincronizados con los servidores).
- **Tareas** (CalDAV): alta rápida, casilla para completar, vencimiento, prioridad, notas, elección
  de la lista.
- **Calendario de la semana** junto a los mensajes, en una columna: el mes con los números de
  semana, las citas de la semana y las tareas pendientes; se muestra u oculta desde la barra de
  acciones.
- Contactos por cuenta, con nombre y apellidos (orden de visualización configurable): libretas y
  grupos a la izquierda, la ficha abierta a su lado, todos los contactos en una cuadrícula ordenada
  por letra a la derecha.
- **Grupos de contactos**: elegidos en «Para», «CC» o «CCO», se sustituyen por las direcciones de
  sus miembros; sincronizados por CardDAV, o guardados en este equipo.

**Ajustes**
- Idioma de la interfaz y de los mensajes de error (francés, inglés, español), tres temas (Clásico,
  Grafito, Bruma), cada uno claro, oscuro o según el sistema, formatos de fecha y hora, disposición del panel de lectura (a la
  derecha, abajo, oculto).
- **Copia de seguridad** cifrada de toda la configuración (cuentas, contraseñas, ajustes, reglas,
  calendarios y contactos locales) para instalar Librix Mail en otro equipo.
- **Modo portátil** para Windows: todos los datos junto al ejecutable, protegidos por una
  contraseña maestra.

**Seguridad**
- Ninguna contraseña ni token se escribe en un archivo sin cifrar: todo se guarda en el llavero del
  sistema (GNOME Keyring / Secret Service en Linux, almacén de credenciales de Windows), o en
  el almacén cifrado en modo portátil.
- Copias de seguridad cifradas (PBKDF2-HMAC-SHA256, ChaCha20, HMAC).
- Controles automáticos antes de cada fusión (`make audit`): dependencias (cargo-deny, npm audit),
  reglas Semgrep surgidas de las revisiones, Clippy estricto con las reglas del proyecto, formato,
  pruebas (con recorridos de la interfaz en Chromium) y un corpus de correos trampa; fuzzing de los analizadores (MIME, IMAP, HTML,
  iCalendar, respuestas de red…). Véanse el [modelo de amenazas](docs/MODELE-MENACE.es.md), los
  [controles](docs/AUDIT.es.md) y el [fuzzing](fuzz/README.es.md).

</details>

## Primeros pasos

Requisitos: Rust (estable), Node.js 18+ y las dependencias de sistema de Tauri 2 para su plataforma
(WebKitGTK en Linux, WebView2 en Windows).

```bash
git clone https://github.com/Vidub2001/Librix-Mail.git librixmail
cd librixmail
npm install
npm run tauri dev
```

La primera ejecución compila todas las dependencias de Rust (unos minutos); las siguientes son
rápidas.

Para trabajar solo en la interfaz, sin Rust, con recarga instantánea en el navegador:

```bash
npm run dev
# después abrir http://localhost:1420 (una maqueta en JavaScript sustituye al backend)
```

Pruebas y controles:

```bash
cargo test --workspace   # Rust: lógica principal, IMAP contra un servidor simulado, aplicación
npm test                 # interfaz: calendario, enlaces, reglas, recordatorios
make ui-test             # recorridos de la interfaz en Chromium (npx playwright install chromium)
make audit               # todos los controles (véase docs/AUDIT.es.md)
```

La compilación final, los instaladores, el ZIP portátil para Windows y la resolución de problemas
se describen en **[docs/COMPILATION.es.md](docs/COMPILATION.es.md)**.

## Añadir una cuenta

Ajustes (icono de engranaje) → Cuentas → «Agregar cuenta». Su nombre y su dirección bastan:
Librix Mail busca la configuración (proveedores conocidos, copia integrada de la base de proveedores
de Mozilla, DNS del dominio, archivo publicado por el dominio y, por último, nombres habituales
comprobados sin contraseña), muestra de dónde procede y prueba la cuenta antes de agregarla. No se
envía ninguna petición a un servicio de terceros, y los servidores fuera de su dominio se señalan.
«Editar a mano» abre el formulario completo, ya rellenado. Proton Mail pasa por Proton Mail Bridge:
su certificado, propio de su equipo, se lee, se confirma una vez y se exige en cada conexión. Tipos de conexión:

| Opción   | IMAP | SMTP | Funcionamiento |
|----------|------|------|----------------|
| SSL/TLS  | 993  | 465  | cifrado desde el inicio |
| STARTTLS | 143  | 587  | conexión sin cifrar que pasa a TLS |
| Auto     |      |      | SSL/TLS en los puertos 993/465, si no STARTTLS |
| Ninguno  | 143  | 25   | contraseña enviada sin cifrar, no recomendado |

«Probar la configuración» comprueba IMAP y SMTP sin guardar nada.

**OAuth2 (Gmail, Outlook.com):** Librix Mail no incluye credenciales de cliente OAuth.
Registre su propia aplicación (consola de Google Cloud para Gmail, portal de desarrolladores de
Outlook.com para Outlook.com) e introduzca su ID de cliente (y su secreto, en el caso de Google)
en la configuración de la cuenta; se guardan en el llavero y no se vuelven a mostrar.

## Ubicación de los datos

| | Linux | Windows |
|---|---|---|
| Cuentas (`accounts.json`, sin contraseñas) | `~/.config/fr.librixmail.app/` | `%APPDATA%\fr.librixmail.app\` |
| Caché de correo, calendario y contactos (`cache.sqlite`) | `~/.local/share/fr.librixmail.app/` | `%APPDATA%\fr.librixmail.app\` |
| Contraseñas y tokens | llavero, servicio `librixmail` | almacén de credenciales de Windows |
| Modo portátil | — | carpeta `data\` junto al ejecutable |
| Flatpak | `~/.var/app/fr.librixmail.Client/` (`config/` y `data/`, subcarpeta `fr.librixmail.app`) | — |
| Snap | `~/snap/librixmail/current/` (`.config/` y `.local/share/`, subcarpeta `fr.librixmail.app`) | — |

La caché puede borrarse sin riesgo: se reconstruye desde los servidores. Las instalaciones hechas
por versiones anteriores se recuperan automáticamente en el primer inicio.

## Estructura del proyecto

<details>
<summary><strong>Ver la estructura del proyecto</strong></summary>

```
crates/imap-lite/        cliente IMAP sin dependencias: protocolo, literales, UTF-7, IDLE, fechas
crates/mail-core/        lógica de negocio, sin interfaz (probada por separado)
  src/model.rs           cuentas, carpetas, mensajes
  src/backend.rs         trait MailBackend (implementado por la demo y por el router IMAP)
  src/ops.rs             movimientos dentro de una cuenta y entre cuentas + diario
  src/compose.rs         construcción de mensajes (MIME, adjuntos, imágenes integradas)
  tests/                 pruebas de movimientos
src-tauri/               capa Tauri (Rust)
  src/router.rs          cuentas IMAP detrás de MailBackend, sincronización, búsqueda
  src/transport.rs       TCP, SSL/TLS, STARTTLS, autenticación IMAP y SMTP, envío
  src/cache.rs           caché SQLite (carpetas, cabeceras, cuerpos, calendarios, contactos)
  src/journal.rs         acciones sin conexión y movimientos pendientes
  src/idle.rs            correo nuevo en tiempo real (IMAP IDLE)
  src/tray.rs            área de notificación
  src/diag.rs            registro de diagnóstico (mensajes saneados)
  src/oauth.rs           OAuth2 de Outlook.com (correo)
  src/o365.rs            calendario y contactos de Outlook.com
  src/endpoints.rs       direcciones técnicas de los servicios
  src/google.rs          OAuth2 de Google (correo, calendario y contactos de Gmail)
  src/dav.rs, pim.rs     CalDAV / CardDAV, sincronización de calendario y contactos
  src/pimfmt.rs          iCalendar y vCard
  src/secrets.rs         contraseñas y tokens en el llavero (o en el almacén portátil)
  src/crypto.rs          cifrado de las copias de seguridad
  src/backup.rs          exportación / importación de la configuración
  src/migrate.rs         recuperación de las instalaciones anteriores
  src/portable.rs        modo portátil (marcador portable.txt, carpeta data)
  src/windows.rs         creación de ventanas
  src/i18n.rs, locales/  idioma de los mensajes generados por el backend (macro tr!)
  src/commands.rs        comandos llamados desde la interfaz
src/                     interfaz React + Fluent UI
  App.tsx, Popup.tsx     ventana principal, ventanas de mensaje y de redacción
  api.ts                 llamadas al backend (o maqueta fuera de Tauri)
  i18n.ts, locales/      idiomas (el francés es el idioma de origen; en.ts y es.ts)
  general.ts, settings.ts  configuración
  rules.ts               reglas de correo
  calendar.ts, recurrence.ts, reminders.ts  calendario: ocurrencias, repetición, recordatorios
  components/            paneles, listas, redacción, calendario, contactos, configuración
docs/COMPILATION*.md     guía de compilación para Linux y Windows (francés, inglés, español)
docs/AUDIT*.md           controles (make audit); MODELE-MENACE*.md: modelo de amenazas
docs/CHARTE*.md          guía de la interfaz (temas, colores, disposición)
fuzz/, tests/            fuzzing, corpus de no regresión, pruebas de la interfaz
```

</details>

## Hoja de ruta

<details>
<summary><strong>Ya hecho</strong></summary>

- ~~Diario persistente de movimientos entre cuentas; búsqueda en todas las carpetas.~~
- ~~Notificaciones IDLE (correo nuevo en tiempo real).~~
- ~~Redacción y envío (SMTP), responder y reenviar.~~
- ~~Adjuntos: lista, abrir, guardar.~~
- ~~OAuth2 de Outlook.com.~~
- ~~Calendario y contactos (Gmail, Outlook.com, Mailo, CalDAV/CardDAV).~~
- ~~Copia de seguridad y restauración de la configuración; versión para Windows.~~
- ~~Ajustes generales, reglas, recordatorios, aviso de adjunto, interfaz en tres idiomas.~~
- ~~CONDSTORE / QRESYNC: sincronización incremental de carpetas grandes.~~
- ~~OAuth2 de Google para el correo de Gmail.~~
- ~~Mensajes de error traducidos al inglés y al español.~~
- ~~Versión portátil para Windows (datos junto al ejecutable, contraseña maestra).~~
- ~~Correcciones de la revisión de código de noviembre de 2026 (seguridad, protección de datos,
  zonas horarias del calendario), fuzzing, modelo de amenazas, reglas de código Rust.~~
- ~~Funcionamiento en segundo plano: área de notificación, reglas y notificaciones, recordatorios
  perdidos.~~
- ~~Continuación de la auditoría de noviembre de 2026: buzones grandes más rápidos, operaciones
  agrupadas y en segundo plano, agenda y contactos más ligeros, búsqueda en los servidores con
  límite de tiempo, sugerencias de direcciones a las que se ha escrito, refuerzos de seguridad.~~

</details>

Próximamente:
1. Cuentas profesionales y educativas de O365, si surge la necesidad (hoy: solo cuentas personales
   de Outlook.com / O365).
2. Actualización automática, si surge la necesidad (hoy: aviso de nueva versión, con enlace a su
   página).

## Limitaciones conocidas

- El inicio de sesión de Google usa su propia aplicación OAuth; mientras esa aplicación esté en
  modo «prueba» en Google, los tokens de Gmail caducan a los 7 días y aparece un aviso para
  reconectar con un clic.
- Los recordatorios, las reglas, los seguimientos y la respuesta de ausencia enviada por Librix
  Mail solo funcionan mientras Librix Mail está en marcha (ventana abierta o icono en el área de
  notificación).
- Un clic en una notificación solo se atiende mientras Librix Mail está en marcha. Una
  notificación cuyo mensaje se leyó en otro lugar solo se retira en la sincronización siguiente.
  En Linux, según el escritorio, el sistema puede señalar la ventana sin ponerla delante de las
  demás.
- En GNOME sin la extensión AppIndicator (activada por defecto en Ubuntu), el icono del área de
  notificación no aparece, pero cerrar la ventana la oculta igualmente: volver a abrir Librix Mail
  la muestra, o se puede desactivar el ajuste en Ajustes › General.
- Las pruebas automáticas de la interfaz cubren su lógica (calendario, enlaces, reglas,
  recordatorios), todavía no la visualización.

## Contribuir

Las incidencias y las contribuciones son bienvenidas. Todo texto de la interfaz, nuevo o
modificado, pasa por `t()` con sus entradas en `src/locales/en.ts` y `src/locales/es.ts`; los
textos generados por el backend en Rust pasan por `tr!` con sus entradas en
`src-tauri/src/locales/`.

## Desarrollo con IA

Librix Mail se desarrolla con una ayuda importante de la IA generativa: gran parte del código y de la documentación se escribe con Claude (Anthropic), y los commits correspondientes llevan la línea `Co-Authored-By: Claude`. El mantenedor decide qué se construye, divide el trabajo en lotes pequeños, revisa y prueba cada lote antes de fusionarlo, y responde del resultado. Cada cambio pasa por los mismos controles automáticos (`make audit`: pruebas, Clippy, Semgrep, auditoría de dependencias) y los analizadores se someten a fuzzing; el [modelo de amenazas](docs/MODELE-MENACE.es.md) y los [controles](docs/AUDIT.es.md) son públicos.

## Descargas y firma

Las versiones se compilan a partir de este repositorio con GitHub Actions y se publican en la página de versiones (Releases), con la huella SHA-256 de cada archivo (`SHA256SUMS`), firmada con la clave GPG «Librix Mail (versions)» ([`docs/cle-versions.asc`](docs/cle-versions.asc), huella `3AA4 3687 38D2 5560 D38F  FA8C AECA 22C8 CA23 A542`): `gpg --verify SHA256SUMS.asc SHA256SUMS`. Los archivos de Windows aún no están firmados. Cuando se acepte la solicitud a SignPath Foundation: free code signing provided by [SignPath.io](https://about.signpath.io/), certificate by [SignPath Foundation](https://signpath.org/). Véase la [política de firma](CODE_SIGNING.md).

## Agradecimientos

Gracias a Vincent Corlaix por probar la compatibilidad con Proton Mail (a través de Proton Mail Bridge) y por la idea del menú de selección de la lista de mensajes.

## Autor

Librix Mail está desarrollado por Fabrice Joffre: [joffre.me](https://joffre.me).

## Licencia

Librix Mail es software libre, distribuido bajo la licencia GNU GPL versión 3 o (a su elección)
cualquier versión posterior: véase [LICENSE](LICENSE). Las licencias de las bibliotecas utilizadas figuran en
[THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt).
