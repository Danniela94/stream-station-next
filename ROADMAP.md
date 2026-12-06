# Hoja de ruta

## Etapa actual: salida SS-550 experimental

- Ventana de trabajo adaptable para 15 teclas y varias páginas.
- Perfiles en IndexedDB con migración desde `localStorage`, idioma ES/EN y editor de acciones parametrizado por manifiestos.
- Gestión de perfiles con selección explícita, renombrado y eliminación confirmada.
- Importación/exportación de `.streamDockProfile`; preservación de acciones originales, recursos referenciados, PNG/JPEG/GIF visibles y `.mbg` guardados sin decodificar.
- Prueba manual de abrir aplicaciones/archivos, URL, atajos y texto mediante ejecutores limitados, sin shell.
- Las acciones Abrir, Sitio web, Atajo y Escribir texto se pueden ejecutar desde informes físicos con autorización en Ajustes; el servidor conserva la última página mientras siga activo, aunque se cierre la ventana del navegador.
- Envío manual de imagen a una tecla seleccionada o aplicación manual de las teclas configuradas de la página actual, ambos tras confirmación. En SS-550 real, la aplicación por lotes envió «1» y «2» a las teclas físicas 1 y 2; ambas mostraron la imagen y siguieron registrando pulsaciones. La aplicación de página conserva las teclas vacías; las otras 13 ranuras, imágenes de perfil, brillo y limpieza siguen pendientes. En la prueba de sincronización automática, Windows aceptó los informes de la tecla 1 al cambiar de página, pero el usuario no vio «2» en el SS-550. Anteponer `DIS 00 00` tampoco resolvió el cambio, por lo que se retiró de la secuencia. La página 1 envió de nuevo «1», aún sin confirmación física. La interfaz aclara que la escritura HID no confirma la imagen visible.
- El host intenta reconectar tras fallos HID inesperados con espera exponencial entre 1 y 30 segundos; la desconexión manual y el cierre del servidor cancelan la reconexión. El ciclo no se ha probado físicamente.

## Compatibilidad con SS-550

1. Selección y apertura WebHID de solo lectura, con descriptor y registro copiable en JSON de 24 paquetes completos (completado en SS-550 real `0200:1000`).
2. Asociar informes de entrada con pulsaciones y liberaciones físicas (completado para las 15 posiciones; byte 9 = código 1–15, byte 10 = estado).
3. Documentar la referencia MIT específica para SS-550 `0200:1000` y codificar secuencias de comando e imagen (completado en `device/ss550-protocol.js`, con prueba física de imagen en las teclas 1 y 2). La referencia mantiene un lector residente con espera de 100 ms; no encontré un paquete independiente de heartbeat en ese bucle. La biblioteca nativa instalada contiene nombres genéricos de handshake, heartbeat, pantalla, brillo, ACK y fragmentación, pero no revela por sí sola los bytes aplicables a este PID. Otra familia de clones usa VID/PID y paquetes distintos, por lo que no se reutiliza su protocolo.
4. Crear el host nativo de Windows e integrar la salida. **Avance verificado:** `device/ss550-read-host.ps1` enumera por VID/PID e `HIDP_CAPS`, mantiene un handle de lectura residente y emite eventos JSON. `server.mjs` lo inicia y sirve estado/eventos SSE; la app sincroniza la página activa y el consentimiento de acciones para que el proceso residente pueda seguir trabajando al cerrar la pestaña. Las teclas físicas 1 y 2 produjeron pulsación y liberación en la app y `/api/device/status` siguió en `connected` tras cerrar esa ventana. La salida individual y la aplicación de página enviaron las imágenes «1» y «2» a las teclas físicas 1 y 2, que siguieron registrando pulsaciones. La aplicación de página conserva las teclas vacías. Se añadió `desktop/launch-tray.ps1` para mantener el servidor en la bandeja y abrir/cerrar el navegador; falta validar el ciclo completo de lanzamiento/salida. En la segunda prueba no se encontró `Stream Station.exe` activo; falta observar una sesión larga y validar el ciclo de bandeja. El host ahora reintenta tras errores HID inesperados con espera exponencial; falta verificarlo en el dispositivo. La salida manual está validada solo para las teclas 1 y 2; las otras ranuras y brillo siguen pendientes. Después validar esas ranuras, brillo y el ciclo cerrar/reabrir; «Salir» debe liberar el HID.
5. Comparar importación y exportación con perfiles reales, incluyendo páginas, iconos y ajustes. Ya se identificó el almacén personal (`%APPDATA%\HotSpot\StreamDock\profiles`: 19 paquetes principales, 46 manifiestos anidados, 235 archivos, 31,7 MB) y se añadió su importación desde carpeta con preservación ZIP del contenido completo. El adaptador convierte las páginas declaradas y extrae PNG/JPEG/GIF; revisar perfiles multipágina, subperfiles de contexto y `.mbg`, que se conservan dentro del original pero aún no se editan directamente.

## Expansión

- Ejecutor de acciones con permisos por tipo (atajos, abrir aplicaciones, texto, multimedia y OBS).
- Puente de compatibilidad para plugins Stream Dock existentes, aislado del núcleo.
- API versionada para plugins nuevos, con configuración declarativa y archivos de idioma validados.
- Copias de seguridad, recuperación y migraciones del esquema de perfiles.
- Empaquetado como aplicación de escritorio de Windows una vez estabilizados el controlador y los perfiles. El lanzador de bandeja ya muestra el estado HID y del host; falta validar en Windows el lanzamiento, reconexión, cierre de ventana y salida completa.
- Host residente de dispositivo con recuperación de comunicación; el lanzador de bandeja actual mantiene vivo Node al cerrar la ventana del navegador y «Salir» debe cerrar el HID. La referencia abierta mantiene el hilo de servicio dentro del proceso de la GUI. Una separación del controlador en proceso aparte queda como posible endurecimiento futuro, no como requisito de la primera versión.
