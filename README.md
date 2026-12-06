# Stream Station Next

Prototipo local para reemplazar Stream Station en Windows, empezando por el SS-550. No depende de paquetes externos: requiere Node.js 18 o posterior para servir la interfaz en `localhost`.

## Ejecutar

1. Ejecuta `powershell.exe -NoProfile -STA -ExecutionPolicy Bypass -File .\desktop\launch-tray.ps1` desde esta carpeta.
2. Stream Station Next abre en el navegador y mantiene un host local en la bandeja. El menú de bandeja muestra el estado del SS-550 y avisa si el host deja de responder. Cerrar la ventana no desconecta el SS-550; el menú **Salir** detiene el host y libera el dispositivo.

Para desarrollo también puedes ejecutar `node server.mjs` y abrir `http://localhost:4174` en Edge, Chrome o Brave. En ese modo, el host permanece activo mientras siga ejecutándose el proceso de Node.

Los perfiles se guardan en IndexedDB del navegador (con respaldo compatible en `localStorage`). El idioma se guarda en una preferencia JSON versionada; también se leen las preferencias antiguas `es`/`en` y se recupera español si el dato está dañado o el almacenamiento no está disponible. Se puede exportar un perfil o crear un respaldo JSON con todos los perfiles y el idioma; importar ese respaldo añade sus perfiles a los actuales y activa el perfil que estaba seleccionado al exportarlo. El importador `.streamDockProfile` conserva el manifiesto, las acciones originales y los recursos de imagen referenciados.

## Estado actual

- Interfaz localizable en español e inglés, con selector persistente.
- Vista simulada del SS-550 de 15 teclas y cinco páginas.
- Catálogo de acciones leído desde `plugins/core.json`; etiquetas ES/EN de 97 acciones conocidas de Stream Station en `plugins/legacy-labels.json`.
- Asignación de acciones, edición de título y parámetros declarativos ES/EN; gestión visible de perfiles (seleccionar, renombrar, eliminar con confirmación), crear páginas e importar/exportar perfiles o respaldos completos.
- Editor de imagen por tecla para PNG/JPEG/GIF/WebP de hasta 8 MB, con vista previa y almacenamiento dentro del perfil; al exportar perfil o respaldo completo, la imagen viaja junto con la configuración.
- Prueba manual explícita de abrir aplicación/archivo, URL, atajo y texto. La preferencia «Acciones desde teclas físicas» permite ejecutar estas cuatro acciones en SS-550 y viene desactivada. El host nativo del servidor recibe la página activa; puede continuar leyendo teclas y ejecutar sus acciones tras cerrar la ventana del navegador, mientras `server.mjs` siga ejecutándose. El servidor no invoca una shell y el perfil importado no se ejecuta al cargarlo.
- Importación de `.streamDockProfile` ZIP y carpetas personales `.sdProfile`: permite seleccionar la carpeta `profiles` de Stream Dock e importa cada paquete principal por separado, conservando páginas anidadas y recursos en un ZIP original descargable. Los campos comunes de Abrir, Sitio web y Atajo se adaptan al editor interno; los atajos no reconocidos permanecen intactos en los datos originales. Los títulos predeterminados usan el idioma actual y los títulos personalizados se conservan. PNG/JPEG/GIF se muestran en el perfil; `.mbg` se conserva sin decodificar. Los subperfiles de contexto que el editor aún no modela permanecen dentro del paquete original. El paquete original descargado no incluye los cambios editados en la app; estos se guardan en el perfil JSON. Las acciones físicas admiten Abrir, Sitio web, Atajo y Escribir texto.
- Conexión HID nativa para SS-550 `0200:1000`: muestra colección e informes decodificados; **Copiar diagnóstico** copia los eventos observados a solicitud. El handle de escritura solo se abre tras una acción explícita y confirmada. Se puede enviar una tecla individual o aplicar manualmente las teclas configuradas de la página actual; las teclas vacías se dejan intactas. La prueba física por lotes envió «1» y «2» a las teclas 1 y 2, ambas mostraron la imagen y siguieron registrando pulsaciones. Las otras 13 ranuras, la sincronización automática del perfil y el brillo siguen pendientes.
- La preferencia opcional **Actualizar imágenes al cambiar de página** permite enviar automáticamente las imágenes de las teclas configuradas cuando se selecciona otra página. Está desactivada de forma predeterminada y pide confirmación al activarla; las teclas vacías no se modifican. La opción se guarda junto al idioma en este navegador. La prueba física recibió escritura HID completa sin cambiar la imagen de la tecla 1; anteponer `DIS` no lo corrigió y se retiró. La sincronización automática sigue pendiente.
- Si la conexión HID se interrumpe inesperadamente, el host intenta reconectar con una espera creciente de 1 a 30 segundos. **Desconectar** y **Salir** desactivan esos intentos.
- Lector nativo en `device/ss550-read-host.ps1`: abre por HID la colección `0xFFA0/0x0001`, mantiene el identificador abierto, emite eventos JSON y acepta `exit` para cerrar. `server.mjs` lo inicia al conectar desde la interfaz, transmite eventos al navegador y conserva en memoria la página activa para las cuatro acciones permitidas. La integración se verificó en Windows: las teclas 1 y 2 llegaron como pulsación/liberación y `/api/device/status` siguió indicando conectado tras cerrar la pestaña. La primera prueba fue con Stream Station original abierta; durante la segunda, Stream Station.exe no aparecía en la lista de procesos y el host nuevo mostró la imagen 2. Aún falta observar una sesión larga y completar el ciclo del host de bandeja.
- Conversor de imágenes de perfil a JPEG 100×100 con recorte central y rotación de 180°, según la referencia SS-550; se integra con el envío manual de la tecla seleccionada. La imagen de prueba llegó a las ranuras correspondientes a las teclas 1 y 2; falta validar el mapa completo y las imágenes de perfil.
- Lectura real confirmada para SS-550 `0200:1000`: colección `0xFFA0/0x0001`, informes HID de 512 bytes de datos con ID `0x00` separado. Se pulsaron y liberaron individualmente las 15 teclas; la cabecera `41 43 4B 00 00 4F 4B 00 00` precede el código de posición `01`–`0F` en byte 9 y el estado `01` (presionada) / `00` (liberada) en byte 10. El mapa físico completo está documentado en `device/README.md`. Las teclas 1 y 2 recibieron una imagen de prueba y siguieron comunicándose. La asignación física del perfil puede ejecutar Abrir, Sitio web, Atajo y Escribir texto con autorización explícita en Ajustes; el host Node debe seguir activo y conserva la última página sincronizada aunque se cierre el navegador.
- La biblioteca nativa instalada contiene nombres de paquetes de handshake, heartbeat, pantalla, brillo y ajustes, además de señales de ACK, reintento y transferencia fragmentada. Esta evidencia es genérica de varios modelos y no se toma aún como el protocolo confirmado del SS-550.

## Arquitectura prevista

- `ui/`: aplicación web local, perfiles y localización.
- `plugins/`: manifiestos de acciones que amplían el catálogo.
- `device/`: controlador HID y geometrías por modelo, separado de la UI. Existe una implementación comunitaria abierta y con licencia MIT que declara funcionar con SS-550 `0200:1000`; se usa como referencia técnica y cada ampliación de salida se valida físicamente en Windows antes de generalizarla.
- `profiles/`: modelo interno, almacenamiento IndexedDB y adaptadores de importación/exportación de perfiles.
- `server.mjs`: servidor loopback, importador de perfiles y ejecución local acotada por origen y tipo de acción.

El lanzador de bandeja actual mantiene vivo el servidor y el controlador HID cuando se cierra la ventana del navegador; **Salir** los detiene. La ventana aún vive en el navegador predeterminado, no en un WebView de escritorio empaquetado. La referencia abierta específica para SS-550 sigue ese ciclo de vida: su README indica que el hilo de teclas vive en el proceso de la GUI.

**Conectar SS-550** inicia el lector nativo de Windows en el host local. Cerrar la página desconecta el flujo de eventos de la interfaz, pero el proceso residente conserva abierto el HID; **Desconectar** o **Salir** libera el dispositivo. **Copiar diagnóstico** copia la identidad y los últimos eventos decodificados a solicitud. **Enviar imagen de esta tecla** requiere una tecla seleccionada, confirmación y conexión activa. El host prepara JPEG 100×100 rotado, convierte la posición física a la ranura publicada por la referencia SS-550 y envía los informes mediante `WriteFile`; serializa secuencias para evitar mezclarlas. El formato de informe de 513 bytes y las ranuras de tecla 1 y 2 están confirmados en el SS-550 conectado. Faltan las otras ranuras y validar que la pantalla permanezca activa durante una sesión larga sin Stream Station original. El identificador V3 se mantiene como compatibilidad candidata hasta identificar el equipo.

## Referencias de compatibilidad

- [Documentación del SDK de plugins de MiraBox](https://github.com/MiraboxSpace/StreamDock-Plugin-SDK)
- [Notas públicas de protocolo de un driver comunitario para un clon MiraBox/HOTSPOTEK](https://github.com/stevemurr/streamdock)
- [Driver comunitario de Redragon SS-550](https://github.com/Rene-Kuhm/redragon-streamdeck-linux)
- [Ryu Decks](https://github.com/ryuhq/ryu-decks), implementación Apache-2.0 que declara compatibilidad con SS-550 y SS-550 V3; sirve como contraste adicional de soporte y ciclo de vida, no como código incorporado.
- [Plugin OpenDeck con soporte SS-550 y SS-550 V3](https://github.com/MMonkeyKiller/opendeck-ss550)
- [WebHID en MDN](https://developer.mozilla.org/en-US/docs/Web/API/WebHID_API)

El controlador comunitario de MiraBox documenta `0x5548:0x1000` para otro modelo; no se reutiliza esa identificación para Redragon. El driver [Redragon Stream Deck for Linux](https://github.com/Rene-Kuhm/redragon-streamdeck-linux) declara soporte del SS-550 `0200:1000` y licencia MIT. Su README dice que cerrar oculta la ventana a la bandeja y el hilo de control vive en el proceso de la GUI; sirve como referencia de comportamiento y protocolo para orientar el port a Windows. Las imágenes de salida se confirmaron en las ranuras de las teclas 1 y 2; se validará cada ampliación antes de generalizarla.
