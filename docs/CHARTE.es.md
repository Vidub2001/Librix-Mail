# Guía de la interfaz

[Français](CHARTE.md) · [English](CHARTE.en.md) · **Español**

Este documento fija el aspecto y la disposición de Librix Mail. Todo cambio de la interfaz se ajusta a él.

## Principios

- **Tokens, no valores fijos.** El aspecto se resume en una lista de valores con nombre (colores, tamaños de texto, separaciones, redondeos). Un tema es un juego de valores para esos tokens. Los componentes y las hojas de estilo solo usan tokens.
- **Una sola guía en todos los sistemas.** Un tema tiene el mismo aspecto en Linux, Windows y macOS. El sistema decide el comportamiento (orden de los botones de un diálogo, atajos, barra de título), nunca el aspecto.
- **El sistema conserva el control de lo que dibuja** (marco y botones de la ventana, notificaciones, selectores de archivos) **y de la accesibilidad** (tamaño del texto, contraste alto).
- **Nunca solo el color.** Un estado se lee también por un texto, un icono o un grosor de letra.

## Temas

Tres temas a elegir en Ajustes › Apariencia, cada uno en claro y en oscuro. El modo sigue al sistema de forma predeterminada.

| Tema | Carácter | Fuente | Redondeo base | Avatares |
| --- | --- | --- | --- | --- |
| **Clásico** (predeterminado) | Azul del logotipo, grises claros | Fuente del sistema | 4 px | Redondos |
| **Grafito** | Grises neutros, sobrio y denso | Fuente del sistema | 3 px | Redondos |
| **Bruma** | Azules pálidos, suave y despejado | Fuente del sistema | 12 px | Cuadrados muy redondeados |

Los tres temas emplean la fuente del sistema: el texto tiene el mismo tamaño en los tres.

## Colores

Todo texto alcanza un contraste de al menos 4,5:1 sobre su fondo.

### Claro

| Función | Clásico | Grafito | Bruma |
| --- | --- | --- | --- |
| Fondo de los contenidos | `#ffffff` | `#ffffff` | `#ffffff` |
| Fondo del panel de carpetas | `#f6f7f9` | `#ecece9` | `#e6eef7` |
| Fondo de la barra lateral y de la barra de estado | `#eceff3` | `#e4e4e1` | `#dfe9f5` |
| Bordes | `#e1e4e8` | `#d2d2ce` | `#cddaea` |
| Filetes entre las filas | `#eceef1` | `#e4e4e1` | `#e3eaf3` |
| Texto | `#242424` | `#15181c` | `#14263a` |
| Texto secundario | `#5c6066` | `#53575d` | `#4b5f76` |
| Acento (enlaces, no leído, contador) | `#1663a9` | `#0b5cad` | `#1565c0` |
| Botón principal: fondo / texto | `#1a76c7` / blanco | `#111418` / blanco | `#1565c0` / blanco |
| Botón «Responder»: fondo / texto | `#1a76c7` / blanco | `#0b5cad` / blanco | `#1565c0` / blanco |
| Fila seleccionada | `#e7f1fc` | `#e2ecf7` | `#dcebfb` |
| Módulo activo de la barra lateral | fondo blanco, texto de acento | fondo blanco, texto `#111418` | fondo `#1565c0`, texto blanco |
| Marca | `#b45f00` | `#8a4b00` | `#8a4b00` |

### Oscuro

| Función | Clásico | Grafito | Bruma |
| --- | --- | --- | --- |
| Fondo de los contenidos | `#1d1e22` | `#202124` | `#18283a` |
| Fondo del panel de carpetas | `#18191c` | `#1a1b1e` | `#132131` |
| Fondo de la barra lateral y de la barra de estado | `#121316` | `#1c1d20` | `#16263a` |
| Bordes | `#2c2e33` | `#303236` | `#25384d` |
| Filetes entre las filas | `#25272b` | `#2c2e32` | `#22354a` |
| Texto | `#ffffff` | `#ececed` | `#e8f0f8` |
| Texto secundario | `#a6a9b0` | `#a9acb2` | `#a3b6ca` |
| Acento | `#6cb1ef` | `#8ab8f0` | `#8cc8ff` |
| Botón principal: fondo / texto | `#1a76c7` / blanco | `#ececed` / `#151618` | `#7cc0ff` / `#06223d` |
| Botón «Responder»: fondo / texto | `#1a76c7` / blanco | `#8ab8f0` / `#0d1c2e` | `#7cc0ff` / `#06223d` |
| Fila seleccionada | `#262b34` | `#263648` | `#1f3d5c` |
| Módulo activo de la barra lateral | fondo `#262b34`, texto de acento | fondo `#2c2e33`, texto blanco | fondo `#7cc0ff`, texto `#06223d` |
| Marca | `#f2b25c` | `#f2b25c` | `#f2b25c` |

Los colores de **datos** no dependen del tema: etiquetas, calendarios, avatares, tipos de archivo, paleta de color del texto en la redacción. Se comprueban sobre fondo claro y sobre fondo oscuro.

Cuando el sistema pide **más contraste**, los bordes y los filetes alcanzan 3:1, los textos secundarios toman el color del texto y la selección recibe un marco además de su fondo. Cuando el sistema **impone sus colores** (contraste alto de Windows), estos sustituyen a los del tema; solo se conservan los colores de datos, y lo que solo se indicaba con un fondo recibe un marco.

## Texto

Cinco tamaños, expresados en una unidad relativa para seguir el tamaño de texto ajustado en el sistema.

| Función | Tamaño | Uso |
| --- | --- | --- |
| Leyenda | 12 px | Fechas, contadores, títulos de sección, barra de estado, rótulos de la barra lateral |
| Vista previa | 13 px | Vista previa del mensaje en la lista, y nada más |
| Cuerpo | 14 px | Texto corriente, carpetas, remitente, asunto, botones, campos |
| Subtítulo | 16 px | Título de la lista, títulos de los diálogos y de las secciones de los ajustes |
| Título | 20 px | Asunto del mensaje abierto, título de las ventanas |

Tres grosores: normal, medio (remitente, carpeta activa), seminegrita (no leído, títulos).

## Separaciones

| Token | Valor | Uso típico |
| --- | --- | --- |
| Muy ajustada | 2 px | Entre dos líneas de un mismo bloque |
| Ajustada | 4 px | Entre un icono y su texto, entre dos botones de un grupo |
| Compacta | 8 px | Márgenes internos de los botones, entre elementos de una fila |
| Corriente | 12 px | Márgenes internos de las filas de lista y de los campos |
| Holgada | 16 px | Márgenes de los paneles, entre dos grupos |
| Amplia | 24 px | Márgenes de la zona de lectura, entre dos secciones |
| Muy amplia | 32 px | Separación de las grandes zonas |

Los valores de 6 y 10 px se toleran en los componentes densos (filas de lista), no en otros lugares.

Quedan fuera de esta escala, a propósito: las sangrías calculadas para alinear un texto bajo el de una fila con icono, los ajustes de un píxel y el tamaño del texto del mensaje en redacción, que pertenece al mensaje y no a la interfaz.

## Formas

- **Redondeo base** según el tema: botones, campos, filas, tarjetas. **Pequeño** (la mitad): etiquetas. **Grande** (el doble): diálogos y paneles flotantes. **Completo**: contadores y elementos redondos.
- **Bordes** de 1 px, del color de borde del tema. Sin sombra, salvo en los diálogos, los menús y los paneles flotantes.
- **Alturas**: 32 px para los botones y los campos, 40 px para «Nuevo correo», 48 px para las entradas de la barra lateral (un icono con su nombre debajo), 36 px para los avatares de la lista.

## Iconos

- Un solo juego de iconos de trazo, [Lucide](https://lucide.dev) (licencia ISC), en los tres temas. Los iconos van incluidos en la aplicación.
- 16 px en las listas y los campos, 20 px en las barras de comandos y la barra lateral.
- Color del texto o del texto secundario; un color propio solo para un estado (marca, error).
- Las pantallas designan un icono por su función («eliminar», «responder»), nunca por su nombre en el juego.
- Un icono solo lleva siempre un nombre accesible y una información emergente.

## Estados

| Estado | Aspecto |
| --- | --- |
| Paso del puntero | Fondo ligeramente teñido; sin cambio de tamaño ni desplazamiento |
| Foco del teclado | Marco de 2 px del color de acento, visible sobre todos los fondos |
| Selección | Fondo «fila seleccionada» |
| Activo (módulo, carpeta) | Fondo distinto y seminegrita |
| Desactivado | Texto atenuado, sin efecto al pasar el puntero, motivo indicado en una información emergente |
| No leído | Seminegrita y mención «No leído» |
| Marca | Una bandera del color de la marca, llamada «Marca» en su descripción emergente y para los lectores de pantalla |
| Error | Color de error, icono y texto |

## Qué componente para qué uso

| Necesidad | Componente |
| --- | --- |
| Acción | Botón; un solo botón principal por pantalla o por diálogo |
| Ajuste sí/no de efecto inmediato | Interruptor |
| Opción de un formulario | Casilla de verificación |
| Elección exclusiva, hasta 5 | Botones de opción |
| Elección exclusiva, más de 5 | Lista desplegable |
| Entrada de datos | Campo, su rótulo encima, su mensaje de error debajo |
| Pregunta que bloquea | Diálogo, siempre con un botón sin riesgo |
| Información que dura (sin conexión, cuenta por reconectar) | Banda |
| Resultado de una acción | Notificación ligera, con «Deshacer» cuando la acción es reversible |
| Comandos de un elemento | Menú contextual, que los contiene todos |
| Espera | Indicador de progreso; ninguno para una tarea en segundo plano |

Una acción reversible (enviar a la papelera, mover, archivar) no pide confirmación: ofrece «Deshacer». Una acción definitiva (vaciar una carpeta, eliminar una carpeta, retirar un certificado) pide una confirmación.

## Disposición de la ventana principal

Cuatro zonas, de izquierda a derecha, y después la barra de estado.

1. **Barra lateral** (84 px): icono de Librix Mail; módulos con su nombre bajo el icono (Correo, Calendario, Contactos); cuentas; abajo, «Sincronizar», la ayuda, el cambio claro/oscuro y «Ajustes».
2. **Panel de carpetas** (248 px): «Nuevo correo» y después las carpetas bajo títulos de sección («Carpetas unificadas», un título por cuenta); subcarpetas con sangría.
3. **Lista de mensajes** (400 px): título, búsqueda, «Ordenar», «Filtrar»; mensajes agrupados por día y separados por un filete. Al pasar el puntero por una fila, botones de acceso rápido (entre ellos la papelera); los mismos comandos están en el menú contextual y en el teclado.
4. **Mensaje** (el resto): barra de comandos con botones de texto, asunto, remitente, cuerpo.

La ventana no baja de 1000 px de ancho. La ayuda y el tema se cambian también en los ajustes.

Dos clases de ancho: medio de 1000 a 1400 px, amplio por encima. En ancho medio, nada se corta ni pasa a otra línea: los títulos y los nombres de los días se abrevian, los botones secundarios se reducen a su icono con una descripción emergente, y los comandos que no caben pasan a «Más». No hay disposición apilada.
