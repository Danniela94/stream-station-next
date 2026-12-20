# Stream Station Next

## Uso de Codex y Claude Code

En **Acciones → Uso de IA**, elige **Uso de Codex** o **Uso de Claude**. Cada tecla puede mostrar dos barras o un anillo para la ventana de 5 horas, la de 7 días o la que tenga mayor consumo. En Propiedades puedes ver porcentaje consumido o disponible, elegir cuenta atrás o fecha y hora local y actualizar cada 1, 2, 5 o 15 minutos. El color depende del consumo. Pasa a ámbar al 70 % y a rojo al 90 %. El aviso **Anterior** marca muestras de más de 15 minutos o una consulta fallida. Los datos vencidos se ocultan.

Solo se consulta la página visible. Pulsa el botón físico o **Actualizar ahora** para releer los datos. Las lecturas simultáneas del mismo proveedor se agrupan. Las consultas manuales de Codex respetan un mínimo de 10 segundos. Los límites disponibles dependen de la cuenta.

- **Codex** usa [account/rateLimits/read](https://developers.openai.com/codex/app-server/) en el cliente local. Inicia sesión con ChatGPT en Codex. Next busca la CLI y la versión incluida con la aplicación de Windows.
- **Claude Code** usa los campos [rate_limits de statusLine](https://code.claude.com/docs/en/statusline). Pulsa **Vincular Claude Code**, confirma y reinicia Claude Code. Después de una respuesta en una cuenta compatible se publicarán los porcentajes. Actualizar el tile vuelve a leer la última muestra, sin enviar mensajes al modelo. La vinculación opcional guarda una copia de `~/.claude/settings.json` si existe y respeta `CLAUDE_CONFIG_DIR`. **Desvincular Claude Code** quita la entrada de Next. Hazlo antes de desinstalar Next si activaste este enlace.
- Si ya tienes otra línea de estado, Next la respeta. Para integrarla manualmente, copia [claude-statusline.cjs](server/claude-statusline.cjs) a `%LOCALAPPDATA%\Stream Station Next\`. Desde tu script actual, pasa el mismo JSON por entrada estándar a Node con esa copia como argumento y descarta su salida de texto. El complemento solo guarda porcentajes, momentos de reinicio y fecha de lectura en `claude-usage.json` junto al script. Ningún medidor pide claves ni guarda datos de uso en perfiles exportados.

## Silver Palace

Pulsa **+ → Silver Palace** para crear dos páginas. La tecla 15 alterna entre ellas. Activa **Acciones desde teclas físicas** y usa el juego en primer plano. Puedes vincular su ejecutable desde **Gestionar perfiles**. El perfil se basa en los [controles de PC de la versión 1.0](https://silverpalacegame.wiki/guides/controls-and-keybinds-guide/). Ajusta las diferencias con **Capturar tecla**.

| Página | Fila superior | Fila central | Fila inferior |
| --- | --- | --- | --- |
| Paneles | Inventario, personajes, mapa, encargos, compañeros | Eventos, agenda, revelación, hora, correo | Guía, tienda, foto, menú, exploración |
| Exploración | Aliados 1 a 4, seguir misión | Interactuar, montura, sigilo, habilidad, definitiva | Orden, plan de fase, reconstruir, chat, paneles |

## Cambio de página y perfil

Al navegar, Next prepara la página sin la demora que agrupa las ediciones del diseñador. Prioriza la página más reciente frente a las actualizaciones periódicas y entrega las imágenes modificadas al lector en un lote. Con **Ajustes → Refresco conjunto del SS-550** activado, envía un único comando de refresco al final del cambio de página o perfil. El efecto visual depende del firmware. Si faltan imágenes, desactiva la opción para reenviar las 15 teclas con refrescos individuales. El ajuste se guarda en el equipo. El apagado, la reactivación, cada imagen del salvapantallas y el regreso a la página usan el mismo ajuste. La reconexión y las métricas conservan el refresco individual. El aviso de envío indica el tiempo hasta la confirmación del host USB en milisegundos. La pantalla física puede tardar algo más.

## Helldivers 2 y No Man’s Sky

Pulsa **+** junto a los perfiles y elige el juego. Activa **Acciones desde teclas físicas** y mantén el juego en primer plano. Cada botón envía una pulsación. Si tu configuración difiere, cambia el atajo con **Capturar tecla**.

- **Helldivers 2** incluye equipo, combate y comunicación. La tecla 4 equipa una granada y la tecla 10 usa el lanzamiento rápido. Consulta los [controles de PC](https://keymap.io/controls/helldivers-2/).
- **No Man’s Sky** agrupa los controles de exploración y nave en turquesa. Usa la tecla 10 para abrir el mapa galáctico desde la nave. La fila naranja se usa dentro de ese mapa. Consulta la [guía de controles contextuales](https://www.frenetiq.design/help/no-mans-sky/).

## Regreso al cerrar una aplicación vinculada

En **Gestionar perfiles**, vincula un ejecutable al perfil y activa **Cambiar perfil según aplicación**. Next conserva la página que estabas usando antes del cambio. Al cerrar la última instancia del ejecutable vinculado, regresa a esa página. Minimizar o usar Alt+Tab mantiene el perfil del programa abierto. Si activaste varias aplicaciones vinculadas, vuelve a la anterior que siga abierta. Elegir otro perfil manualmente cancela el regreso pendiente.

## Path of Exile 2 en el SS-550

En la barra de perfiles, pulsa **+** y selecciona **Path of Exile 2**. Se crea una página editable con 12 paneles y tres teclas libres. Activa **Acciones desde teclas físicas** en Ajustes y mantén el juego en primer plano. Cada pulsación envía el atajo configurado a la ventana activa.

| 1 | 2 | 3 | 4 | 5 |
| --- | --- | --- | --- | --- |
| Inventario · I | Habilidades · G | Pasivas · P | Personaje · C | Mundo · U |
| Mapa superpuesto · Tab | Social · J | Mercado · / | Desafíos y logros · H | Eventos · sin asignar |
| Cosméticos · K | Opciones · O | Libre | Libre | Libre |

Para cambiar un atajo selecciona su tecla en Next, pulsa **Capturar tecla** y presiona la combinación que usas en el juego. Si tu distribución de teclado usa otra tecla para el mercado, graba el atajo correspondiente. Eventos permanece inactivo hasta que grabes una tecla válida para ese panel.

## Star Citizen en el SS-550

Integración independiente para Star Citizen, sin afiliación ni soporte de RSI o Cloud Imperium Games. Usa el [servicio de telemetría local](https://github.com/cig-oss/sc-stardeck-plugin#readme) del juego. Las composiciones del perfil y los gráficos son propios de Next. No requiere el software de Elgato.

1. Pulsa **+** en la barra superior de perfiles y selecciona **Star Citizen**. Se crea una copia editable con 10 páginas. También puedes añadir un instrumento a cualquier otro perfil desde Acciones.
2. En una versión compatible de Star Citizen, activa **Game Telemetry** y **Game Telemetry Actions** en **Options → Comms**. Copia la clave de telemetría allí.
3. Selecciona la primera tecla de **Cabina**. En Propiedades pega la clave de telemetría y pulsa **Conectar**. Usa solo la clave de telemetría, nunca tu contraseña de RSI. Para controlar el juego desde el SS-550 activa **Acciones desde teclas físicas** en Ajustes.
4. En Cabina, las teclas 2 a 10 abren las nueve páginas. En cada una, las teclas 13, 14 y 15 van a la anterior, a Cabina y a la siguiente. Puedes desactivar el cambio automático por rol o ajustar su retardo en cualquier instrumento. Un cambio manual se conserva hasta que cambia la actividad del personaje.

Los instrumentos admiten valor, barra, anillo, escala e historial. Los indicadores sin dato muestran un guion. Algunos valores, como FPS, requieren estadísticas de depuración del juego. El catálogo de edición incluye 193 acciones y se amplía con las que anuncie el juego. Cada pulsación o uso de **Probar** envía una sola orden si el juego la admite. Las acciones de juego quedan fuera de las macros. Los diales y la tira táctil de otros dispositivos no forman parte del SS-550.

El host usa gRPC en `127.0.0.1:2942`. La telemetría y la clave se conservan en memoria. No se incluyen en perfiles ni respaldos. **Desconectar** o detener el host olvida la clave. Tras cinco segundos sin datos se bloquean las órdenes hasta recuperar la conexión. Si cambia la clave, pega la nueva en Propiedades. [Soporte y consultas de privacidad](https://github.com/Danniela94/stream-station-next/issues). Evita publicar claves, identificadores o datos personales.

## Aplicación de escritorio para Windows

Stream Station Next se empaqueta como aplicación de escritorio con Electron. La ventana usa Chromium incluido en la propia app; no abre Edge, Brave ni otro navegador. La bandeja de Windows conserva el host HID del SS-550 y cerrar la ventana solo la oculta, de modo que el deck sigue actualizándose. El instalador NSIS crea accesos directos en el escritorio y el menú Inicio; la opción de inicio con Windows sigue disponible en la bandeja. Los perfiles, preferencias, imágenes y registros permanecen en `%LOCALAPPDATA%\Stream Station Next`.

Para generar el instalador desde Windows, instala las dependencias de desarrollo con `npm install` y ejecuta `npm run dist:win`. El instalador aparecerá en `release-desktop/`. Para desarrollo usa `npm run desktop`; el host conserva su runtime Node portátil como respaldo si el sistema no tiene Node 18 o posterior. El antiguo instalador VBS y `launch-tray.cmd` permanecen como alternativas para desarrollo y migración.

## Ejecutar

1. Para la instalación de escritorio, ejecuta el instalador NSIS de `release/`. Como alternativa de desarrollo/migración, abre `desktop\Instalar Stream Station Next.vbs` desde la carpeta completa del proyecto.
2. La ventana Electron carga la interfaz local y funciona como instancia única. La bandeja muestra el estado del SS-550; cerrar la ventana la oculta sin parar el servicio. **Salir y detener el host** detiene el lector HID y el servidor locales.

Si el lanzador se cierra antes de mostrar la bandeja, revisa `%LOCALAPPDATA%\Stream Station Next\logs\launcher.log`; los fallos del servidor local también quedan en `server-startup.log`. El lanzador reintenta otros puertos del rango 4174–4190 si otro proceso ocupa el puerto elegido.

Para desarrollo web también puedes ejecutar `node server.mjs` y abrir `http://localhost:4174` en un navegador. En ese modo, el host permanece activo mientras siga ejecutándose el proceso de Node.

Para ejecutar las pruebas de integración locales, usa `node --test` (Node.js 18 o posterior; no requiere dependencias npm adicionales).

El host guarda perfiles y preferencias en `%LOCALAPPDATA%\Stream Station Next\app-state.json`, mediante reemplazo atómico, y mantiene `app-state.json.bak` con la última versión válida. Si el archivo principal se daña, recupera esa copia e informa en la interfaz. Al primer inicio importa el estado existente de IndexedDB/localStorage del navegador; si el archivo no se puede leer o escribir, la aplicación conserva el respaldo anterior del navegador. Esto permite que la configuración sobreviva a cambiar de navegador y a actualizar el programa. Se puede exportar un perfil o crear un respaldo JSON con todos los perfiles y el idioma; importar ese respaldo añade sus perfiles a los actuales y activa el perfil que estaba seleccionado al exportarlo. El importador `.streamDockProfile` conserva el manifiesto, las acciones originales y los recursos de imagen referenciados.

## Estado actual

- En **Navegación → Ir a perfil**, selecciona el perfil y una de sus páginas. **Probar** y la tecla física abren el mismo destino. El título automático usa el nombre del perfil y, si tiene varias páginas, el número de página. Puedes personalizarlo en **Diseño del tile**. Si eliminas el perfil o la página de destino, vuelve a elegirlos en Propiedades.
- En **Alternar entre dos tareas**, cada tarea admite una imagen propia o un icono integrado. La marca **Siguiente** indica qué tarea ejecutarán la tecla física y **Probar**. El tile comienza con la tarea 1 y muestra el fondo de la próxima tarea tras cada ejecución correcta. Al quitar una imagen se recupera el diseño general para esa tarea. Las imágenes se guardan con el perfil y la secuencia comienza de nuevo al reiniciar Next.
- Interfaz localizable en español e inglés, con selector persistente.
- Vista simulada del SS-550 de 15 teclas. Cada perfil nuevo empieza con una página y admite entre 1 y 10; las páginas se pueden añadir o quitar.
- Catálogo de acciones leído desde `plugins/core.json`; etiquetas ES/EN de 97 acciones conocidas de Stream Station en `plugins/legacy-labels.json`.
- Asignación de acciones y edición visual de cada tecla desde un panel situado bajo el deck: texto e imagen personalizada, incluso si aún no tiene acción. El icono predeterminado aparece cuando el tile no tiene imagen; la imagen lo sustituye. El texto predeterminado es el nombre de la acción; en «Abrir aplicación, archivo o script», se usa el nombre del archivo elegido. Se puede reemplazar o borrar, y al borrarlo desaparece del tile. Al conectar o reconectar se aplica la página activa completa y las ediciones se sincronizan automáticamente. Gestión de perfiles, páginas e importar/exportar perfiles o respaldos completos.
- Las teclas pueden ocupar de 1×1 a 5×3 espacios en la cuadrícula de 15 posiciones. El editor desactiva medidas que salen del deck o se cruzan con otra tecla; las acciones e imágenes se propagan a las teclas físicas que cubre el azulejo. En 1×1, la imagen deja una franja inferior para el texto; en tiles mayores, la imagen se compone como una sola superficie y se recorta por tecla para evitar repetirla, y el texto se oculta. La vista previa está implementada; la composición de tiles grandes todavía requiere validación física en el SS-550.
- Acción «Azulejo de rendimiento» configurable para CPU, GPU, RAM o velocidad de red. CPU y memoria se leen localmente con Node; la bandeja obtiene GPU y tráfico de red desde los contadores de Windows y los publica al host local por una ruta autenticada solo mientras una página visible los solicite. En Ajustes se puede elegir una frecuencia de 1, 2 o 5 segundos; el modo rápido sigue siendo el predeterminado. Las imágenes del deck se omiten cuando no cambian. GPU o red pueden aparecer como «—» si Windows no publica sus contadores.
- Los tiles de rendimiento, reloj y clima permiten elegir un color de acento (automático, cian, violeta, verde, ámbar o rosa), sincronizado entre la vista y el renderizado físico. Sus fondos predeterminados son negros. En el editor, los ajustes propios de la acción aparecen primero y la personalización se agrupa en «Diseño del tile» para reducir el ruido visual.
- Presentación de datos configurable: rendimiento en panel, compacto, anillo, minimalista o historial de 60 segundos; el anillo se ofrece para CPU/GPU/RAM. El modo minimalista da prioridad al valor y a una barra breve, y en red presenta descarga y subida en dos líneas. Clima en Celsius o Fahrenheit con resumen, temperatura y ciudad, temperatura y humedad, símbolo meteorológico con temperatura, pronóstico o sensación térmica/UV. El reloj ofrece cara digital o analógica, zona horaria opcional, hora o fecha y sus formatos. Las miniaturas del editor muestran valores, unidades y rasgos propios de cada presentación; las vistas se reflejan en la cuadrícula y en la cara enviada al SS-550.
- Acción «Reloj» configurable con un selector de hora local del PC o ciudades/zona horaria, formato de 12 o 24 horas y vista exclusiva de hora o fecha. En modo fecha, el editor oculta formato de hora, apariencia del reloj y zona horaria visible; así quedan solo los controles relevantes. Los mismos ajustes se usan en la vista y la imagen del SS-550; los valores iniciales son hora local, 24 horas y solo hora.
- «Diseño del tile» agrupa texto, imagen, tamaños independientes para título, valor, ciudad, condición, detalle e icono, tamaño físico y acento visual. Los controles disponibles dependen de las partes que muestra cada tile y se aplican igual en la vista y en la imagen del SS-550. «Copiar diseño» permite reutilizar fondo, imagen, icono, color y escalas de texto en cualquier perfil; transfiere la imagen asociada y conserva la acción, el texto y la dimensión física del destino. El clima usa los iconos SVG locales de `icons/weather_solo/svg` para condiciones, noche y viento. El catálogo también admite acciones favoritas; aparecen arriba sin duplicarse por categorías y se guardan en las preferencias locales del navegador.
- Referencia de diseño para los medidores: [PhoneBox](https://github.com/ersinkoc/phonebox), que documenta tarjetas de CPU/GPU/RAM/red y el uso de contadores GPU de Windows; la implementación de Next consulta sus propios datos locales.
- Editor de imagen por tecla para PNG/JPEG/GIF/WebP de hasta 8 MB, con vista previa y almacenamiento dentro del perfil; también se puede soltar la imagen directamente sobre el tile. Al exportar perfil o respaldo completo, la imagen viaja junto con la configuración.
- Acciones de abrir aplicaciones/archivos, abrir una carpeta local, URL, atajo, texto, multimedia y acción múltiple. «Acción múltiple» admite hasta 12 pasos entre Abrir, Carpeta local, Sitio web, Atajo, Escribir texto y multimedia, con bloques de espera y condiciones. El botón **Probar** ejecuta la acción; las acciones físicas requieren habilitar «Acciones desde teclas físicas», desactivado por defecto. Las acciones compatibles pueden ejecutarse al presionar o al soltar la tecla física; «Probar» no simula esos flancos. El salvapantallas del deck admite una carpeta o hasta 2.000 imágenes, optimizadas a un máximo combinado de 64 MB; la interfaz muestra el tamaño acumulado, el progreso y los límites al importar. «Abrir aplicación, archivo o script» ejecuta `.cmd`/`.bat` mediante `cmd.exe`, `.ps1` mediante PowerShell, y usa las asociaciones de Windows para documentos y accesos directos. Sus selectores nativos permiten elegir aplicaciones, archivos o carpetas; la ruta se pasa por variable de entorno y no se interpola en comandos. «Ir a página» salta directamente a una página del perfil. «Entrar a subpágina del perfil» navega dentro del perfil y conserva el contexto para volver; «Abrir carpeta local» abre una ubicación de Windows en el Explorador. El perfil importado no se ejecuta al cargarlo.
- Importación de `.streamDockProfile` ZIP y carpetas personales `.sdProfile`: permite seleccionar la carpeta `profiles` de Stream Dock e importa cada paquete principal por separado, conservando páginas anidadas y recursos en un ZIP original descargable. Los campos comunes de Abrir, Sitio web y Atajo se adaptan al editor interno; los atajos no reconocidos permanecen intactos en los datos originales. Los títulos predeterminados usan el idioma actual y los títulos personalizados se conservan. PNG/JPEG/GIF se muestran en el perfil; `.mbg` se conserva sin decodificar. Los subperfiles de contexto que el editor aún no modela permanecen dentro del paquete original. El paquete original descargado no incluye los cambios editados en la app; estos se guardan en el perfil JSON. Las acciones físicas admiten Abrir, Sitio web, Atajo y Escribir texto.
- Conexión HID nativa para SS-550 `0200:1000`: muestra colección e informes decodificados; **Copiar diagnóstico** copia los eventos observados a solicitud. El handle de escritura solo se abre tras una acción explícita. Las imágenes numeradas aparecieron en las 15 teclas físicas y las 15 siguieron registrando pulsaciones. La sincronización de imagen de la tecla 1 entre páginas se confirmó físicamente; los cambios nuevos que afectan teclas vacías aún requieren validación completa. El control general de brillo vive en el menú del dispositivo y el slider fue probado por el usuario.
- El SS-550 restaura la página activa al conectar y sincroniza automáticamente al cambiar de página, editar tiles o actualizar datos dinámicos. La cola agrupa imágenes y omite las que no cambiaron.
- Si la conexión HID se interrumpe inesperadamente, el host intenta reconectar con una espera creciente de 1 a 30 segundos. Se probó terminando el proceso lector: Next creó otro proceso y mantuvo el SS-550 conectado en cuatro consultas consecutivas. **Desconectar** y **Salir** desactivan esos intentos; la liberación al salir aún requiere validación física.
- Lector nativo en `device/ss550-read-host.ps1`: abre por HID la colección `0xFFA0/0x0001`, mantiene el identificador abierto, emite eventos JSON y acepta `exit` para cerrar. `server.mjs` lo inicia al conectar desde la interfaz, transmite eventos al navegador y conserva en memoria la página activa para las cuatro acciones permitidas. En Windows, las 15 teclas llegaron como pulsación/liberación y el lector se mantuvo conectado en diez muestras durante cinco minutos. Cerrar la ventana dejó el host y la bandeja activos; ejecutar el lanzador de nuevo reabrió una sola ventana conectada. Tras recargar la interfaz, la tecla física 3 volvió a registrar pulsación y liberación. Una sesión de varias horas sigue pendiente.
- Conversor de imágenes de perfil a JPEG 100×100 con recorte central y rotación de 180°, según la referencia SS-550; se integra con la sincronización automática.
- En Ajustes hay una prueba efímera para las teclas físicas 4–15: genera cada número en memoria, muestra una confirmación y envía las 12 imágenes en serie sin guardar nada en el perfil. En Windows, el usuario confirmó que aparecieron y que las teclas siguieron registrando pulsaciones.
- Lectura real confirmada para SS-550 `0200:1000`: colección `0xFFA0/0x0001`, informes HID de 512 bytes de datos con ID `0x00` separado. Se pulsaron y liberaron individualmente las 15 teclas; la cabecera `41 43 4B 00 00 4F 4B 00 00` precede el código de posición `01`–`0F` en byte 9 y el estado `01` (presionada) / `00` (liberada) en byte 10. El mapa físico completo está documentado en `device/README.md`. Las 15 teclas recibieron una imagen numerada y siguieron comunicándose. La asignación física del perfil puede ejecutar Abrir, Sitio web, Atajo, Escribir texto y multimedia con autorización explícita en Ajustes; el host Node debe seguir activo y conserva la última página sincronizada aunque se cierre el navegador.
- La biblioteca nativa instalada contiene nombres de paquetes de handshake, heartbeat, pantalla, brillo y ajustes, además de señales de ACK, reintento y transferencia fragmentada. Esta evidencia es genérica de varios modelos y no se toma aún como el protocolo confirmado del SS-550.

## Arquitectura prevista

- `ui/`: aplicación web local, perfiles y localización.
- `plugins/`: manifiestos de acciones que amplían el catálogo.
- `device/`: controlador HID y geometrías por modelo, separado de la UI. Existe una implementación comunitaria abierta y con licencia MIT que declara funcionar con SS-550 `0200:1000`; se usa como referencia técnica y cada ampliación de salida se valida físicamente en Windows antes de generalizarla.
- `profiles/`: formato interno y adaptadores de importación/exportación. El host mantiene el estado de perfiles y preferencias en `%LOCALAPPDATA%\Stream Station Next\app-state.json`, con migración desde los almacenes del navegador.
- `server.mjs`: servidor loopback, importador de perfiles y ejecución local acotada por origen y tipo de acción.

El host y la bandeja nativa mantienen el servidor, los contadores del sistema y el lector HID. Electron es dueño de la ventana y mantiene activos sus temporizadores aunque esté oculta; al cerrar Next, la bandeja puede volver a abrirla. Una comprobación de salud cierra la instancia de escritorio cuando se detiene el host. En desarrollo sigue disponible el cliente de navegador como herramienta auxiliar.

Al iniciar una bandeja nueva, el lanzador inicia automáticamente el lector nativo HID y espera la conexión; esto se comprobó en el SS-550 `0200:1000` sin pulsar **Conectar SS-550**. Ese botón queda como reintento manual. Cerrar la página desconecta el flujo de eventos de la interfaz, pero el proceso residente conserva abierto el HID; **Desconectar** o **Salir** libera el dispositivo. **Copiar diagnóstico** copia la identidad y los últimos eventos decodificados a solicitud. La salida de imágenes se agrupa en lotes automáticos y omite las que no cambiaron. El host prepara JPEG 100×100 rotado, convierte la posición física a la ranura publicada por la referencia SS-550 y envía los informes mediante `WriteFile`; serializa secuencias para evitar mezclarlas. El formato de informe de 513 bytes y las 15 ranuras están confirmados en el SS-550 conectado. La sincronización física completa confirmó tecla 1 asignada, 2–15 vacías y lectura de tecla 3 después de escribir. Una sesión de cinco minutos pasó diez comprobaciones; falta validar una sesión de varias horas. El identificador V3 se mantiene como compatibilidad candidata hasta identificar el equipo.

El menú del dispositivo incluye el control general de brillo; el usuario confirmó que el slider funciona. Ajustes mantiene la acción explícita de borrado físico, que no modifica el perfil local.

## Referencias de compatibilidad

- [Documentación del SDK de plugins de MiraBox](https://github.com/MiraboxSpace/StreamDock-Plugin-SDK)
- [Notas públicas de protocolo de un driver comunitario para un clon MiraBox/HOTSPOTEK](https://github.com/stevemurr/streamdock)
- [Driver comunitario de Redragon SS-550](https://github.com/Rene-Kuhm/redragon-streamdeck-linux)
- [Ryu Decks](https://github.com/ryuhq/ryu-decks), implementación Apache-2.0 que declara compatibilidad con SS-550 y SS-550 V3; sirve como contraste adicional de soporte y ciclo de vida, no como código incorporado.
- [Plugin OpenDeck con soporte SS-550 y SS-550 V3](https://github.com/MMonkeyKiller/opendeck-ss550)
- [WebHID en MDN](https://developer.mozilla.org/en-US/docs/Web/API/WebHID_API)

El controlador comunitario de MiraBox documenta `0x5548:0x1000` para otro modelo; no se reutiliza esa identificación para Redragon. El driver [Redragon Stream Deck for Linux](https://github.com/Rene-Kuhm/redragon-streamdeck-linux) declara soporte del SS-550 `0200:1000` y licencia MIT. Su README dice que cerrar oculta la ventana a la bandeja y el hilo de control vive en el proceso de la GUI; sirve como referencia de comportamiento y protocolo para orientar el port a Windows. Las imágenes numeradas de salida y la lectura de pulsaciones se confirmaron en las 15 teclas físicas.
