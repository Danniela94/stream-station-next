# Hoja de ruta

## Etapa actual: prototipo local

- Ventana de trabajo adaptable para 15 teclas y varias páginas.
- Perfiles en IndexedDB con migración desde `localStorage`, idioma ES/EN y editor de acciones parametrizado por manifiestos.
- Gestión de perfiles con selección explícita, renombrado y eliminación confirmada.
- Importación/exportación de `.streamDockProfile`; preservación de acciones originales, recursos referenciados, PNG/JPEG/GIF visibles y `.mbg` guardados sin decodificar.
- Prueba manual de abrir aplicaciones/archivos, URL, atajos y texto mediante ejecutores limitados, sin shell.
- Sin comandos al dispositivo. Las acciones Abrir, Sitio web, Atajo y Escribir texto se pueden ejecutar desde informes físicos con autorización en Ajustes; aún requieren que la página permanezca abierta.

## Compatibilidad con SS-550

1. Selección y apertura WebHID de solo lectura, con descriptor y registro copiable en JSON de 24 paquetes completos (completado en SS-550 real `0200:1000`).
2. Asociar informes de entrada con pulsaciones y liberaciones físicas (completado para las 15 posiciones; byte 9 = código 1–15, byte 10 = estado).
3. Documentar la referencia MIT específica para SS-550 `0200:1000` y codificar secuencias de comando e imagen (completado en `device/ss550-protocol.js`, solo como constructores; aún no transmite). La referencia mantiene un lector residente con espera de 100 ms; no encontré un paquete independiente de heartbeat en ese bucle. La biblioteca nativa instalada contiene nombres genéricos de handshake, heartbeat, pantalla, brillo, ACK y fragmentación, pero no revela por sí sola los bytes aplicables a este PID. Otra familia de clones usa VID/PID y paquetes distintos, por lo que no se reutiliza su protocolo.
4. Resolver el transporte de salida en Windows y crear el host de escritorio residente. WebHID observa 512 bytes de datos; `HIDP_CAPS` de Windows incluye el ID en el tamaño total, así que el búfer candidato es de 513 bytes. `ss550-protocol.js` ya expone esa forma candidata, pero reduce cinco ceros finales de relleno frente a los 517 bytes de la referencia Linux; falta verificarla en el SS-550. El análisis estático de `SDLibrary1.dll` confirma una ruta HID nativa Windows/HIDAPI y threads residentes de lectura/escritura; falta enlazar esos métodos genéricos con este modelo. Después validar de forma incremental una imagen, brillo, eventos y recuperación al cerrar/reabrir la ventana. La app debe ocultarse en la bandeja al cerrar la ventana y liberar el dispositivo solo con «Salir». No enviar escrituras antes de resolverlo.
5. Comparar importación y exportación con perfiles reales, incluyendo páginas, iconos y ajustes. Ya se identificó el almacén personal (`%APPDATA%\HotSpot\StreamDock\profiles`: 19 paquetes principales, 46 manifiestos anidados, 235 archivos, 31,7 MB) y se añadió su importación desde carpeta con preservación ZIP del contenido completo. El adaptador convierte las páginas declaradas y extrae PNG/JPEG/GIF; revisar perfiles multipágina, subperfiles de contexto y `.mbg`, que se conservan dentro del original pero aún no se editan directamente.

## Expansión

- Ejecutor de acciones con permisos por tipo (atajos, abrir aplicaciones, texto, multimedia y OBS).
- Puente de compatibilidad para plugins Stream Dock existentes, aislado del núcleo.
- API versionada para plugins nuevos, con configuración declarativa y archivos de idioma validados.
- Copias de seguridad, recuperación y migraciones del esquema de perfiles.
- Empaquetado como aplicación de escritorio de Windows una vez estabilizados el controlador y los perfiles.
- Host residente de dispositivo con bandeja y recuperación de comunicación; cerrar la ventana debe ocultarla y «Salir» debe cerrar el HID. La referencia abierta mantiene el hilo de servicio dentro del proceso de la GUI. Una separación del controlador en proceso aparte queda como posible endurecimiento futuro, no como requisito de la primera versión.
