import { encodeSs550KeyImage } from '../device/ss550-image.js';
import { requestJsonWithTimeout } from './local-api.js';
import { starProfile } from './star-profile.js';
import { createAutoProfileSession } from './auto-profile.js';
import { poe2Profile } from './poe2-profile.js';
import { silverPalaceProfile, isSilverPanel } from './silver-palace.js';
import { spaceProfile, spacePanel } from './space-profiles.js';
import { isGamePanel, hasShortcut, drawGamePanel } from './game-panel.js';
import { providerOf, usageModel, drawUsage, createUsageClient, appendUsageEditor } from './usage.js';
import { drawPanel, panelData, panelName } from './star-panel.js';
import { link as starLink, watchStarProfile, appendStarEditor, starError } from './star-link.js';
import { normalizeTileBackground, tileBackgroundCss } from './tile-background.js';
import { applyTileDesign, captureTileDesign, copyTileDesignImageAsset } from './tile-design.js';
import { markNativeHostUnavailable } from './native-device-state.js';
import { PHYSICAL_TRIGGER_ACTION_IDS, isProfileNavigationAction } from '../device/physical-actions.js';

const STORAGE_KEY = 'stream-station-next.profile.v1';
const localStorageProfileLimit = 1_500_000;
const PREF_KEY = 'stream-station-next.preferences.v1';
const METRICS_REFRESH_KEY = 'stream-station-next.metrics-refresh.v1';
const SINGLE_PAGE_REFRESH_KEY = 'stream-station-next.single-page-refresh.v1';
const FAVORITES_KEY = 'stream-station-next.favorite-actions.v1';
const DB_NAME = 'stream-station-next';
const DB_VERSION = 1;
const weatherRefreshIntervalMs = 15 * 60_000;
const localRequestTimeouts = { metrics: 3000, status: 4000, profile: 5000, state: 15000, command: 20000, action: 185000, imageBatch: 240000, targetPicker: 610000 };

const words = {
  es: {
    singlePageRefresh: 'Refresco conjunto del SS-550',
    singlePageRefreshDesc: 'Actualiza en conjunto páginas, perfiles, apagado, reactivación y salvapantallas. Desactívalo si faltan imágenes.',
    switchTaskRan: 'Ejecutada la tarea {n} de 2',
    switchImageHint: 'El tile muestra la próxima tarea. Si no eliges una imagen, usa el diseño general del tile.',
    switchImage: 'Fondo de la tarea {n}',
    switchNext: 'Siguiente',
    chooseProfileTarget: 'Elige un perfil',
    choosePageTarget: 'Elige una página',
    missingProfileDestination: 'El destino no está disponible. Elige el perfil y la página en Propiedades.',
    onlyOneProfile: 'Puedes crear otro perfil con el botón + de la barra superior.',
    brightness: 'Brillo del SS-550', brightnessDesc: 'Ajusta el brillo de la pantalla del deck.', applications: 'APLICACIONES', chooseApplication: 'Elegir aplicación', searchApplications: 'Buscar aplicaciones', loadingApplications: 'Cargando aplicaciones instaladas…', noInstalledApplications: 'No encontré aplicaciones en el menú Inicio.', applicationListFailed: 'No se pudo cargar la lista de aplicaciones.', captureHotkey: 'Capturar tecla', hotkeyCaptureHint: 'Pulsa «Capturar» y luego la combinación deseada.', pressShortcutNow: 'Pulsa la combinación…', workflow: 'FLUJO DE ACCIONES',
    device: 'DISPOSITIVO', demo: 'DEMO', identified: 'SS-550 conectado', devicePending: 'Conecta el SS-550 para leer su descriptor y detectar pulsaciones. Las imágenes se actualizan automáticamente al conectar y editar tiles.', connectDevice: 'Conectar SS-550', disconnectDevice: 'Desconectar', deviceConnectionLost: 'Se perdió la conexión con el SS-550. Intentando reconectar en segundo plano.', deviceHostIssue: 'Error del host HID: {message}',
    deviceAccessDenied: 'Windows denegó el acceso HID (CreateFile 5). Comprueba que otra aplicación no esté usando el SS-550 y vuelve a conectar.',
    descriptorSummary: 'Colecciones: {collections} · Entrada {input} · Salida {output} · Funciones {feature}', reportWaiting: 'Esperando informes HID…', reportReceived: 'Informe {number} · ID {report}: {bytes}', physicalKeyPressed: 'Tecla física {key} · pulsada', physicalKeyReleased: 'Tecla física {key} · liberada', keysPressedNow: 'Pulsadas ahora: {keys}', noKeysPressed: 'ninguna', recentHidEvents: 'Últimos eventos (historial)', disconnectError: 'No se pudo cerrar el dispositivo.',
    profiles: 'PERFILES', manageProfiles: 'Gestionar perfiles', newProfile: 'Nuevo perfil', duplicateProfile: 'Duplicar', profileCopySuffix: 'copia', profileDuplicated: 'Perfil duplicado', renameProfile: 'Renombrar', profileRenamed: 'Perfil renombrado', deleteProfile: 'Eliminar', useProfile: 'Usar perfil', currentProfile: 'En uso', pagesCount: '{count} páginas', confirmDeleteProfile: '¿Eliminar “{name}”? Esta acción no se puede deshacer.', profileAutoSwitch: 'Cambiar perfil según aplicación', profileAutoSwitchHint: 'Activa este perfil al traer la aplicación al frente. Al cerrarla, vuelve al perfil y la página anteriores.', profileAutoSwitchEnable: 'Activar cambio automático', chooseExecutable: 'Elegir archivo .exe…', removeExecutable: 'Quitar vínculo', profileAutoSwitchInvalid: 'Selecciona el archivo ejecutable .exe de una aplicación.', profileAutoSwitchConflict: 'Ese ejecutable ya está vinculado a otro perfil activo.',
    importStreamDockDirectory: 'Importar carpeta Stream Dock', directoryImportProgress: 'Importando perfil {done} de {total}…', directoryProfilesImported: 'Perfiles de Stream Dock importados: {count}', directoryImportEmpty: 'No encontré carpetas .sdProfile. Selecciona la carpeta profiles de Stream Dock.',
    settings: 'Ajustes', languageSpanish: 'Español', languageEnglish: 'Inglés', savedLocally: 'Se guarda localmente', saved: 'Guardado', saving: 'Guardando…', saveError: 'No se pudo guardar; exporta una copia del perfil.', stateRecovered: 'Se recuperó la copia de respaldo local.', startupHeading: 'Preparando tu espacio', startupProgressLabel: 'Progreso de carga', startupProfileLoading: 'Cargando perfiles y ajustes…', startupActionsLoading: 'Preparando acciones y complementos…', startupUiPreparing: 'Construyendo la interfaz…', startupDeviceConnecting: 'Conectando con el SS-550…', startupStep: 'Paso {step} de 4', startupReady: 'Listo', startupFailed: 'No se pudo iniciar la interfaz.', diagnostics: 'Diagnóstico del dispositivo', inspectorTabs: 'Panel de acciones y propiedades', keyProperties: 'Propiedades', themePalette: 'Paleta de colores', themePaletteDesc: 'Elige un tema o ajusta tus colores.', themeNebula: 'Nebula · Violeta', themeCyber: 'Cyber · Cian', themeSakura: 'Sakura · Rosa', themeMatrix: 'Matrix · Verde', themeCustom: 'Personalizado', themeBackground: 'Fondo', themePanel: 'Panel', themeAccent: 'Acento',
    import: 'Importar perfil JSON', export: 'Exportar perfil actual', deck: 'Redragon SS-550', deckHint: 'Selecciona una tecla para editarla; arrastra tiles para moverlos o suelta una imagen para asignarla.', clearKey: 'Limpiar tecla',
    backupProfiles: 'Exportar todos los perfiles', backupCreated: 'Respaldo de perfiles exportado', backupImported: 'Respaldo añadido · {count} perfiles',
    hardwareNote: 'La cuadrícula muestra el perfil lógico; el SS-550 no informa qué imagen hay en cada tecla. Next sincroniza las teclas automáticamente al conectar, cambiar de página o editar tiles. Evita que Stream Station original y Next escriban al dispositivo a la vez.', pageImagesSent: 'Informes HID enviados a {count} teclas · pantalla no confirmada', pageImagesPartial: 'Envío parcial: {sent} de {total}; falló la tecla {key}. Detalle: {error}', imageSendFailed: 'Falló el envío. Comprueba la conexión HID y el informe compatible.', actions: 'Acciones', favorites: 'Favoritas', addFavorite: 'Agregar a favoritas', removeFavorite: 'Quitar de favoritas', favoritesSaveError: 'No se pudieron guardar las acciones favoritas en este navegador.', searchActions: 'Buscar acciones', actionListHint: 'Haz clic para asignar al tile seleccionado o arrastra una acción a una tecla. ★ guarda tus acciones favoritas.', metricCpuAction: 'Uso de CPU', metricGpuAction: 'Uso de GPU', metricRamAction: 'Uso de RAM', metricNetAction: 'Velocidad de red', 'metric.cpu': 'CPU', 'metric.gpu': 'GPU', 'metric.ram': 'RAM', 'metric.net': 'Red', clockAction: 'Reloj', clockPc: 'Hora del PC', clockLocal: 'Local', clockInvalidZone: 'Zona horaria no válida', clockZone: 'País o ciudad (zona horaria)', metricLive: 'Actualizado en directo',
    preferences: 'PREFERENCIAS', language: 'Idioma', languageDesc: 'Cambia los textos de la aplicación', hardware: 'Hardware',
    hardwareDesc: 'Las imágenes numeradas aparecieron en las 15 teclas y todas siguieron registrando pulsaciones. La sincronización de página de Next se confirmó físicamente con la tecla 1. Evita que Stream Station original y Next escriban a la vez.', clearDeviceKeysHeading: 'Vaciar las 15 teclas físicas', clearDeviceKeys: 'Vaciar dispositivo', clearDeviceKeysDesc: 'Borra las imágenes de las 15 teclas sin modificar el perfil. Después puedes volver a aplicar las imágenes de la página.', confirmClearDeviceKeys: 'Se borrarán las imágenes de las 15 teclas físicas. El perfil no cambia; podrás restaurarlas aplicando la página actual. ¿Continuar?', deviceCleared: 'Comando de borrado enviado · comprueba el dispositivo', deviceCommandFailed: 'No se pudo enviar el comando al SS-550.',
    pending: 'Pendiente', pendingOutput: 'Salida visual comprobada', done: 'Listo', profile: 'PERFIL',
    physicalActions: 'Acciones desde teclas físicas', physicalActionsDesc: 'Ejecuta Abrir, Sitio web, Atajo, Escribir texto o controles multimedia al pulsar una tecla. El host de Windows debe seguir ejecutándose; puede permanecer conectado al cerrar esta ventana.', physicalActionsOn: 'Acciones físicas activadas', physicalActionsOff: 'Acciones físicas desactivadas', metricsRefresh: 'Frecuencia de métricas', metricsRefreshDesc: 'Equilibra la respuesta rápida y la actividad del sistema.', metricsRefreshFast: 'Rápida · 1 s', metricsRefreshBalanced: 'Equilibrada · 2 s', metricsRefreshEco: 'Ahorro · 5 s', preferencesSaveError: 'No se pudo guardar el ajuste en este PC.',
    profileName: 'Nombre del perfil', create: 'Crear', all: 'Todas', emptyKey: 'Tecla vacía', selectKey: 'Elige una tecla para configurar su acción.',
    selectedKey: 'Tecla {n}', buttonSize: 'Tamaño en el deck', buttonWidth: 'Largo', buttonHeight: 'Alto', gridCell: 'tecla', gridCells: 'teclas', buttonSizeHint: 'De 1×1 a 5×3. Los tamaños que se salen del deck o cubren otra tecla quedan deshabilitados.', actionTitle: 'Texto del deck', tileTextColor: 'Color del texto', tilePartTitleSize: 'Tamaño del título', tilePartValueSize: 'Tamaño del valor', tilePartDetailSize: 'Tamaño del detalle', tilePartLocationSize: 'Tamaño de la ciudad', tilePartConditionSize: 'Tamaño de la condición', tilePartIconSize: 'Tamaño del icono', tilePartSizeHint: 'Ajusta cada parte por separado. 100 % conserva el tamaño base.', keyAppearance: 'Apariencia personalizada', removeAction: 'Quitar acción', actionRemoved: 'Acción quitada; la apariencia se conservó', assignHint: 'Asigna una acción o personaliza el texto y la imagen de esta tecla.', tileMoved: 'Tile movido', tileMoveInvalid: 'Ese movimiento no cabe sin solapar otros tiles.',
    deleteTile: 'Eliminar', configuration: 'Configuración', tileContentSettings: 'Contenido y formato', testAction: 'Probar', browseTarget: 'Elegir archivo…', browseTargetFailed: 'No se pudo abrir el selector de archivos.', browseFolder: 'Elegir carpeta…', browseFolderFailed: 'No se pudo abrir el selector de carpetas.', folderPathRequired: 'Elige o escribe una carpeta local.', invalidFolderTarget: 'La ruta no existe o no es una carpeta.', actionStarted: 'Acción iniciada', actionNotSupported: 'Esta acción aún no se puede ejecutar.', targetRequired: 'Indica una aplicación o dirección válida.', invalidUrl: 'La dirección debe empezar por http:// o https://.', invalidShortcut: 'Usa teclas como Ctrl+Shift+S o Alt+F4.', invalidText: 'El texto está vacío o es demasiado largo.', invalidMultiAction: 'La acción múltiple necesita entre 1 y 12 pasos válidos.', multiSteps: 'Pasos secuenciales', multiStepsHint: 'Los bloques se ejecutan en orden. Usa «＋ Espera» para añadir una pausa entre acciones.', multiStepAction: 'Paso {n}', addStep: 'Añadir paso', removeStep: 'Quitar paso', unsupportedPlatform: 'Esta acción requiere Windows.', actionLaunchFailed: 'Windows no pudo iniciar la acción.', actionLaunchFailedDetail: 'Windows no pudo iniciar la acción: {detail}',
    page: 'Página', pageLimit: 'Entre 1 y 10 páginas', profileCreated: 'Perfil creado', pageAdded: 'Página añadida', renamePage: 'Renombrar página', pageName: 'Nombre de la página', renamePageHint: 'Pulsa F2 o haz clic derecho sobre una pestaña para renombrarla. Déjalo vacío para usar el número.', pageRenamed: 'Página renombrada', savePageName: 'Guardar nombre', deletePage: 'Eliminar página', confirmDeletePage: '¿Eliminar la página «{page}» y sus 15 asignaciones?', lastPageRequired: 'El perfil debe conservar al menos una página.', profileExported: 'Perfil exportado', tileRemoved: 'Tile eliminado de la página.', undo: 'Deshacer', tileRestored: 'Tile restaurado.', undoUnavailable: 'No se pudo restaurar: la posición cambió o ahora se solapa con otro tile.',
    profileImported: 'Perfil importado', importedAssets: 'Recursos conservados: {found} · no disponibles: {missing}', importError: 'No pude leer ese perfil JSON', keyCleared: 'Tecla limpiada', assigned: 'Acción asignada',
    exportOriginalPackage: 'Exportar paquete original', originalPackageExported: 'Paquete original exportado',
    noActions: 'No hay acciones que coincidan.', maxPages: 'Un perfil puede tener hasta 10 páginas.', deviceNotReady: 'Conecta el SS-550 compatible para iniciar el lector de teclas.',
    profileFile: 'Perfil de Stream Station Next',
    keyImage: 'Imagen de la tecla', chooseKeyImage: 'Elegir imagen', browseBuiltInIcons: 'Iconos integrados', builtInIconTitle: 'Elegir icono integrado', builtInIconColor: 'Color', builtInIconHint: 'Elige un color y selecciona un icono.', builtInIconsUnavailable: 'No se pudieron cargar los iconos integrados.', builtInIconSaved: 'Icono integrado aplicado al tile.', noBuiltInIcons: 'No hay iconos para este color.', cancel: 'Cancelar', showDeckText: 'Mostrar texto', iconTab: 'Iconos', tileAppearanceTabs: 'Apariencia del tile', copyTileDesign: 'Copiar diseño', pasteTileDesign: 'Pegar diseño', tileDesignCopied: 'Diseño copiado.', tileDesignApplied: 'Diseño aplicado al tile.', tileDesignCopyHint: 'Puedes pegarlo en cualquier perfil. Copia la apariencia y la imagen; conserva acción, texto y tamaño físico.', tileBackgroundTab: 'Fondo del tile', tileBackgroundTitle: 'Color y degradado', backgroundType: 'Tipo de fondo', backgroundSolid: 'Color sólido', backgroundLinear: 'Degradado lineal', backgroundRadial: 'Degradado radial', backgroundColor: 'Color', backgroundAngle: 'Ángulo', backgroundStops: 'Puntos de color', addBackgroundStop: 'Añadir color', removeBackgroundStop: 'Quitar', backgroundPreview: 'Vista previa', applyTileBackground: 'Aplicar al tile', removeTileBackground: 'Quitar fondo', tileBackgroundSaved: 'Fondo aplicado al tile.', tileBackgroundRemoved: 'Fondo quitado del tile.', removeKeyImage: 'Quitar imagen', keyImageTypes: 'PNG, JPEG, GIF o WebP · hasta 8 MB', keyImageInvalid: 'Elige una imagen compatible de hasta 8 MB.', keyImageTargetChanged: 'El tile seleccionado cambió; vuelve a soltar la imagen.', keyImageSaved: 'Imagen guardada en el perfil', screensaverLimitHint: 'Máximo 2.000 imágenes y 64 MB procesados. Elegir otra carpeta reemplaza la selección anterior.', screensaverProgress: 'Procesando {done}/{total} · {size}', screensaverNoUsableImages: 'No se pudo cargar ninguna imagen compatible.', screensaverSomeSkipped: 'Se cargaron {loaded} de {total}; omitidas: {reasons}.', screensaverLimitImages: 'límite de 2.000 imágenes', screensaverLimitStorage: 'límite de 64 MB', screensaverUnreadable: '{count} archivos no se pudieron leer',
    unknownAction: 'Acción sin complemento', legacyActionId: 'Identificador original', legacyDetails: 'Datos originales conservados',
    deviceIdentified: 'SS-550 conectado. Las imágenes se envían solo cuando lo solicites.', physicalTrigger: 'Activación física', physicalTriggerEdge: 'Ejecutar al', physicalTriggerPress: 'Presionar', physicalTriggerRelease: 'Soltar', physicalTriggerHint: 'Solo cambia la tecla física del SS-550; «Probar» ejecuta la acción de inmediato.',
    copyDeviceDiagnostics: 'Copiar diagnóstico', diagnosticsCopied: 'Diagnóstico copiado', diagnosticsCopyFailed: 'No se pudo copiar; selecciona el registro HID manualmente.',
    webhidUnavailable: 'Este navegador no ofrece acceso HID. Usa Edge, Chrome o Brave en localhost.',
    closeDialog: 'Cerrar', folderBackLabel: 'Volver', folderDepthLimit: 'Se alcanzó el máximo de subpáginas anidadas.', folderDestinationHint: 'Elige otra página; la página actual no puede ser su propio destino.', folderAddPageHint: 'Añade otra página para configurar la subpágina.', folderChooseDifferentPage: 'Una subpágina debe abrir una página distinta a la actual.', languageButtonLabel: 'Cambiar idioma', settingsButtonLabel: 'Abrir ajustes', keyGridLabel: 'Teclas del dispositivo', pageNavLabel: 'Páginas del perfil', keyEditorLabel: 'Editar la tecla seleccionada', languagePreferenceSaveError: 'El idioma cambió, pero no se pudo guardar la preferencia en este navegador.'
  },
  en: {
    singlePageRefresh: 'Refresh the SS-550 all at once',
    singlePageRefreshDesc: 'Refresh pages, profiles, sleep, wake and screensaver frames together. Turn off if images are missing.',
    switchTaskRan: 'Ran task {n} of 2',
    switchImageHint: 'The tile shows the next task. Tasks without an image use the default tile design.',
    switchImage: 'Task {n} background',
    switchNext: 'Next',
    chooseProfileTarget: 'Choose a profile',
    choosePageTarget: 'Choose a page',
    missingProfileDestination: 'Destination unavailable. Choose a profile and page in Properties.',
    onlyOneProfile: 'You can create another profile with the + button in the top bar.',
    brightness: 'SS-550 brightness', brightnessDesc: 'Adjust the deck display brightness.', applications: 'APPLICATIONS', chooseApplication: 'Choose application', searchApplications: 'Search applications', loadingApplications: 'Loading installed applications…', noInstalledApplications: 'No applications were found in the Start Menu.', applicationListFailed: 'Could not load the application list.', captureHotkey: 'Capture key', hotkeyCaptureHint: 'Choose Capture, then press the desired combination.', pressShortcutNow: 'Press the combination…', workflow: 'ACTION FLOW',
    device: 'DEVICE', demo: 'DEMO', identified: 'SS-550 connected', devicePending: 'Connect the SS-550 to read its descriptor and detect key presses. Key images update automatically on connection and tile edits.',
    connectDevice: 'Connect SS-550', disconnectDevice: 'Disconnect', descriptorSummary: 'Collections: {collections} · Input {input} · Output {output} · Feature {feature}', reportWaiting: 'Waiting for HID reports…', reportReceived: 'Report {number} · ID {report}: {bytes}', physicalKeyPressed: 'Physical key {key} · pressed', physicalKeyReleased: 'Physical key {key} · released', keysPressedNow: 'Pressed now: {keys}', noKeysPressed: 'none', recentHidEvents: 'Recent events (history)', disconnectError: 'Could not close the device.',
    deviceIdentified: 'SS-550 connection opened. Images are sent only on request.', deviceConnectionLost: 'The SS-550 connection was lost. Reconnecting in the background.', deviceHostIssue: 'HID host error: {message}', webhidUnavailable: 'WebHID is unavailable. Use Edge, Chrome or Brave on localhost.',
    deviceAccessDenied: 'Windows denied HID access (CreateFile 5). Check that another app is not using the SS-550, then reconnect.',
    copyDeviceDiagnostics: 'Copy diagnostics', diagnosticsCopied: 'Diagnostics copied', diagnosticsCopyFailed: 'Could not copy; select the HID log manually.',
    profiles: 'PROFILES', manageProfiles: 'Manage profiles', newProfile: 'New profile', duplicateProfile: 'Duplicate', profileCopySuffix: 'copy', profileDuplicated: 'Profile duplicated', renameProfile: 'Rename', profileRenamed: 'Profile renamed', deleteProfile: 'Delete', useProfile: 'Use profile', currentProfile: 'Current', pagesCount: '{count} pages', confirmDeleteProfile: 'Delete “{name}”? This cannot be undone.',
    importStreamDockDirectory: 'Import Stream Dock folder', directoryImportProgress: 'Importing profile {done} of {total}…', directoryProfilesImported: 'Stream Dock profiles imported: {count}', directoryImportEmpty: 'No .sdProfile folders found. Select the Stream Dock profiles folder.',
    settings: 'Settings', languageSpanish: 'Spanish', languageEnglish: 'English', savedLocally: 'Saved locally', saved: 'Saved', saving: 'Saving…', saveError: 'Could not save; export a profile backup.', stateRecovered: 'Recovered the local backup copy.', startupHeading: 'Getting your workspace ready', startupProgressLabel: 'Loading progress', startupProfileLoading: 'Loading profiles and settings…', startupActionsLoading: 'Preparing actions and plugins…', startupUiPreparing: 'Building the interface…', startupDeviceConnecting: 'Connecting to the SS-550…', startupStep: 'Step {step} of 4', startupReady: 'Ready', startupFailed: 'The interface could not start.', diagnostics: 'Device diagnostics', inspectorTabs: 'Actions and properties panel', keyProperties: 'Properties', themePalette: 'Color palette', themePaletteDesc: 'Choose a theme or tune your colors.', themeNebula: 'Nebula · Violet', themeCyber: 'Cyber · Cyan', themeSakura: 'Sakura · Pink', themeMatrix: 'Matrix · Green', themeCustom: 'Custom', themeBackground: 'Background', themePanel: 'Panel', themeAccent: 'Accent', import: 'Import JSON profile', export: 'Export current profile',
    backupProfiles: 'Export all profiles', backupCreated: 'Profile backup exported', backupImported: 'Backup added · {count} profiles',
    deck: 'Redragon SS-550', deckHint: 'Select a key to edit it; drag tiles to move them or drop an image to assign it.', clearKey: 'Clear key', hardwareNote: 'The grid shows the logical profile; the SS-550 does not report its displayed key images. Next syncs keys automatically on connection, page changes and tile edits. Do not let Stream Station original and Next write to the device at the same time.', pageImagesSent: 'HID reports sent to {count} keys · display not confirmed', pageImagesPartial: 'Partial send: {sent} of {total}; key {key} failed. Detail: {error}', imageSendFailed: 'The image could not be sent. Check the HID connection and compatible report format.',
    actions: 'Actions', favorites: 'Favorites', addFavorite: 'Add to favorites', removeFavorite: 'Remove from favorites', favoritesSaveError: 'Favorite actions could not be saved in this browser.', searchActions: 'Search actions', actionListHint: 'Click to assign to the selected tile, or drag an action to a key. ★ saves actions to Favorites.', metricCpuAction: 'CPU usage', metricGpuAction: 'GPU usage', metricRamAction: 'RAM usage', metricNetAction: 'Network speed', 'metric.cpu': 'CPU', 'metric.gpu': 'GPU', 'metric.ram': 'RAM', 'metric.net': 'Network', clockAction: 'Clock', clockPc: 'PC time', clockLocal: 'Local', clockInvalidZone: 'Invalid time zone', clockZone: 'Country or city (time zone)', metricLive: 'Live update', preferences: 'PREFERENCES', language: 'Language', languageDesc: 'Change application text',
    hardware: 'Hardware', hardwareDesc: 'Numbered images appeared on all 15 keys and each still registered presses. Next page sync was physically confirmed on key 1. Do not let Stream Station original and Next write at the same time.', clearDeviceKeysHeading: 'Clear all 15 physical keys', clearDeviceKeys: 'Clear device', clearDeviceKeysDesc: 'Clear images from all 15 keys without changing the profile. You can apply this page again afterward.', confirmClearDeviceKeys: 'This clears images from all 15 physical keys. The profile stays unchanged; restore it by applying the current page. Continue?', deviceCleared: 'Clear command sent · check the device', deviceCommandFailed: 'Could not send the command to the SS-550.',
    pending: 'Pending', pendingOutput: 'Images visually verified', done: 'Done',
    physicalActions: 'Actions from physical keys', physicalActionsDesc: 'Run Open, Website, Hotkey, Type text or media controls when a key is pressed. The Windows host must remain running; it can stay connected after this window closes.', physicalActionsOn: 'Physical actions enabled', physicalActionsOff: 'Physical actions disabled', metricsRefresh: 'Metrics refresh rate', metricsRefreshDesc: 'Balance quick response with lower system activity.', metricsRefreshFast: 'Fast · 1 s', metricsRefreshBalanced: 'Balanced · 2 s', metricsRefreshEco: 'Save resources · 5 s', preferencesSaveError: 'Could not save the setting on this PC.',
    profile: 'PROFILE', profileName: 'Profile name', create: 'Create', all: 'All', emptyKey: 'Empty key', selectKey: 'Choose a key to configure its action.', profileAutoSwitch: 'Switch profile by application', profileAutoSwitchHint: 'Switch to this profile when the app comes to the foreground. Closing it restores the previous profile and page.', profileAutoSwitchEnable: 'Enable automatic switching', chooseExecutable: 'Choose .exe file…', removeExecutable: 'Remove link', profileAutoSwitchInvalid: 'Choose the application’s .exe file.', profileAutoSwitchConflict: 'That executable is already linked to another active profile.',
    selectedKey: 'Key {n}', buttonSize: 'Deck size', buttonWidth: 'Width', buttonHeight: 'Height', buttonSizeHint: 'From 1×1 to 5×3. Sizes outside the deck or covering another key are disabled.', actionTitle: 'Deck text', tileTextColor: 'Text color', tilePartTitleSize: 'Title size', tilePartValueSize: 'Value size', tilePartDetailSize: 'Detail size', tilePartLocationSize: 'City size', tilePartConditionSize: 'Condition size', tilePartIconSize: 'Icon size', tilePartSizeHint: 'Adjust each part independently. 100% keeps its base size.', keyAppearance: 'Custom appearance', removeAction: 'Remove action', actionRemoved: 'Action removed; appearance kept', assignHint: 'Assign an action or customize this key’s text and image.', tileMoved: 'Tile moved', tileMoveInvalid: 'That move does not fit without overlapping other tiles.',
    deleteTile: 'Delete', configuration: 'Configuration', tileContentSettings: 'Content and format', testAction: 'Test', browseTarget: 'Choose file…', browseTargetFailed: 'The file picker could not be opened.', browseFolder: 'Choose folder…', browseFolderFailed: 'The folder picker could not be opened.', folderPathRequired: 'Choose or enter a local folder.', invalidFolderTarget: 'The path does not exist or is not a folder.', actionStarted: 'Action started', actionNotSupported: 'This action cannot run yet.', targetRequired: 'Enter an application or valid address.', invalidUrl: 'The address must start with http:// or https://.', invalidShortcut: 'Use keys such as Ctrl+Shift+S or Alt+F4.', invalidText: 'Text is empty or too long.', invalidMultiAction: 'A multi action needs 1 to 12 valid steps.', multiSteps: 'Sequential steps', multiStepsHint: 'Blocks run in order. Use “＋ Wait” to add a pause between actions.', multiStepAction: 'Step {n}', addStep: 'Add step', removeStep: 'Remove step', unsupportedPlatform: 'This action requires Windows.', actionLaunchFailed: 'Windows could not start the action.', actionLaunchFailedDetail: 'Windows could not start the action: {detail}',
    page: 'Page', pageLimit: 'Limit of 10 pages', profileCreated: 'Profile created', pageAdded: 'Page added', renamePage: 'Rename page', pageName: 'Page name', renamePageHint: 'Press F2 or right-click a tab to rename it. Leave blank to use its number.', pageRenamed: 'Page renamed', savePageName: 'Save name', profileExported: 'Profile exported', tileRemoved: 'Tile removed from page.', undo: 'Undo', tileRestored: 'Tile restored.', undoUnavailable: 'Could not restore: that position changed or now overlaps another tile.',
    profileImported: 'Profile imported', importedAssets: 'Assets preserved: {found} · unavailable: {missing}', importError: 'Could not read that JSON profile', keyCleared: 'Key cleared', assigned: 'Action assigned',
    exportOriginalPackage: 'Export original package', originalPackageExported: 'Original package exported',
    noActions: 'No matching actions.', maxPages: 'A profile can have up to 10 pages.', deletePage: 'Delete page', confirmDeletePage: 'Delete page “{page}” and its 15 assignments?', lastPageRequired: 'A profile must keep at least one page.', deviceNotReady: 'Connect a compatible SS-550 to start the key reader.',
    profileFile: 'Stream Station Next profile', unknownAction: 'Action plugin unavailable', legacyActionId: 'Original identifier', legacyDetails: 'Original data preserved',
    keyImage: 'Key image', chooseKeyImage: 'Choose image', browseBuiltInIcons: 'Built-in icons', builtInIconTitle: 'Choose a built-in icon', builtInIconColor: 'Color', builtInIconHint: 'Choose a color, then select an icon.', builtInIconsUnavailable: 'Could not load built-in icons.', builtInIconSaved: 'Built-in icon applied to the tile.', noBuiltInIcons: 'There are no icons for this color.', cancel: 'Cancel', showDeckText: 'Show text', iconTab: 'Icons', tileAppearanceTabs: 'Tile appearance', copyTileDesign: 'Copy design', pasteTileDesign: 'Paste design', tileDesignCopied: 'Design copied.', tileDesignApplied: 'Design applied to tile.', tileDesignCopyHint: 'Paste into any profile. Copies appearance and image while keeping the action, text and physical size.', tileBackgroundTab: 'Tile background', tileBackgroundTitle: 'Color and gradient', backgroundType: 'Background type', backgroundSolid: 'Solid color', backgroundLinear: 'Linear gradient', backgroundRadial: 'Radial gradient', backgroundColor: 'Color', backgroundAngle: 'Angle', backgroundStops: 'Color stops', addBackgroundStop: 'Add color', removeBackgroundStop: 'Remove', backgroundPreview: 'Preview', applyTileBackground: 'Apply to tile', removeTileBackground: 'Remove background', tileBackgroundSaved: 'Background applied to the tile.', tileBackgroundRemoved: 'Tile background removed.', removeKeyImage: 'Remove image', keyImageTypes: 'PNG, JPEG, GIF or WebP · up to 8 MB', keyImageInvalid: 'Choose a supported image up to 8 MB.', keyImageTargetChanged: 'The selected tile changed; drop the image again.', keyImageSaved: 'Image saved in profile', screensaverLimitHint: 'Up to 2,000 images and 64 MB processed. Choosing another folder replaces the previous selection.', screensaverProgress: 'Processing {done}/{total} · {size}', screensaverNoUsableImages: 'No supported images could be loaded.', screensaverSomeSkipped: 'Loaded {loaded} of {total}; skipped: {reasons}.', screensaverLimitImages: '2,000 image limit', screensaverLimitStorage: '64 MB limit', screensaverUnreadable: '{count} files could not be read', physicalTrigger: 'Physical key', physicalTriggerEdge: 'Run on', physicalTriggerPress: 'Press', physicalTriggerRelease: 'Release', physicalTriggerHint: 'Only changes the SS-550 physical key; “Test” runs the action immediately.',
    closeDialog: 'Close', folderBackLabel: 'Back', folderDepthLimit: 'The maximum nested subpage depth was reached.', folderDestinationHint: 'Choose another page; the current page cannot be its own destination.', folderAddPageHint: 'Add another page before configuring the subpage.', folderChooseDifferentPage: 'A subpage must open a page other than the current one.', languageButtonLabel: 'Change language', settingsButtonLabel: 'Open settings', keyGridLabel: 'Device keys', pageNavLabel: 'Profile pages', keyEditorLabel: 'Edit the selected key', languagePreferenceSaveError: 'The language changed, but this browser could not save the preference.'
  }
};

const builtInIconLabels = {
  es: { bolt: 'Rayo', camera: 'Cámara', chat: 'Chat', folder: 'Carpeta', home: 'Inicio', live: 'En directo', macro: 'Macro', mic: 'Micrófono', 'mic-off': 'Micrófono silenciado', mixer: 'Mezclador', mute: 'Silenciar', 'open-app': 'Abrir aplicación', pause: 'Pausa', play: 'Reproducir', record: 'Grabar', scene: 'Escena', 'volume-down': 'Bajar volumen', 'volume-up': 'Subir volumen' },
  en: { bolt: 'Bolt', camera: 'Camera', chat: 'Chat', folder: 'Folder', home: 'Home', live: 'Live', macro: 'Macro', mic: 'Microphone', 'mic-off': 'Microphone off', mixer: 'Mixer', mute: 'Mute', 'open-app': 'Open app', pause: 'Pause', play: 'Play', record: 'Record', scene: 'Scene', 'volume-down': 'Volume down', 'volume-up': 'Volume up' }
};

const builtInIconColorLabels = {
  es: { cyan: 'Cian', green: 'Verde', magenta: 'Magenta', orange: 'Naranja', purple: 'Morado', red: 'Rojo', white: 'Blanco', yellow: 'Amarillo' },
  en: { cyan: 'Cyan', green: 'Green', magenta: 'Magenta', orange: 'Orange', purple: 'Purple', red: 'Red', white: 'White', yellow: 'Yellow' }
};

const defaultProfile = () => ({
  format: 'org.streamstation.next.profile',
  version: 1,
  device: { model: 'SS-550', keyCount: 15, columns: 5, rows: 3 },
  name: 'Funciones Windows',
  autoSwitchApplication: '',
  autoSwitchEnabled: false,
  activePage: 0,
  folderStack: [],
  pages: [{ name: '1', buttons: Array(15).fill(null) }]
});

const startupProfiles = { profiles: [defaultProfile()], activeProfileIndex: 0 };
const autoProfiles = createAutoProfileSession();
const startupProgressStartedAt = performance.now();
const defaultTheme = { preset: 'nebula', background: '#090d16', panel: '#151b2b', accent: '#8b5cf6' };
const themePresets = new Set(['nebula', 'cyber', 'sakura', 'matrix', 'custom']);

function normalizeTheme(value) {
  const hex = (candidate, fallback) => /^#[\da-f]{6}$/i.test(candidate || '') ? candidate.toLowerCase() : fallback;
  return {
    preset: themePresets.has(value?.preset) ? value.preset : defaultTheme.preset,
    background: hex(value?.background, defaultTheme.background),
    panel: hex(value?.panel, defaultTheme.panel),
    accent: hex(value?.accent, defaultTheme.accent),
  };
}

function readThemePreference() {
  try { return normalizeTheme(JSON.parse(localStorage.getItem(PREF_KEY) || 'null')?.theme); }
  catch { return { ...defaultTheme }; }
}

function readSinglePageRefresh() {
  try { return localStorage.getItem(SINGLE_PAGE_REFRESH_KEY) !== 'false'; }
  catch { return true; }
}

function readMetricsRefreshInterval() {
  try {
    const value = Number(localStorage.getItem(METRICS_REFRESH_KEY));
    return [1000, 2000, 5000].includes(value) ? value : 1000;
  } catch { return 1000; }
}

function applyTheme() {
  document.body.dataset.theme = state.theme.preset;
  if (state.theme.preset === 'custom') {
    document.body.style.setProperty('--bg', state.theme.background);
    document.body.style.setProperty('--panel2', state.theme.panel);
    document.body.style.setProperty('--accent', state.theme.accent);
    document.body.style.setProperty('--accent2', `color-mix(in srgb, ${state.theme.accent} 58%, white)`);
  } else {
    for (const property of ['--bg', '--panel2', '--accent', '--accent2']) document.body.style.removeProperty(property);
  }
}

function readLanguagePreference() {
  try {
    const saved = localStorage.getItem(PREF_KEY);
    if (saved === 'es' || saved === 'en') return saved;
    const preference = JSON.parse(saved || 'null');
    if (preference?.version === 1 && (preference.language === 'es' || preference.language === 'en')) return preference.language;
  } catch { /* Use the default language when storage is blocked or invalid. */ }
  return 'es';
}

function writeLanguagePreference(language) {
  if (language !== 'es' && language !== 'en') return false;
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify({ version: 1, language, physicalActionsEnabled: state.physicalActionsEnabled, theme: state.theme }));
  } catch { /* The Windows host remains the primary preference store. */ }
  return true;
}

function readPhysicalActionsPreference() {
  try {
    const preference = JSON.parse(localStorage.getItem(PREF_KEY) || 'null');
    return preference?.version === 1 && preference.physicalActionsEnabled === true;
  } catch { return false; }
}

function writePhysicalActionsPreference(enabled) {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify({ version: 1, language: state.lang, physicalActionsEnabled: enabled, theme: state.theme }));
  } catch { /* The Windows host remains the primary preference store. */ }
  return true;
}

function writeThemePreference(theme = state.theme) {
  state.theme = normalizeTheme(theme);
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify({ version: 1, language: state.lang, physicalActionsEnabled: state.physicalActionsEnabled, theme: state.theme }));
  } catch { /* The Windows host remains the primary preference store. */ }
  return true;
}

function readFavoriteActionIds() {
  try {
    const saved = JSON.parse(localStorage.getItem(FAVORITES_KEY) || '[]');
    return new Set(Array.isArray(saved) ? saved.filter((id) => typeof id === 'string' && id.length <= 160).slice(0, 100) : []);
  } catch { return new Set(); }
}

function writeFavoriteActionIds() {
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify([...state.favoriteActionIds].slice(0, 100)));
    return true;
  } catch { return false; }
}

const state = {
  lang: readLanguagePreference(),
  theme: readThemePreference(),
  physicalActionsEnabled: readPhysicalActionsPreference(),
  metricsRefreshIntervalMs: readMetricsRefreshInterval(),
  singlePageRefresh: readSinglePageRefresh(),
  profiles: startupProfiles.profiles,
  activeProfileIndex: startupProfiles.activeProfileIndex,
  profile: startupProfiles.profiles[startupProfiles.activeProfileIndex],
  selectedKey: 0,
  inspectorTab: 'actions',
  favoriteActionIds: readFavoriteActionIds(),
  category: 'all',
  query: '',
  actions: [],
  deviceIdentity: null,
  deviceError: '',
  deviceErrorCode: '',
  hidDevice: null,
  hidReportCount: 0,
  hidReports: [],
  physicalKeysDown: new Set(),
  physicalImageCache: new Map(),
  keyImageRenderCache: new WeakMap(),
  deviceOutputBusy: false,
  deckScreenSleeping: false,
  deckScreenSaverActive: false,
  screenSaverTimer: null,
  screenSaverFrameBusy: false,
  screenSaverFramePending: null,
  screenSaverGeneration: 0,
  deviceStatusBusy: false,
  pageImagesPending: false,
  nativeEventSource: null,
  metrics: { cpu: null, gpu: null, ram: null, down: null, up: null },
  metricHistory: [],
  weather: new Map(),
  weatherBusy: new Set(),
  weatherAirQualityBusy: new Set(),
  weatherPollTimer: null,
  metricPollTimer: null,
  clockPollTimer: null,
  lastClockImageMinute: '',
  metricImageTimer: null,
  lastMetricImageAt: 0,
  metricsFetchBusy: false,
  metricImagesBusy: false,
  metricImagesPending: false,
  builtInIconCatalog: null,
  tileDeletionBound: false,
};
let saveRevision = 0;
const keyFaceAssetIds = new WeakMap();
let nextKeyFaceAssetId = 0;
let persistenceTimer = null;
let persistenceBusy = false;
let persistenceWaiters = [];
let browserProfileBackupQueue = Promise.resolve();
let automaticPageSyncTimer = null;
let scheduledPage = null;
let navigationStartedAt = null;
let forceIndividualRefresh = false;
let restoreDisplayPending = false;
let deviceConnectSyncPending = false;
let deviceRuntimeSyncTimer = null;
let deviceRuntimeSyncBusy = false;
let deviceRuntimeSyncPending = false;
let deviceRuntimeSyncRetryMs = 1000;
let iconPickerTarget = null;
let iconPickerBackgroundDraft = null;
let tileDesignClipboard = null;
const automaticPageSyncDelayMs = 140;
const deviceRuntimeSyncDelayMs = 50;
const profilePersistenceDelayMs = 120;

function readProfiles() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (Array.isArray(saved?.profiles) && saved.profiles.length) {
      const profiles = saved.profiles.filter((profile) => profile?.format === 'org.streamstation.next.profile' && Array.isArray(profile.pages) && profile.pages.length >= 1 && profile.pages.length <= 10);
      if (profiles.length) {
        profiles.forEach(normalizeProfileButtonSizes);
        return { profiles, activeProfileIndex: Math.min(Math.max(0, Number(saved.activeProfileIndex) || 0), profiles.length - 1) };
      }
    }
    if (saved?.format === 'org.streamstation.next.profile' && Array.isArray(saved.pages) && saved.pages.length >= 1 && saved.pages.length <= 10) {
      normalizeProfileButtonSizes(saved);
      return { profiles: [saved], activeProfileIndex: 0 };
    }
  } catch { /* Use a fresh profile if browser storage is unavailable or malformed. */ }
  return { profiles: [defaultProfile()], activeProfileIndex: 0 };
}

const t = (key, values = {}) => Object.entries(values).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, v), words[state.lang]?.[key] || words.es[key] || key);
const currentPage = () => state.profile.pages[state.profile.activePage];
const currentButton = () => currentPage()?.buttons[state.selectedKey] || null;
const definition = (id) => state.actions.find((action) => action.id === id);

// Page IDs are local to each profile. A restored backup may contain links
// between several profiles whose original IDs are already in use.
function prepareNavigationIds(profiles, existing = []) {
  const used = new Set(existing.map((profile) => profile.navigationId));
  const remapped = new Map();
  for (const profile of profiles) {
    const original = profile.navigationId;
    if (typeof original !== 'string' || !original || used.has(original)) {
      profile.navigationId = crypto.randomUUID();
      if (original && !remapped.has(original)) remapped.set(original, profile.navigationId);
    }
    used.add(profile.navigationId);
    const pageIds = new Set();
    for (const page of profile.pages) {
      if (typeof page.navigationId !== 'string' || !page.navigationId || pageIds.has(page.navigationId)) {
        page.navigationId = crypto.randomUUID();
      }
      pageIds.add(page.navigationId);
    }
  }
  if (!remapped.size) return;
  for (const profile of profiles) {
    for (const page of profile.pages) {
      for (const button of page.buttons) {
        if (button?.actionId !== 'profile.gotoProfile') continue;
        const target = remapped.get(button.config?.profileId);
        if (target) button.config.profileId = target;
      }
    }
  }
}

function profileDestination(config) {
  const profile = state.profiles.find((item) => item.navigationId === config?.profileId);
  const pageIndex = profile?.pages.findIndex((page) => page.navigationId === config?.pageId) ?? -1;
  return { profile, pageIndex };
}

function navigateFromTile(button, physicalKey) {
  const actionId = button?.actionId;
  if (!isProfileNavigationAction(actionId)) return false;
  if (actionId === 'profile.gotoProfile') {
    const { profile, pageIndex } = profileDestination(button.config);
    if (!profile || pageIndex < 0) {
      showToast(t('missingProfileDestination'));
      return false;
    }
    state.activeProfileIndex = state.profiles.indexOf(profile);
    state.profile = profile;
    profile.activePage = pageIndex;
    profile.folderStack = [];
    state.selectedKey = 0;
    state.inspectorTab = 'actions';
    saveProfile();
    renderAll();
    return true;
  }
  const navigation = actionId === 'profile.folder' ? 'folder' : actionId === 'profile.folderBack' ? 'folder-back' : 'page';
  const direction = actionId === 'profile.previousPage' ? 'previous' : actionId === 'profile.nextPage' ? 'next' : undefined;
  return applyProfileNavigation({ navigation, targetPage: button.config?.pageIndex, direction, physicalKey });
}

function applyProfileNavigation({ navigation = 'page', targetPage, direction, physicalKey = state.selectedKey + 1 } = {}) {
  const pages = state.profile.pages || [];
  const count = pages.length;
  if (!count) return false;
  state.profile.folderStack = Array.isArray(state.profile.folderStack) ? state.profile.folderStack : [];
  if (navigation === 'folder-back' || navigation === 'back') {
    const entry = state.profile.folderStack.pop();
    if (!entry || !Number.isInteger(entry.fromPage) || entry.fromPage < 0 || entry.fromPage >= count) return false;
    state.profile.activePage = entry.fromPage;
  } else if (navigation === 'folder') {
    const target = Number(targetPage);
    if (!Number.isInteger(target) || target < 0 || target >= count) {
      showToast(count < 2 ? t('folderAddPageHint') : t('folderDestinationHint'));
      return false;
    }
    if (target === state.profile.activePage) {
      showToast(count < 2 ? t('folderAddPageHint') : t('folderChooseDifferentPage'));
      return false;
    }
    if (state.profile.folderStack.length >= 10) {
      showToast(t('folderDepthLimit'));
      return false;
    }
    state.profile.folderStack.push({ fromPage: state.profile.activePage, targetPage: target, folderKey: Math.max(0, Math.min(14, Number(physicalKey) - 1)) });
    state.profile.activePage = target;
  } else {
    const target = Number(targetPage);
    if (Number.isInteger(target) && target >= 0 && target < count) state.profile.activePage = target;
    else if (direction === 'previous' || direction === 'next') {
      const step = direction === 'previous' ? -1 : 1;
      state.profile.activePage = (state.profile.activePage + step + count) % count;
    } else return false;
    state.profile.folderStack = [];
  }
  state.selectedKey = 0;
  saveProfile();
  renderActivePage();
  return true;
}

function buttonDeckText(button) {
  if (!button) return '';
  if (button.titleCleared === true) return '';
  if (typeof button.title === 'string' && button.title.trim()) return button.title;
  if (providerOf(button)) return providerOf(button) === 'codex' ? 'Codex' : 'Claude';
  if (button.actionId === 'star.panel') return panelName(button.config || {},state.lang);
  if (button.actionId === 'profile.gotoProfile') {
    const { profile, pageIndex } = profileDestination(button.config);
    if (profile && pageIndex >= 0) return profile.pages.length > 1 ? `${profile.name} · ${pageIndex + 1}` : profile.name;
  }
  if (button.actionId === 'system.openFolder') {
    const folderPath = String(button.config?.path || '').trim();
    const folderName = folderPath.split(/[\\/]/).filter(Boolean).at(-1);
    if (folderName) return folderName.slice(0, 40);
  }
  if (button.actionId === 'system.open') {
    if (typeof button.config?.applicationName === 'string' && button.config.applicationName.trim()) return button.config.applicationName.trim().slice(0, 40);
    const target = String(button.config?.target || '').trim();
    const selectedName = target.split(/[\\/]/).filter(Boolean).at(-1)?.replace(/\.[^.]+$/, '');
    if (selectedName) return selectedName.slice(0, 40);
  }
  const action = definition(button.actionId);
  return localizedText(action?.name, button.legacy?.label || '');
}

function buttonDeckDisplayText(button) {
  return button?.showTitle === false ? '' : buttonDeckText(button);
}

function deckTitleLines(value, maxCharacters = 13) {
  const lines = [];
  let line = '';
  for (const word of String(value || '').trim().split(/\s+/).filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word;
    if (candidate.length > maxCharacters && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function tileAccentColor(button) {
  const palette = {
    auto: null,
    cyan: '#55d6e8',
    violet: '#a987ff',
    green: '#59d895',
    amber: '#ffb454',
    rose: '#ff6f91'
  };
  if (button?.actionId === 'system.metric' && button.config?.metric !== 'net') {
    const threshold = Number(button.config?.alertThreshold);
    const metric = button.config?.metric || 'cpu';
    const reading = metric === 'ram' ? Number(state.metrics.ram?.percent) : Number(state.metrics[metric]);
    if (Number.isFinite(threshold) && threshold >= 1 && Number.isFinite(reading) && reading >= threshold) return '#ff5964';
  }
  const chosen = palette[button?.config?.accentColor];
  if (chosen) return chosen;
  if (button?.actionId === 'system.metric') {
    return ({ cpu: '#59d895', gpu: '#a987ff', ram: '#54c8ee', net: '#ffb454' })[button.config?.metric || 'cpu'] || '#59d895';
  }
  if (button?.actionId === 'system.weather') {
    const weather = state.weather.get(String(button.config?.city || '').trim());
    if (button.config?.layout === 'air-quality') return airQualityAccent(airQualityValue(weather, button), button.config?.aqiStandard);
    return weatherCodeAccent(weatherSelectedDay(weather, button)?.code ?? weather?.code);
  }
  return button?.actionId === 'system.clock' ? '#74b6ff' : '#6fc9ff';
}

function tileActionIconColor(button, action) {
  if (button?.actionId && !action) return '#e5b964';
  return getComputedStyle(document.body).getPropertyValue('--accent2').trim() || '#c4b5fd';
}

function tileTextColor(button) {
  const color = typeof button?.textColor === 'string' ? button.textColor.trim() : '';
  return /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : null;
}

function tilePartScale(button, part) {
  const scale = Number(button?.tileSizes?.[part]);
  return Number.isFinite(scale) && scale > 0 ? Math.max(0.5, Math.min(2.5, scale)) : 1;
}

function tileBaseTextScale(button) {
  return Math.max(14, Math.min(36, Number(button?.textSize) || 22)) / 22;
}

function tilePartCssScale(button, part) {
  return tilePartScale(button, part) * (part === 'icon' || part === 'title' ? 1 : tileBaseTextScale(button));
}

function tilePreviewSizes(button, viewportWidth = window.innerWidth) {
  const { width, height } = buttonSize(button);
  const visualScale = Math.max(width, height);
  const resized = width > 1 || height > 1;
  const weatherLayout = button?.config?.layout || 'summary';
  const clockDateMode = button?.config?.showDate === true || button?.config?.displayMode === 'date';
  const clock12Hour = button?.config?.hourFormat === false || button?.config?.hourFormat === '12h';
  const clampVw = (min, vw, max) => Math.min(max, Math.max(min, viewportWidth * vw / 100));
  const titleTextSize = Math.max(14, Math.min(36, Number(button?.textSize) || 22));
  return {
    title: titleTextSize / 2.2,
    keyIcon: Math.min(100, 50 + 12 * (visualScale - 1)),
    tileIcon: Math.min(44, 30 + 6 * (visualScale - 1)),
    metricValue: Math.min(resized ? 64 : 46, (resized ? 23 : 18) + (resized ? 12 : 9) * visualScale),
    metricNet: Math.min(20, 12 + 1.5 * visualScale),
    metricCompactValue: clampVw(27, 5.4, 48),
    metricCompactNet: clampVw(11, 2.2, 18),
    metricRingValue: clampVw(12, 2.4, 19),
    metricRingSize: clampVw(52, 11, 70),
    clockDial: Math.min(98, 70 + 8 * (visualScale - 1)),
    clockValue: Math.min(clockDateMode ? 17 : 52, clockDateMode ? 11 + 1.2 * visualScale : clock12Hour ? 12 + 4 * visualScale : 20 + 10 * visualScale),
    weatherValue: weatherLayout === 'compact' ? clampVw(29, 5.7, 48) : weatherLayout === 'icon' ? clampVw(20, 4, 30) : clampVw(24, 5, 42),
    weatherIcon: 42,
    weatherLocation: weatherLayout === 'icon' ? 8 : 9,
    weatherCondition: ['forecast', 'thermal'].includes(weatherLayout) ? 8 : 11,
  };
}

function tileCanvasFont(button, cssPixels, part = 'value', tileHeight = 1) {
  const scale = part === 'icon' ? tilePartScale(button, part) : tilePartCssScale(button, part);
  return Math.round(cssPixels * 3 * scale / Math.max(1, tileHeight));
}

function fillCanvasTextToWidth(context, text, x, y, maxWidth, minimumPixels = 12) {
  const originalFont = context.font;
  const parsedSize = Number.parseFloat(originalFont.match(/([\d.]+)px/)?.[1] || '16');
  const measuredWidth = context.measureText(String(text)).width;
  if (measuredWidth > maxWidth && measuredWidth > 0) {
    const fittedSize = Math.max(minimumPixels, parsedSize * maxWidth / measuredWidth * 0.96);
    context.font = originalFont.replace(/[\d.]+px/, `${fittedSize.toFixed(2)}px`);
  }
  context.fillText(String(text), x, y);
  context.font = originalFont;
}

let tilePreviewScaleObserver = null;
let tileTextMeasureContext = null;
function updateTilePreviewScales(grid = document.querySelector('#keyGrid')) {
  if (!grid) return;
  grid.querySelectorAll('.deck-key[data-key-index]').forEach((tile) => {
    const button = currentPage()?.buttons[Number(tile.dataset.keyIndex)];
    const size = buttonSize(button);
    const bounds = (tile.querySelector('.key-display') || tile).getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const scale = Math.max(0.25, Math.min(3, bounds.width / (100 * size.width), bounds.height / (100 * size.height)));
    tile.style.setProperty('--tile-preview-scale', scale.toFixed(3));
    fitClockPreviewText(tile);
  });
}

function fitClockPreviewText(tile) {
  const value = tile?.querySelector('.clock-value');
  if (!value || tile.classList.contains('clock-analog-layout')) return;
  tileTextMeasureContext ||= document.createElement('canvas').getContext('2d');
  if (!tileTextMeasureContext) return;
  // Always measure at the unscaled size. Measuring after applying the previous
  // fit value feeds the shrink factor back into the next calculation and makes
  // clock/date text oscillate as the preview refreshes.
  value.style.setProperty('--clock-fit', '1');
  const computed = getComputedStyle(value);
  tileTextMeasureContext.font = `${computed.fontWeight} ${computed.fontSize} ${computed.fontFamily}`;
  const text = value.textContent || '';
  const glyphWidth = tileTextMeasureContext.measureText(text).width;
  const letterSpacing = Number.parseFloat(computed.letterSpacing) || 0;
  const textWidth = glyphWidth + Math.max(0, text.length - 1) * letterSpacing;
  const availableWidth = Math.max(0, value.clientWidth - 4);
  const fit = textWidth > 0 ? Math.max(0.45, Math.min(1, 0.96 * availableWidth / textWidth)) : 1;
  value.style.setProperty('--clock-fit', fit.toFixed(3));
}

function drawMetricNetworkIcon(context, x, centerY, size, color) {
  const downX = x + size * 0.34;
  const upX = x + size * 0.68;
  const top = centerY - size * 0.38;
  const bottom = centerY + size * 0.38;
  const head = size * 0.18;
  context.save();
  context.strokeStyle = color;
  context.lineWidth = Math.max(3, size * 0.075);
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.beginPath();
  context.moveTo(downX, top);
  context.lineTo(downX, bottom);
  context.moveTo(downX - head, bottom - head);
  context.lineTo(downX, bottom);
  context.lineTo(downX + head, bottom - head);
  context.moveTo(upX, bottom);
  context.lineTo(upX, top);
  context.moveTo(upX - head, top + head);
  context.lineTo(upX, top);
  context.lineTo(upX + head, top + head);
  context.stroke();
  context.restore();
}

function observeTilePreviewScale(grid) {
  if (tilePreviewScaleObserver || typeof ResizeObserver !== 'function') return;
  tilePreviewScaleObserver = new ResizeObserver(() => updateTilePreviewScales(grid));
  tilePreviewScaleObserver.observe(grid);
}

function buttonHasAssignedContent(button) {
  if (!button || typeof button !== 'object') return false;
  const size = buttonSize(button);
  return Boolean(button.actionId
    || (typeof button.title === 'string' && button.title.trim())
    || (typeof button.icon === 'string' && button.icon.trim())
    || (typeof button.imageRef === 'string' && button.imageRef.trim())
    || normalizeTileBackground(button.background)
    || size.width > 1
    || size.height > 1
    || (typeof button.legacy?.label === 'string' && button.legacy.label.trim()));
}

function buttonSize(button) {
  return {
    width: Math.min(5, Math.max(1, Number.isInteger(button?.size?.width) ? button.size.width : 1)),
    height: Math.min(3, Math.max(1, Number.isInteger(button?.size?.height) ? button.size.height : 1))
  };
}

function physicalKeysForButton(page, anchor) {
  const { width, height } = buttonSize(page?.buttons?.[anchor]);
  const left = anchor % 5;
  const top = Math.floor(anchor / 5);
  const keys = [];
  for (let y = top; y < top + height && y < 3; y += 1) {
    for (let x = left; x < left + width && x < 5; x += 1) keys.push(y * 5 + x);
  }
  return keys;
}

function buttonAnchorAt(page, cell) {
  if (!Number.isInteger(cell) || cell < 0 || cell >= 15) return null;
  const x = cell % 5;
  const y = Math.floor(cell / 5);
  for (let anchor = 0; anchor < 15; anchor += 1) {
    const button = page?.buttons?.[anchor];
    if (!button) continue;
    const size = buttonSize(button);
    const left = anchor % 5;
    const top = Math.floor(anchor / 5);
    if (x >= left && x < left + size.width && y >= top && y < top + size.height) return { anchor, button };
  }
  return null;
}

function canPlaceButtonSize(page, anchor, size) {
  const left = anchor % 5;
  const top = Math.floor(anchor / 5);
  if (left + size.width > 5 || top + size.height > 3) return false;
  for (let cell = 0; cell < 15; cell += 1) {
    if (cell === anchor || !page?.buttons?.[cell]) continue;
    const other = buttonSize(page.buttons[cell]);
    const otherLeft = cell % 5;
    const otherTop = Math.floor(cell / 5);
    if (left < otherLeft + other.width && left + size.width > otherLeft && top < otherTop + other.height && top + size.height > otherTop) return false;
  }
  return true;
}

function moveTile(page, fromCell, toCell) {
  const source = buttonAnchorAt(page, fromCell);
  const destination = buttonAnchorAt(page, toCell);
  if (!source || source.anchor === destination?.anchor) return { moved: false, reason: 'same' };

  const sourceSize = buttonSize(source.button);
  const targetButton = destination?.button || null;
  const targetSize = targetButton ? buttonSize(targetButton) : null;
  const candidate = page.buttons.slice();
  for (const cell of physicalKeysForButton(page, source.anchor)) candidate[cell] = null;
  if (destination) {
    for (const cell of physicalKeysForButton(page, destination.anchor)) candidate[cell] = null;
  }

  if (!canPlaceButtonSize({ buttons: candidate }, destination?.anchor ?? toCell, sourceSize)) {
    return { moved: false, reason: 'space' };
  }
  candidate[destination?.anchor ?? toCell] = source.button;

  if (destination) {
    if (!canPlaceButtonSize({ buttons: candidate }, source.anchor, targetSize)) return { moved: false, reason: 'space' };
    candidate[source.anchor] = targetButton;
  }

  page.buttons = candidate;
  return { moved: true, anchor: destination?.anchor ?? toCell };
}

function normalizePageButtonSizes(page) {
  for (let anchor = 0; anchor < 15; anchor += 1) {
    const button = page.buttons[anchor];
    if (!button) continue;
    const size = buttonSize(button);
    if (canPlaceButtonSize(page, anchor, size)) {
      if (size.width === 1 && size.height === 1) delete button.size;
      else button.size = size;
    } else delete button.size;
  }
}

function normalizeProfileButtonSizes(profile) {
  const pages = profile.pages || [];
  for (const [pageIndex, page] of pages.entries()) {
    page.buttons = Array.from({ length: 15 }, (_, index) => page.buttons?.[index] || null);
    for (const button of page.buttons) {
      if (button && Number.isFinite(Number(button.textSize))) button.textSize = Math.max(14, Math.min(36, Number(button.textSize)));
      if (button?.tileSizes && typeof button.tileSizes === 'object') {
        for (const part of ['title', 'value', 'detail', 'location', 'condition', 'icon']) {
          const scale = Number(button.tileSizes[part]);
          if (Number.isFinite(scale)) button.tileSizes[part] = Math.max(0.5, Math.min(1.8, scale));
          else delete button.tileSizes[part];
        }
        if (!Object.keys(button.tileSizes).length) delete button.tileSizes;
      }
      if (!button) continue;
      if (['profile.nextPage', 'profile.previousPage'].includes(button.actionId)) {
        const step = button.actionId === 'profile.previousPage' ? -1 : 1;
        button.actionId = 'profile.gotoPage';
        button.config = { ...(button.config || {}), pageIndex: (pageIndex + step + pages.length) % pages.length };
      }
      if (button.actionId === 'profile.gotoPage' || button.actionId === 'profile.folder') {
        button.config ||= {};
        const target = Number(button.config.pageIndex);
        button.config.pageIndex = Number.isInteger(target) ? Math.min(Math.max(target, 0), pages.length - 1) : 0;
      }
    }
    normalizePageButtonSizes(page);
  }
  profile.activePage = Math.min(Math.max(0, Number(profile.activePage) || 0), Math.max(0, pages.length - 1));
  const stack = Array.isArray(profile.folderStack) ? profile.folderStack.slice(0, 10) : [];
  const validStack = [];
  for (const entry of stack) {
    const fromPage = Number(entry?.fromPage);
    const targetPage = Number(entry?.targetPage);
    const folderKey = Number(entry?.folderKey);
    if (!Number.isInteger(fromPage) || !Number.isInteger(targetPage) || fromPage < 0 || targetPage < 0 || fromPage >= pages.length || targetPage >= pages.length || fromPage === targetPage || (validStack.length && fromPage !== validStack.at(-1).targetPage)) break;
    validStack.push({ fromPage, targetPage, folderKey: Number.isInteger(folderKey) ? Math.min(Math.max(folderKey, 0), 14) : 0 });
  }
  profile.folderStack = validStack.at(-1)?.targetPage === profile.activePage ? validStack : [];
}

function formatMetricValueFrom(metrics, metric) {
  if (metric === 'net') {
    const down = Number.isFinite(metrics.down) ? formatRate(metrics.down) : '—';
    const up = Number.isFinite(metrics.up) ? formatRate(metrics.up) : '—';
    return `↓ ${down}\n↑ ${up}`;
  }
  const value = metrics[metric];
  if (metric === 'ram') return value ? `${Math.round(value.percent)}%` : '—';
  return Number.isFinite(value) ? `${Math.round(value)}%` : '—';
}

function formatMetricValue(metric) {
  return formatMetricValueFrom(state.metrics, metric);
}

const metricHistoryLimit = 60;
const metricHistoryWindowMs = 60_000;
const metricSvgNamespace = 'http://www.w3.org/2000/svg';

function recentMetricHistory(history = state.metricHistory, now = Date.now()) {
  const cutoff = now - metricHistoryWindowMs;
  return history.filter((sample) => Number.isFinite(sample.timestamp) && sample.timestamp >= cutoff && sample.timestamp <= now);
}

function metricHistoryDatasets(metric, history = state.metricHistory, accent = '#59d895') {
  const recent = recentMetricHistory(history);
  if (metric === 'net') return [
    { values: recent.map((sample) => sample.down), color: accent },
    { values: recent.map((sample) => sample.up), color: '#54c8ee' },
  ];
  const key = metric === 'ram' ? 'ram' : metric;
  return [{ values: recent.map((sample) => sample[key]), color: accent }];
}

function metricHistorySignature(metric, history = state.metricHistory) {
  return JSON.stringify(metricHistoryDatasets(metric, history).map(({ values }) => values));
}

function metricHistoryPoints(values, maxValue, width, height, padding = 3) {
  const points = values.length ? values : [0];
  return points.map((value, index) => {
    const x = padding + (points.length < 2 ? width - padding * 2 : index * (width - padding * 2) / (points.length - 1));
    const y = height - padding - Math.max(0, Math.min(1, Number(value) / maxValue)) * (height - padding * 2);
    return [x, y];
  });
}

function updateMetricHistoryChart(chart, metric, accent) {
  if (!chart) return;
  const svg = document.createElementNS(metricSvgNamespace, 'svg');
  svg.setAttribute('viewBox', '0 0 120 42');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  for (const y of [4, 21, 38]) {
    const grid = document.createElementNS(metricSvgNamespace, 'line');
    grid.setAttribute('x1', '0'); grid.setAttribute('x2', '120');
    grid.setAttribute('y1', String(y)); grid.setAttribute('y2', String(y));
    grid.setAttribute('stroke', '#ffffff'); grid.setAttribute('stroke-opacity', '.13');
    grid.setAttribute('stroke-width', '1'); svg.append(grid);
  }
  const datasets = metricHistoryDatasets(metric, state.metricHistory, accent);
  const maxValue = metric === 'net'
    ? Math.max(1, ...datasets.flatMap(({ values }) => values))
    : 100;
  for (const dataset of datasets) {
    const points = metricHistoryPoints(dataset.values, maxValue, 120, 42, 3);
    const line = document.createElementNS(metricSvgNamespace, 'polyline');
    line.setAttribute('points', points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '));
    line.setAttribute('fill', 'none'); line.setAttribute('stroke', dataset.color);
    line.setAttribute('stroke-width', '2.2'); line.setAttribute('stroke-linecap', 'round');
    line.setAttribute('stroke-linejoin', 'round'); svg.append(line);
  }
  chart.replaceChildren(svg);
}

function drawMetricHistoryChart(context, metric, x, y, width, height, accent) {
  const datasets = metricHistoryDatasets(metric, state.metricHistory, accent);
  const maxValue = metric === 'net'
    ? Math.max(1, ...datasets.flatMap(({ values }) => values))
    : 100;
  context.save();
  context.strokeStyle = '#ffffff24'; context.lineWidth = 2;
  for (const fraction of [0, 0.5, 1]) {
    const lineY = y + height * fraction;
    context.beginPath(); context.moveTo(x, lineY); context.lineTo(x + width, lineY); context.stroke();
  }
  for (const dataset of datasets) {
    const points = metricHistoryPoints(dataset.values, maxValue, width, height, 4);
    context.beginPath();
    points.forEach(([pointX, pointY], index) => {
      if (index === 0) context.moveTo(x + pointX, y + pointY);
      else context.lineTo(x + pointX, y + pointY);
    });
    context.strokeStyle = dataset.color; context.lineWidth = 5;
    context.lineCap = 'round'; context.lineJoin = 'round';
    context.shadowColor = dataset.color; context.shadowBlur = 8;
    context.stroke(); context.shadowBlur = 0;
  }
  context.restore();
}

function metricTileDisplaySignature(metrics) {
  const buttons = currentPage()?.buttons || [];
  return JSON.stringify(buttons.flatMap((button, anchor) => {
    if (button?.actionId !== 'system.metric') return [];
    const metric = button.config?.metric || 'cpu';
    const presentation = button.config?.presentation || 'dashboard';
    if (metric === 'net') {
      const down = Number.isFinite(metrics.down) ? metrics.down : 0;
      const up = Number.isFinite(metrics.up) ? metrics.up : 0;
      const total = Math.max(down, up, 1);
      return [[anchor, metric, presentation, formatMetricValueFrom(metrics, metric), Math.round(248 * down / total), tileAccentColor(button), ...(presentation === 'history' ? [metricHistorySignature(metric)] : [])]];
    }
    const value = metrics[metric];
    const numeric = metric === 'ram' ? Number(metrics.ram?.percent) : Number(value);
    const barPixels = Math.round(248 * Math.max(0, Math.min(100, Number.isFinite(numeric) ? numeric : 0)) / 100);
    const detail = metric === 'ram' && metrics.ram
      ? `${formatBytes(metrics.ram.used)} / ${formatBytes(metrics.ram.total)}`
      : t('metricLive');
    return [[anchor, metric, presentation, formatMetricValueFrom(metrics, metric), barPixels, detail, tileAccentColor(button), ...(presentation === 'history' ? [metricHistorySignature(metric)] : [])]];
  }));
}

function formatRate(bytesPerSecond) {
  const units = ['B/s', 'KB/s', 'MB/s', 'GB/s'];
  let value = Math.max(0, bytesPerSecond);
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

function formatBytes(bytes) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = Math.max(0, Number(bytes) || 0);
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
  return `${value >= 100 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`;
}

function pageMetricKinds() {
  const supported = new Set(['cpu', 'gpu', 'ram', 'net']);
  return [...new Set((currentPage()?.buttons || [])
    .filter((button) => button?.actionId === 'system.metric')
    .map((button) => button.config?.metric || 'cpu')
    .filter((metric) => supported.has(metric)))];
}

function pageHasMetricTiles() {
  return pageMetricKinds().length > 0;
}

function pageHasClockTiles() {
  return (currentPage()?.buttons || []).some((button) => button?.actionId === 'system.clock');
}

function pageWeatherTiles() {
  return (currentPage()?.buttons || []).map((button, index) => ({ button, index })).filter(({ button }) => button?.actionId === 'system.weather');
}

function weatherCodeLabel(code) {
  if ([0].includes(code)) return state.lang === 'es' ? 'Despejado' : 'Clear';
  if ([1, 2, 3].includes(code)) return state.lang === 'es' ? 'Nublado' : 'Cloudy';
  if ([45, 48].includes(code)) return state.lang === 'es' ? 'Niebla' : 'Fog';
  if ([51, 53, 55, 56, 57].includes(code)) return state.lang === 'es' ? 'Llovizna' : 'Drizzle';
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return state.lang === 'es' ? 'Lluvia' : 'Rain';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return state.lang === 'es' ? 'Nieve' : 'Snow';
  if ([95, 96, 99].includes(code)) return state.lang === 'es' ? 'Tormenta' : 'Storm';
  return state.lang === 'es' ? 'Clima' : 'Weather';
}

function weatherIconName(code, isDay = true, windSpeed = null) {
  if ([0, 1, 2, 3].includes(code) && Number.isFinite(windSpeed) && windSpeed >= 40) return 'viento';
  if (code === 0) return isDay ? 'soleado' : 'noche-despejada';
  if ([1, 2].includes(code)) return isDay ? 'parcialmente-nublado' : 'noche-nublada';
  if (code === 3) return isDay ? 'nublado' : 'noche-nublada';
  if ([45, 48].includes(code)) return 'niebla';
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return 'lluvia';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'nieve';
  if ([95, 96, 99].includes(code)) return 'tormenta';
  return 'parcialmente-nublado';
}

function weatherIconSrc(weather, button) {
  const day = weatherSelectedDay(weather, button);
  const name = weatherIconName(day?.code ?? weather?.code, day ? true : weather?.isDay !== false, day?.windSpeed ?? weather?.windSpeed);
  return `/icons/weather_solo/svg/${name}.svg`;
}

function weatherCodeAccent(code) {
  if (code === 0) return '#ffb454';
  if ([1, 2].includes(code)) return '#64cfff';
  if ([3, 45, 48].includes(code)) return '#9aaec5';
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return '#5aa8ff';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return '#b6e7ff';
  if ([95, 96, 99].includes(code)) return '#a987ff';
  return '#6fc9ff';
}

function weatherTemperature(weather, button) {
  const day = weatherSelectedDay(weather, button);
  const temperature = Number.isFinite(day?.high) ? day.high : weather?.temperature;
  if (!Number.isFinite(temperature)) return '—°';
  const fahrenheit = button?.config?.temperatureUnit === 'fahrenheit';
  const value = Math.round(fahrenheit ? temperature * 9 / 5 + 32 : temperature);
  return `${value}°${fahrenheit ? 'F' : 'C'}`;
}

function weatherSelectedDay(weather, button) {
  if (button?.config?.layout !== 'forecast' || !Array.isArray(weather?.daily)) return null;
  const offset = Math.max(0, Math.min(6, Number(button.config?.forecastOffset) || 0));
  return weather.daily[offset] || null;
}

function weatherTileLocationLabel(weather, button) {
  const city = weather?.city || String(button?.config?.city || '');
  const day = weatherSelectedDay(weather, button);
  if (!day) return city;
  const offset = Math.max(0, Math.min(6, Number(button.config?.forecastOffset) || 0));
  const date = day.date ? new Date(`${day.date}T12:00:00`) : null;
  const dayLabel = offset === 0
    ? (state.lang === 'es' ? 'Hoy' : 'Today')
    : date && Number.isFinite(date.getTime())
      ? new Intl.DateTimeFormat(state.lang === 'es' ? 'es' : 'en', { weekday: 'short' }).format(date)
      : (state.lang === 'es' ? `Día ${offset + 1}` : `Day ${offset + 1}`);
  return `${city} · ${dayLabel}`;
}

function weatherTemperatureValue(value, button) {
  if (!Number.isFinite(value)) return '—°';
  const fahrenheit = button?.config?.temperatureUnit === 'fahrenheit';
  const temperature = Math.round(fahrenheit ? value * 9 / 5 + 32 : value);
  return `${temperature}°`;
}

function finiteApiNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function airQualityValue(weather, button) {
  const field = button?.config?.aqiStandard === 'us' ? 'usAqi' : 'europeanAqi';
  const value = finiteApiNumber(weather?.airQuality?.[field]);
  return value === null ? null : Math.max(0, Math.round(value));
}

function airQualityLabel(value, standard = 'european') {
  if (!Number.isFinite(value)) return state.lang === 'es' ? 'Sin datos' : 'Unavailable';
  if (standard === 'us') {
    if (value <= 50) return state.lang === 'es' ? 'Buena' : 'Good';
    if (value <= 100) return state.lang === 'es' ? 'Moderada' : 'Moderate';
    if (value <= 150) return state.lang === 'es' ? 'Riesgo para grupos sensibles' : 'Sensitive groups';
    if (value <= 200) return state.lang === 'es' ? 'Insalubre' : 'Unhealthy';
    if (value <= 300) return state.lang === 'es' ? 'Muy insalubre' : 'Very unhealthy';
    return state.lang === 'es' ? 'Peligrosa' : 'Hazardous';
  }
  if (value <= 20) return state.lang === 'es' ? 'Buena' : 'Good';
  if (value <= 40) return state.lang === 'es' ? 'Aceptable' : 'Fair';
  if (value <= 60) return state.lang === 'es' ? 'Moderada' : 'Moderate';
  if (value <= 80) return state.lang === 'es' ? 'Mala' : 'Poor';
  if (value <= 100) return state.lang === 'es' ? 'Muy mala' : 'Very poor';
  return state.lang === 'es' ? 'Extremadamente mala' : 'Extremely poor';
}

function airQualityAccent(value, standard = 'european') {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '#6fc9ff';
  const aqi = Number(value);
  if (standard === 'us') {
    if (aqi <= 50) return '#00e400';
    if (aqi <= 100) return '#ffff00';
    if (aqi <= 150) return '#ff7e00';
    if (aqi <= 200) return '#ff0000';
    if (aqi <= 300) return '#8f3f97';
    return '#7e0023';
  }
  if (aqi <= 20) return '#59d895';
  if (aqi <= 40) return '#c6df59';
  if (aqi <= 60) return '#ffb454';
  if (aqi <= 80) return '#ff795c';
  if (aqi <= 100) return '#ff5964';
  return '#c77dff';
}

function weatherValueLabel(weather, button) {
  if (button?.config?.layout === 'forecast') {
    const day = weatherSelectedDay(weather, button) || weather;
    return `${weatherTemperatureValue(day?.high, button)} / ${weatherTemperatureValue(day?.low, button)}`;
  }
  return button?.config?.layout === 'air-quality'
    ? String(airQualityValue(weather, button) ?? '—')
    : weatherTemperature(weather, button);
}

function airQualityDetail(weather) {
  const pm25 = finiteApiNumber(weather?.airQuality?.pm25);
  if (pm25 === null) return state.lang === 'es' ? 'PM2.5 —' : 'PM2.5 —';
  const rounded = Math.round(pm25 * 10) / 10;
  return `PM2.5 ${rounded} µg/m³`;
}

function weatherDetailLabel(weather, button) {
  if (!weather) return state.lang === 'es' ? 'Cargando clima…' : 'Loading weather…';
  if (button?.config?.layout === 'air-quality') return airQualityLabel(airQualityValue(weather, button), button.config?.aqiStandard);
  if (button?.config?.layout === 'forecast') {
    const day = weatherSelectedDay(weather, button) || weather;
    const precipitation = Number.isFinite(day.precipitationProbability) ? `${Math.round(day.precipitationProbability)}%` : '—%';
    return state.lang === 'es' ? `Lluvia ${precipitation}` : `Rain ${precipitation}`;
  }
  if (button?.config?.layout === 'thermal') {
    const feelsLike = weatherTemperatureValue(weather.apparentTemperature, button);
    const uv = Number.isFinite(weather.uvIndex) ? Math.round(weather.uvIndex) : '—';
    return state.lang === 'es' ? `Sens. ${feelsLike} · UV ${uv}` : `Feels ${feelsLike} · UV ${uv}`;
  }
  if (button?.config?.layout === 'humidity' && Number.isFinite(weather.humidity)) {
    return `${state.lang === 'es' ? 'Humedad' : 'Humidity'} ${Math.round(weather.humidity)}%`;
  }
  return weatherCodeLabel(weather.code);
}

function weatherDataSignature(weather) {
  if (!weather) return '';
  const { fetchedAt, airQualityFetchedAt, ...data } = weather;
  return JSON.stringify(data);
}

async function refreshWeatherTiles() {
  if (state.deckScreenSleeping || state.deckScreenSaverActive) return;
  const tiles = pageWeatherTiles();
  await Promise.all(tiles.map(async ({ button, index }) => {
    const city = String(button.config?.city || '').trim();
    if (!city || state.weatherBusy.has(city)) return;
    const cached = state.weather.get(city);
    if (cached && Date.now() - cached.fetchedAt < weatherRefreshIntervalMs) return;
    state.weatherBusy.add(city);
    try {
      let geo = Number.isFinite(cached?.latitude) && Number.isFinite(cached?.longitude)
        ? { latitude: cached.latitude, longitude: cached.longitude, name: cached.city }
        : null;
      if (!geo) {
        const geocodeUrl = new URL('https://geocoding-api.open-meteo.com/v1/search');
        geocodeUrl.search = new URLSearchParams({ name: city, count: '1', language: state.lang, format: 'json' });
        const geoResponse = await fetch(geocodeUrl, { cache: 'no-store' });
        if (!geoResponse.ok) throw new Error('weather_unavailable');
        geo = (await geoResponse.json()).results?.[0];
      }
      if (!geo) throw new Error('weather_city_not_found');
      const forecastUrl = new URL('https://api.open-meteo.com/v1/forecast');
      forecastUrl.search = new URLSearchParams({ latitude: String(geo.latitude), longitude: String(geo.longitude), current: 'temperature_2m,relative_humidity_2m,weather_code,apparent_temperature,is_day,wind_speed_10m', daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max,weather_code,wind_speed_10m_max', forecast_days: '7', temperature_unit: 'celsius', timezone: 'auto' });
      const forecastResponse = await fetch(forecastUrl, { cache: 'no-store' });
      if (!forecastResponse.ok) throw new Error('weather_unavailable');
      const forecast = await forecastResponse.json();
      const current = forecast.current;
      const daily = forecast.daily;
      if (!current || !Number.isFinite(current.temperature_2m)) throw new Error('weather_unavailable');
      const previous = state.weather.get(city);
      const next = {
        city: geo.name || city,
        latitude: geo.latitude,
        longitude: geo.longitude,
        temperature: Number(current.temperature_2m),
        apparentTemperature: Number.isFinite(current.apparent_temperature) ? current.apparent_temperature : null,
        humidity: current.relative_humidity_2m,
        isDay: current.is_day !== 0,
        windSpeed: Number.isFinite(current.wind_speed_10m) ? current.wind_speed_10m : null,
        high: Number.isFinite(daily?.temperature_2m_max?.[0]) ? daily.temperature_2m_max[0] : null,
        low: Number.isFinite(daily?.temperature_2m_min?.[0]) ? daily.temperature_2m_min[0] : null,
        precipitationProbability: Number.isFinite(daily?.precipitation_probability_max?.[0]) ? daily.precipitation_probability_max[0] : null,
        uvIndex: Number.isFinite(daily?.uv_index_max?.[0]) ? daily.uv_index_max[0] : null,
        code: current.weather_code,
        daily: Array.from({ length: Math.min(7, daily?.time?.length || 0) }, (_, dayIndex) => ({
          date: daily.time[dayIndex],
          high: Number.isFinite(daily.temperature_2m_max?.[dayIndex]) ? daily.temperature_2m_max[dayIndex] : null,
          low: Number.isFinite(daily.temperature_2m_min?.[dayIndex]) ? daily.temperature_2m_min[dayIndex] : null,
          precipitationProbability: Number.isFinite(daily.precipitation_probability_max?.[dayIndex]) ? daily.precipitation_probability_max[dayIndex] : null,
          uvIndex: Number.isFinite(daily.uv_index_max?.[dayIndex]) ? daily.uv_index_max[dayIndex] : null,
          windSpeed: Number.isFinite(daily.wind_speed_10m_max?.[dayIndex]) ? daily.wind_speed_10m_max[dayIndex] : null,
          code: daily.weather_code?.[dayIndex] ?? null,
        })),
        fetchedAt: Date.now(),
      };
      state.weather.set(city, next);
      updateDynamicTileDisplays();
      if (weatherDataSignature(previous) !== weatherDataSignature(next) && state.hidDevice?.native) scheduleMetricImages();
    } catch {
      if (!cached) state.weather.set(city, { city, temperature: null, code: null, fetchedAt: Date.now() });
      updateDynamicTileDisplays();
    } finally { state.weatherBusy.delete(city); }
  }));
  await refreshAirQualityTiles();
}

async function refreshAirQualityTiles() {
  if (state.deckScreenSleeping || state.deckScreenSaverActive) return;
  const cities = [...new Set(pageWeatherTiles()
    .filter(({ button }) => button.config?.layout === 'air-quality')
    .map(({ button }) => String(button.config?.city || '').trim())
    .filter(Boolean))];
  await Promise.all(cities.map(async (city) => {
    const weather = state.weather.get(city);
    if (!Number.isFinite(weather?.latitude) || !Number.isFinite(weather?.longitude)
      || state.weatherAirQualityBusy.has(city)
      || Date.now() - Number(weather.airQualityFetchedAt || 0) < weatherRefreshIntervalMs) return;
    state.weatherAirQualityBusy.add(city);
    try {
      const url = new URL('https://air-quality-api.open-meteo.com/v1/air-quality');
      url.search = new URLSearchParams({
        latitude: String(weather.latitude),
        longitude: String(weather.longitude),
        current: 'european_aqi,us_aqi,pm2_5,pm10',
        timezone: 'auto',
      });
      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok) throw new Error('air_quality_unavailable');
      const payload = await response.json();
      const current = payload.current;
      const europeanAqi = finiteApiNumber(current?.european_aqi);
      if (!current || europeanAqi === null) throw new Error('air_quality_unavailable');
      const previousSignature = weatherDataSignature(weather);
      const next = {
        ...weather,
        airQuality: {
          europeanAqi,
          usAqi: finiteApiNumber(current.us_aqi),
          pm25: finiteApiNumber(current.pm2_5),
          pm10: finiteApiNumber(current.pm10),
        },
        airQualityFetchedAt: Date.now(),
      };
      state.weather.set(city, next);
      updateDynamicTileDisplays();
      if (weatherDataSignature(next) !== previousSignature && state.hidDevice?.native) scheduleMetricImages();
    } catch {
      const latest = state.weather.get(city);
      if (latest) state.weather.set(city, { ...latest, airQualityFetchedAt: Date.now() });
      updateDynamicTileDisplays();
    } finally { state.weatherAirQualityBusy.delete(city); }
  }));
}

function clockParts(button, now = new Date()) {
  const configured = button?.config?.timeZone || 'local';
  const timeZone = configured === 'local' ? undefined : configured;
  try {
    const locale = state.lang === 'es' ? 'es' : 'en';
    const hourFormat = button?.config?.hourFormat === false || button?.config?.hourFormat === '12h' ? '12h' : '24h';
    const time = new Intl.DateTimeFormat(locale, { timeZone, hour: hourFormat === '12h' ? 'numeric' : '2-digit', minute: '2-digit', hourCycle: hourFormat === '12h' ? 'h12' : 'h23' }).format(now);
    const clockValues = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).map((part) => [part.type, part.value]));
    const clockHour = Number(clockValues.hour) % 24;
    const clockMinute = Number(clockValues.minute);
    const dateFormat = button?.config?.dateFormat || 'short';
    const date = dateFormat === 'iso'
      ? (() => { const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now); const values = Object.fromEntries(parts.map((part) => [part.type, part.value])); return `${values.year}-${values.month}-${values.day}`; })()
      : new Intl.DateTimeFormat(dateFormat === 'short' ? (state.lang === 'es' ? 'es-CO' : 'en-US') : locale, {
        timeZone,
        ...(dateFormat === 'long' ? { dateStyle: 'long' } : dateFormat === 'weekday' ? { weekday: 'short', day: '2-digit', month: 'short' } : { day: '2-digit', month: '2-digit', year: 'numeric' })
      }).format(now);
    const zone = configured === 'local'
      ? t('clockLocal')
      : new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: 'short' }).formatToParts(now).find((part) => part.type === 'timeZoneName')?.value || configured.split('/').at(-1).replaceAll('_', ' ');
    return { time, date, zone, clockHour, clockMinute, minute: `${configured}:${hourFormat}:${button?.config?.showDate || button?.config?.displayMode === 'date'}:${dateFormat}:${new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now)}` };
  } catch {
    return { time: '—:—', date: t('clockInvalidZone'), zone: configured, clockHour: 0, clockMinute: 0, minute: `${configured}:invalid` };
  }
}

function supportedTimeZones() {
  try { return Intl.supportedValuesOf('timeZone'); } catch {
    return ['America/Bogota', 'America/Mexico_City', 'America/New_York', 'America/Los_Angeles', 'America/Sao_Paulo', 'Europe/London', 'Europe/Madrid', 'Europe/Paris', 'Europe/Berlin', 'Asia/Tokyo', 'Asia/Shanghai', 'Australia/Sydney'];
  }
}

function timeZoneLabel(timeZone) {
  return timeZone.split('/').at(-1).replaceAll('_', ' ');
}

function refreshClockTiles() {
  if (state.deckScreenSleeping || state.deckScreenSaverActive || !pageHasClockTiles()) return;
  updateDynamicTileDisplays();
  const minute = (currentPage()?.buttons || []).filter((button) => button?.actionId === 'system.clock').map((button) => clockParts(button).minute).join('|');
  if (minute && minute !== state.lastClockImageMinute && state.hidDevice?.native) {
    state.lastClockImageMinute = minute;
    scheduleMetricImages();
  }
}

function scheduleClockRefresh() {
  clearTimeout(state.clockPollTimer);
  if (state.deckScreenSleeping || state.deckScreenSaverActive || !pageHasClockTiles()) {
    state.clockPollTimer = null;
    return;
  }
  const delay = 60_000 - (Date.now() % 60_000) + 40;
  state.clockPollTimer = setTimeout(() => {
    state.clockPollTimer = null;
    refreshClockTiles();
    scheduleClockRefresh();
  }, delay);
}

async function refreshSystemMetrics() {
  const requestedMetrics = pageMetricKinds();
  if (!requestedMetrics.length || state.metricsFetchBusy) return;
  state.metricsFetchBusy = true;
  try {
    const query = new URLSearchParams({ metrics: requestedMetrics.join(','), intervalMs: String(effectiveMetricsRefreshInterval()) });
    const { response, data: metrics } = await requestJsonWithTimeout(`/api/system/stats?${query}`, { cache: 'no-store' }, localRequestTimeouts.metrics);
    if (!response.ok || !metrics || typeof metrics !== 'object') return;
    const nextMetrics = { ...state.metrics, ...metrics };
    const previous = state.metrics;
    const previousSignature = metricTileDisplaySignature(previous);
    const lastSample = state.metricHistory.at(-1);
    const sampleValue = (value, prior) => value != null && Number.isFinite(Number(value)) ? Number(value) : prior ?? 0;
    state.metricHistory.push({
      timestamp: Date.now(),
      cpu: sampleValue(nextMetrics.cpu, lastSample?.cpu),
      gpu: sampleValue(nextMetrics.gpu, lastSample?.gpu),
      ram: sampleValue(nextMetrics.ram?.percent, lastSample?.ram),
      down: sampleValue(nextMetrics.down, lastSample?.down),
      up: sampleValue(nextMetrics.up, lastSample?.up),
    });
    if (state.metricHistory.length > metricHistoryLimit) state.metricHistory.shift();
    state.metrics = nextMetrics;
    const visibleChanged = previousSignature !== metricTileDisplaySignature(nextMetrics);
    if (!visibleChanged) return;
    updateDynamicTileDisplays();
    if (state.hidDevice?.native) scheduleMetricImages();
  } catch { /* Keep the last available sample while the host is unavailable. */ }
  finally { state.metricsFetchBusy = false; }
}

const usageClient = createUsageClient({
  active: () => !state.deckScreenSleeping && !state.deckScreenSaverActive,
  getButtons: () => currentPage()?.buttons || [],
  async request(input) {
    const {response,data} = await requestJsonWithTimeout('/api/usage',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)
    },23000);
    if (!response.ok) throw new Error('usage_unavailable');
    return data;
  },
  changed(provider) {
    const buttons = currentPage()?.buttons || [];
    let changed = false;
    document.querySelectorAll('#keyGrid .deck-key[data-key-index]').forEach(tile => {
      const button = buttons[Number(tile.dataset.keyIndex)];
      if (providerOf(button) !== provider) return;
      const signature = JSON.stringify(dynamicKeyImageSignature(button));
      if (tile.dataset.usageSignature === signature) return;
      tile.dataset.usageSignature = signature;
      refreshTileFacePreview(tile,button);
      changed = true;
    });
    document.querySelector('[data-usage-provider="' + provider + '"]')?.updateUsage?.();
    if (changed && state.hidDevice?.native) scheduleMetricImages();
  }
});

function usageFace(button) {
  return usageModel(button.config,usageClient.get(providerOf(button)),state.lang);
}

function scheduleMetricImages() {
  if (state.deckScreenSleeping || state.deckScreenSaverActive) return;
  if (state.metricImageTimer) return;
  const wait = Math.max(250, 1000 - (Date.now() - state.lastMetricImageAt));
  state.metricImageTimer = setTimeout(() => {
    state.metricImageTimer = null;
    void sendMetricKeyImages();
  }, wait);
}

async function sendMetricKeyImages() {
  const page = currentPage();
  if (state.deckScreenSleeping || state.deckScreenSaverActive || !state.hidDevice?.native) return;
  if (state.deviceOutputBusy || state.metricImagesBusy || automaticPageSyncTimer || state.pageImagesPending) {
    state.metricImagesPending = true;
    return;
  }
  const physical = [];
  for (let anchor = 0; anchor < 15; anchor += 1) {
    const button = page?.buttons?.[anchor];
    if (!providerOf(button) && !['system.metric', 'system.clock', 'system.weather', 'star.panel'].includes(button?.actionId)) continue;
    for (const key of physicalKeysForButton(page, anchor)) physical.push({ key, anchor, button: { ...button } });
  }
  if (!physical.length) return;
  state.metricImagesBusy = true;
  try {
    await sendKeyImageBatch(physical.map(({ key, anchor, button }) => ({
      physicalKey: key + 1,
      button,
      profileAssets: state.profile.legacy?.assets ?? null,
      tileAnchor: anchor,
      cachePage: page,
    })), { changedOnly: true });
    state.lastMetricImageAt = Date.now();
  } catch { /* A normal page sync or reconnect will refresh the physical faces. */ }
  finally {
    state.metricImagesBusy = false;
    flushPendingPageImages();
    flushPendingMetricImages();
  }
}

function updateMetricPolling() {
  usageClient.restart();
  clearInterval(state.metricPollTimer);
  clearTimeout(state.clockPollTimer);
  clearInterval(state.weatherPollTimer);
  state.metricPollTimer = null;
  state.clockPollTimer = null;
  state.weatherPollTimer = null;
  if (state.deckScreenSleeping || state.deckScreenSaverActive) return;
  if (pageHasMetricTiles()) {
    void refreshSystemMetrics();
    state.metricPollTimer = setInterval(() => { void refreshSystemMetrics(); }, effectiveMetricsRefreshInterval());
  }
  if (pageHasClockTiles()) {
    state.lastClockImageMinute = '';
    refreshClockTiles();
    scheduleClockRefresh();
  }
  if (pageWeatherTiles().length) {
    void refreshWeatherTiles();
    state.weatherPollTimer = setInterval(() => { void refreshWeatherTiles(); }, weatherRefreshIntervalMs);
  }
}

function effectiveMetricsRefreshInterval() {
  return document.visibilityState === 'hidden'
    ? Math.max(5000, state.metricsRefreshIntervalMs)
    : state.metricsRefreshIntervalMs;
}

document.addEventListener('visibilitychange', updateMetricPolling);

function updateDynamicTileDisplays() {
  const buttons = currentPage()?.buttons || [];
  const selectedButton = buttons[state.selectedKey];
  if (selectedButton?.actionId === 'system.weather') refreshTileLayoutChoicePreviews(selectedButton);
  document.querySelectorAll('#keyGrid .deck-key[data-key-index]').forEach((tile) => {
    const button = buttons[Number(tile.dataset.keyIndex)];
    if (!button) return;
    if (button.actionId === 'system.metric') {
      const metric = button.config?.metric || 'cpu';
      tile.style.setProperty('--tile-accent', tileAccentColor(button));
      const value = tile.querySelector('.metric-value');
      if (value) value.textContent = formatMetricValue(metric);
      const ring = tile.querySelector('.metric-ring');
      if (ring) {
        const numeric = metric === 'ram' ? Number(state.metrics.ram?.percent) : Number(state.metrics[metric]);
        ring.style.setProperty('--metric-progress', `${Math.max(0, Math.min(100, Number.isFinite(numeric) ? numeric : 0))}%`);
      }
      const fill = tile.querySelector('.metric-meter > span');
      if (fill) {
        if (metric === 'net') {
          const down = Number.isFinite(state.metrics.down) ? state.metrics.down : 0;
          const up = Number.isFinite(state.metrics.up) ? state.metrics.up : 0;
          fill.style.width = `${Math.max(down, up) ? down / Math.max(down, up) * 100 : 0}%`;
        } else {
          const numeric = metric === 'ram' ? Number(state.metrics.ram?.percent) : Number(state.metrics[metric]);
          fill.style.width = `${Math.max(0, Math.min(100, Number.isFinite(numeric) ? numeric : 0))}%`;
        }
      }
      updateMetricHistoryChart(tile.querySelector('.metric-history-chart'), metric, tileAccentColor(button));
    } else if (button.actionId === 'system.clock') {
      const value = tile.querySelector('.clock-value');
      const parts = clockParts(button);
      const isDate = button.config?.showDate === true || button.config?.displayMode === 'date';
      if (value) {
        value.textContent = isDate ? parts.date : parts.time;
        fitClockPreviewText(tile);
      }
      const dial = tile.querySelector('.clock-dial');
      if (dial) {
        dial.style.setProperty('--clock-hour-angle', `${((parts.clockHour % 12) + parts.clockMinute / 60) * 30}deg`);
        dial.style.setProperty('--clock-minute-angle', `${parts.clockMinute * 6}deg`);
      }
      const zone = tile.querySelector('.clock-zone');
      if (zone) zone.textContent = parts.zone;
    } else if (button.actionId === 'system.weather') {
      const weather = state.weather.get(String(button.config?.city || '').trim());
      tile.style.setProperty('--tile-accent', tileAccentColor(button));
      const symbol = tile.querySelector('.weather-symbol');
      if (symbol) symbol.src = weatherIconSrc(weather, button);
      const value = tile.querySelector('.weather-value');
      const condition = tile.querySelector('.weather-condition');
      if (value) value.textContent = weatherValueLabel(weather, button);
      if (condition) condition.textContent = weatherDetailLabel(weather, button);
      const city = tile.querySelector('.weather-city');
      if (city) city.textContent = weatherTileLocationLabel(weather, button);
      tile.classList.toggle('weather-compact', button.config?.layout === 'compact');
      tile.classList.toggle('weather-icon-layout', button.config?.layout === 'icon');
      tile.classList.toggle('weather-forecast-layout', button.config?.layout === 'forecast');
      tile.classList.toggle('weather-thermal-layout', button.config?.layout === 'thermal');
      tile.classList.toggle('weather-air-quality-layout', button.config?.layout === 'air-quality');
    }
    if (['system.metric', 'system.clock', 'system.weather', 'profile.pageIndicator'].includes(button.actionId)) {
      refreshTileFacePreview(tile, button);
    }
  });
}

function refreshTileLayoutChoicePreviews(button) {
  const editor = document.querySelector('#selectionEditor');
  if (!editor || button?.actionId !== 'system.weather') return;
  editor.querySelectorAll('.tile-layout-choices .layout-preview').forEach((preview) => {
    preview.style.setProperty('--preview-accent', tileAccentColor(button));
  });
  editor.querySelectorAll('.layout-preview-weather-air-quality .layout-preview-icon').forEach((marker) => {
    marker.textContent = button.config?.aqiStandard === 'us' ? 'US' : 'EU';
  });
}

function refreshTileFacePreview(tile, button) {
  if (!tile?.isConnected || (!providerOf(button) && !isGamePanel(button) && !['system.metric', 'system.clock', 'system.weather', 'profile.pageIndicator','star.panel'].includes(button?.actionId))) return;
  const display = tile.querySelector('.key-display');
  if (!display) return;
  const revision = String((Number(tile.dataset.facePreviewRevision) || 0) + 1);
  tile.dataset.facePreviewRevision = revision;
  void keyFaceAsset(button, Number(tile.dataset.keyIndex) + 1).then((face) => {
    if (!tile.isConnected || tile.dataset.facePreviewRevision !== revision) return;
    let preview = display.querySelector('.tile-face-preview');
    if (!preview) {
      preview = document.createElement('canvas');
      preview.className = 'tile-face-preview';
      preview.width = 300;
      preview.height = 300;
      preview.setAttribute('aria-hidden', 'true');
      display.append(preview);
    }
    const context = preview.getContext('2d');
    if (!context) return;
    context.clearRect(0, 0, preview.width, preview.height);
    context.drawImage(face, 0, 0, preview.width, preview.height);
    display.classList.add('canvas-face-active');
  }).catch(() => { /* Keep the accessible HTML preview if canvas rendering fails. */ });
}

function appendButtonSizeEditor(container, button) {
  const section = document.createElement('div');
  section.className = 'button-size-editor';
  const heading = document.createElement('div');
  heading.className = 'field-label config-heading';
  heading.textContent = t('buttonSize');
  section.append(heading);
  const current = buttonSize(button);
  for (const dimension of ['width', 'height']) {
    const label = document.createElement('label');
    label.className = 'field-label';
    label.textContent = t(dimension === 'width' ? 'buttonWidth' : 'buttonHeight');
    const select = document.createElement('select');
    select.className = 'text-input';
    const maximum = dimension === 'width' ? 5 : 3;
    for (let value = 1; value <= maximum; value += 1) {
      const option = document.createElement('option');
      option.value = String(value);
      option.textContent = `${value} ${value === 1 ? t('gridCell') : t('gridCells')}`;
      const candidate = { ...current, [dimension]: value };
      option.disabled = !canPlaceButtonSize(currentPage(), state.selectedKey, candidate);
      select.append(option);
    }
    select.value = String(current[dimension]);
    select.addEventListener('change', () => {
      const target = currentPage().buttons;
      target[state.selectedKey] ||= { actionId: '', title: '', icon: '', config: {} };
      const candidate = { ...buttonSize(target[state.selectedKey]), [dimension]: Number(select.value) };
      if (!canPlaceButtonSize(currentPage(), state.selectedKey, candidate)) { renderEditor(); return; }
      if (candidate.width === 1 && candidate.height === 1) delete target[state.selectedKey].size;
      else target[state.selectedKey].size = candidate;
      persistButtonAppearance(target[state.selectedKey]);
      renderEditor();
    });
    label.append(select);
    section.append(label);
  }
  const hint = document.createElement('small');
  hint.className = 'image-hint';
  hint.textContent = t('buttonSizeHint');
  section.append(hint);
  container.append(section);
}

// The config object follows a tile when it moves and is shared by its physical cells.
// The running turn belongs to this session, never to an exported profile.
const switchTurns = new WeakMap();

function switchTurn(button) {
  const config = button.config ||= {};
  if (!switchTurns.has(config)) switchTurns.set(config, { switchId: crypto.randomUUID(), turn: 0 });
  return switchTurns.get(config);
}

function actionConfig(button) {
  if (button.actionId !== 'system.switch') return button.config || {};
  const tasks = button.config?.tasks;
  return {
    ...switchTurn(button),
    triggerEdge: button.config.triggerEdge,
    tasks: Array.isArray(tasks) ? tasks.map((task) => ({ actionId: task?.actionId, config: task?.config })) : []
  };
}

function tileImageAsset(button, assets) {
  if (button?.actionId === 'system.switch') {
    const task = button.config?.tasks?.[switchTurn(button).turn % 2];
    const image = typeof task?.imageRef === 'string' && assets?.[task.imageRef.toLowerCase()];
    if (image?.mimeType?.startsWith('image/')) return image;
  }
  return typeof button?.imageRef === 'string' ? assets?.[button.imageRef.toLowerCase()] : null;
}

function applySwitchResult(result) {
  if (!result.switchId || !Number.isSafeInteger(result.turn)) return;
  for (const profile of state.profiles) {
    for (const page of profile.pages || []) {
      const button = page.buttons?.find((item) => item?.actionId === 'system.switch'
        && switchTurns.get(item.config)?.switchId === result.switchId);
      if (!button) continue;
      const runtime = switchTurn(button);
      if (result.turn <= runtime.turn) return;
      const previousImage = tileImageAsset(button, profile.legacy?.assets);
      runtime.turn = result.turn;
      if (page !== currentPage()) return;
      if (button === page.buttons[state.selectedKey]) updateSwitchTaskBadges(button);
      if (previousImage !== tileImageAsset(button, profile.legacy?.assets)) {
        renderGrid();
        scheduleAutomaticPageImages();
      }
      return;
    }
  }
}

function syncDeviceRuntime(immediate = false) {
  deviceRuntimeSyncPending = true;
  clearTimeout(deviceRuntimeSyncTimer);
  deviceRuntimeSyncTimer = setTimeout(() => { void flushDeviceRuntimeSync(); }, immediate ? 0 : deviceRuntimeSyncDelayMs);
}

async function flushDeviceRuntimeSync() {
  deviceRuntimeSyncTimer = null;
  if (deviceRuntimeSyncBusy || !deviceRuntimeSyncPending) return;
  deviceRuntimeSyncPending = false;
  deviceRuntimeSyncBusy = true;
  const page = currentPage();
  const payload = {
    physicalActionsEnabled: state.physicalActionsEnabled,
    singleRefresh: state.singlePageRefresh,
    watchedApplications: autoProfiles.targets(),
    buttons: Array.from({ length: 15 }, (_, cell) => {
      const button = buttonAnchorAt(page, cell)?.button;
      if (providerOf(button) || (isGamePanel(button) && !hasShortcut(button))) return null;
      return button?.actionId && !['system.metric', 'system.clock'].includes(button.actionId) ? { actionId: button.actionId, config: actionConfig(button) } : null;
    })
  };
  let synced = false;
  try {
    const { response } = await requestJsonWithTimeout('/api/device/profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }, localRequestTimeouts.profile);
    if (!response.ok) throw new Error('device_profile_sync_failed');
    synced = true;
    deviceRuntimeSyncRetryMs = 1000;
  } catch {
    deviceRuntimeSyncPending = true;
  }
  finally {
    deviceRuntimeSyncBusy = false;
    if (deviceRuntimeSyncPending && !deviceRuntimeSyncTimer) {
      const delay = synced ? 0 : deviceRuntimeSyncRetryMs;
      if (!synced) deviceRuntimeSyncRetryMs = Math.min(deviceRuntimeSyncRetryMs * 2, 30000);
      deviceRuntimeSyncTimer = setTimeout(() => { void flushDeviceRuntimeSync(); }, delay);
    }
  }
}

function nativeDeviceIdentity(device) {
  const inputBytes = Math.max(0, Number(device?.inputReportBytes || 513) - 1);
  const outputBytes = Math.max(0, Number(device?.outputReportBytes || 513) - 1);
  const report = (bytes) => [{ reportId: 0, items: [{ reportSize: 8, reportCount: bytes }] }];
  return {
    vendorId: Number(device?.vendorId || 0x0200),
    productId: Number(device?.productId || 0x1000),
    productName: 'SS-550',
    native: true,
    collections: [{
      usagePage: Number(device?.usagePage || 0xFFA0),
      usage: Number(device?.usage || 0x0001),
      inputReports: report(inputBytes),
      outputReports: report(outputBytes),
      featureReports: []
    }]
  };
}

function attachNativeEventStream() {
  if (state.nativeEventSource) return;
  const source = new EventSource('/api/device/events');
  state.nativeEventSource = source;
  source.onmessage = (message) => {
    try { handleNativeDeviceEvent(JSON.parse(message.data)); } catch { /* Ignore malformed host events. */ }
  };
  source.onerror = () => {
    if (state.nativeEventSource === source) void refreshNativeDeviceStatus();
  };
}

async function refreshNativeDeviceStatus() {
  if (state.deviceStatusBusy) return;
  state.deviceStatusBusy = true;
  try {
    const { response, data } = await requestJsonWithTimeout('/api/device/status', { cache: 'no-store' }, localRequestTimeouts.status);
    if (!response.ok || !data || typeof data !== 'object') {
      showNativeHostUnavailable();
      return;
    }
    handleNativeDeviceEvent({ event: 'status', ...data });
  } catch {
    showNativeHostUnavailable();
  }
  finally { state.deviceStatusBusy = false; }
}

function showNativeHostUnavailable() {
  const changed = markNativeHostUnavailable(state, t('deviceConnectionLost'));
  if (!changed) return;
  document.querySelector('#deviceCard').classList.remove('verified');
  renderHidReports();
  localizePage();
}

function handleNativeDeviceEvent(event) {
  if (event.event === 'foreground-app') {
    const watched = autoProfiles.targets().length;
    const destination = autoProfiles.update(state.profiles, state.profile, event);
    if (destination === state.profile) {
      if (watched !== autoProfiles.targets().length) void syncDeviceRuntime();
      return;
    }
    state.activeProfileIndex = state.profiles.indexOf(destination);
    state.profile = destination;
    state.selectedKey = 0;
    state.inspectorTab = 'actions';
    void saveProfile();
    renderAll();
    return;
  }
  if (event.event === 'page-navigation') {
    if (event.resolveFromActiveProfile === true) {
      const key = Number(event.physicalKey);
      if (!Number.isInteger(key) || key < 1 || key > 15) return;
      navigateFromTile(buttonAnchorAt(currentPage(), key - 1)?.button, key);
      return;
    }
    applyProfileNavigation({ navigation: event.navigation || 'page', targetPage: event.targetPage, direction: event.direction, physicalKey: event.physicalKey });
    return;
  }
  if (event.event === 'connected') {
    const wasConnected = state.hidDevice?.native === true;
    state.deckScreenSaverActive = false;
    state.screenSaverGeneration += 1;
    state.screenSaverFramePending = null;
    if (state.screenSaverTimer) clearInterval(state.screenSaverTimer);
    state.screenSaverTimer = null;
    if (!wasConnected) state.physicalImageCache.clear();
    state.hidDevice = { native: true, opened: true };
    state.deckScreenSleeping = false;
    state.deviceError = '';
    state.deviceErrorCode = '';
    state.deviceIdentity = nativeDeviceIdentity(event);
    localizePage();
    renderHidReports();
    if (!wasConnected) scheduleDeviceConnectSync();
    return;
  }
  if (event.event === 'screen-sleep') {
    navigationStartedAt = null;
    state.deckScreenSaverActive = false;
    state.screenSaverGeneration += 1;
    state.screenSaverFramePending = null;
    clearInterval(state.screenSaverTimer);
    state.screenSaverTimer = null;
    state.deckScreenSleeping = true;
    if (state.metricImageTimer) clearTimeout(state.metricImageTimer);
    state.metricImageTimer = null;
    state.metricImagesPending = false;
    updateMetricPolling();
    return;
  }
  if (event.event === 'screen-wake') {
    state.deckScreenSleeping = false;
    restoreDisplayPending = true;
    state.physicalImageCache.clear();
    updateMetricPolling();
    if (state.hidDevice?.native) void sendCurrentPageImages();
    return;
  }
  if (event.event === 'screensaver-start') {
    navigationStartedAt = null;
    state.deckScreenSaverActive = true;
    state.screenSaverGeneration += 1;
    state.screenSaverFramePending = null;
    if (state.metricImageTimer) clearTimeout(state.metricImageTimer);
    state.metricImageTimer = null; state.metricImagesPending = false;
    if (state.screenSaverTimer) clearInterval(state.screenSaverTimer);
    state.screenSaverTimer = null;
    state.physicalImageCache.clear();
    updateMetricPolling();
    void showScreensaverFrame(0, true);
    const saver = currentPage()?.buttons?.find((button) => button?.actionId === 'system.screensaver');
    const delay = Math.max(1, Math.min(3600, Number(saver?.config?.slideSeconds) || 10)) * 1000;
    if ((saver?.config?.imageRefs || []).length > 1) {
      let frame = 1;
      state.screenSaverTimer = setInterval(() => { void showScreensaverFrame(frame++, false); }, delay);
    }
    return;
  }
  if (event.event === 'screensaver-exit') {
    state.deckScreenSaverActive = false;
    restoreDisplayPending = true;
    state.screenSaverGeneration += 1;
    state.screenSaverFramePending = null;
    if (state.screenSaverTimer) clearInterval(state.screenSaverTimer);
    state.screenSaverTimer = null;
    state.physicalImageCache.clear();
    updateMetricPolling();
    if (state.hidDevice?.native) void sendCurrentPageImages();
    return;
  }
  if (event.event === 'screen-wake-error') {
    showToast(t('deviceCommandFailed'));
    return;
  }
  if (event.event === 'key' && state.hidDevice?.native) {
    const key = Number(event.physicalKey);
    if (!Number.isInteger(key) || key < 1 || key > 15) return;
    const decoded = { physicalKey: key, pressed: event.pressed === true };
    if (decoded.pressed) state.physicalKeysDown.add(key);
    else state.physicalKeysDown.delete(key);
    if (decoded.pressed && event.wakeOnly !== true) {
      const button = buttonAnchorAt(currentPage(), key - 1)?.button;
      const provider = providerOf(button);
      if (provider) void usageClient.refresh(provider,true);
      else navigateFromTile(button,key);
    }
    state.hidReportCount += 1;
    state.hidReports.push({ number: state.hidReportCount, reportId: 0, bytes: [], decoded });
    if (state.hidReports.length > 24) state.hidReports.shift();
    renderHidReports();
    return;
  }
  if (event.event === 'status') {
    if (event.state === 'connected') {
      state.deckScreenSleeping = false;
      if (!state.hidDevice?.native && event.device) {
        state.physicalImageCache.clear();
        state.hidDevice = { native: true, opened: true };
        state.deviceError = '';
        state.deviceErrorCode = '';
        state.deviceIdentity = nativeDeviceIdentity(event.device);
        localizePage();
        scheduleDeviceConnectSync();
      }
      if (state.hidDevice?.native && Array.isArray(event.pressedKeys)) {
        state.physicalKeysDown.clear();
        for (const key of event.pressedKeys) {
          const physicalKey = Number(key);
          if (Number.isInteger(physicalKey) && physicalKey >= 1 && physicalKey <= 15) state.physicalKeysDown.add(physicalKey);
        }
        renderHidReports();
      }
      return;
    }
    if (event.state === 'error') {
      state.deviceError = String(event.error || event.message || t('deviceConnectionLost')).slice(-1200);
      state.deviceErrorCode = String(event.errorCode || '');
      localizePage();
    } else if (event.message) {
      state.deviceError = String(event.message).slice(-1200);
      state.deviceErrorCode = String(event.errorCode || '');
    }
    if (['disconnected', 'reconnecting', 'starting', 'stopping', 'error'].includes(event.state)) {
      state.deckScreenSaverActive = false;
      if (state.screenSaverTimer) clearInterval(state.screenSaverTimer);
      state.screenSaverTimer = null;
      state.physicalImageCache.clear();
      if (state.hidDevice?.native) {
        state.hidDevice = null;
        state.deviceIdentity = null;
        state.physicalKeysDown.clear();
        state.hidReportCount = 0;
        state.hidReports = [];
        document.querySelector('#deviceCard').classList.remove('verified');
        renderHidReports();
        localizePage();
      }
    }
    return;
  }
  if (event.event === 'action' && event.ok === false && event.actionId === 'star.panel') return showToast(starError(event.message,state.lang));
  if (event.event === 'action' && event.ok === false) showActionLaunchFailure(event.message === 'open_target_failed' ? event.code : event.message);
  if (event.event === 'action' && event.ok === true && Number.isInteger(event.taskIndex)) {
    applySwitchResult(event);
    showToast(t('switchTaskRan', { n: String(event.taskIndex + 1) }));
  }
  if (event.event === 'error') {
    state.deviceError = String(event.message || t('deviceConnectionLost')).slice(-1200);
    state.deviceErrorCode = String(event.errorCode || '');
    if (state.hidDevice?.native) {
      state.physicalImageCache.clear();
      state.hidDevice = null;
      state.deviceIdentity = null;
      state.physicalKeysDown.clear();
      document.querySelector('#deviceCard').classList.remove('verified');
      localizePage();
    }
    showToast(localizedDeviceError());
  }
}

function localized(value, fallback) {
  if (typeof value === 'string') return { es: value, en: value };
  const es = typeof value?.es === 'string' ? value.es : '';
  const en = typeof value?.en === 'string' ? value.en : '';
  return { es: es || en || fallback, en: en || es || fallback };
}

function localizedText(value, fallback = '') {
  if (typeof value === 'string') return value;
  return value?.[state.lang] || value?.es || value?.en || fallback;
}

function normalizeManifestAction(action) {
  if (!action || typeof action.id !== 'string' || !action.id.trim()) return null;
  const config = action.config && typeof action.config === 'object' && !Array.isArray(action.config) ? action.config : {};
  const seenKeys = new Set();
  const configSchema = Array.isArray(action.configSchema) ? action.configSchema.flatMap((field) => {
    if (!field || typeof field.key !== 'string' || !/^[a-z][a-z0-9_.-]{0,63}$/i.test(field.key) || seenKeys.has(field.key)) return [];
    if (!['text', 'url', 'number', 'textarea', 'select', 'timezone', 'checkbox', 'profile-page', 'destination-profile', 'destination-page'].includes(field.type)) return [];
    seenKeys.add(field.key);
    const normalized = { ...field, label: localized(field.label, field.key) };
    if (field.placeholder !== undefined) normalized.placeholder = localized(field.placeholder, '');
    if (field.type === 'select') normalized.options = (Array.isArray(field.options) ? field.options : []).filter((option) => option && typeof option.value === 'string').map((option) => ({ value: option.value, label: localized(option.label, option.value) }));
    return [normalized];
  }) : [];
  return {
    ...action,
    id: action.id.trim(),
    name: localized(action.name, action.id),
    category: localized(action.category, state.lang === 'es' ? 'Otras' : 'Other'),
    ...(action.description !== undefined ? { description: localized(action.description, '') } : {}),
    icon: typeof action.icon === 'string' ? action.icon : '•',
    config,
    configSchema
  };
}

function isSupportedPluginManifest(manifest) {
  return Boolean(manifest
    && typeof manifest.pluginId === 'string'
    && /^[a-z0-9]+(?:[.-][a-z0-9]+)*$/i.test(manifest.pluginId)
    && manifest.version === 1
    && Array.isArray(manifest.actions));
}

function isSafePluginManifestPath(file) {
  if (typeof file !== 'string' || !file.toLowerCase().endsWith('.json')) return false;
  const normalized = file.replaceAll('\\', '/');
  return !normalized.startsWith('/')
    && !normalized.includes('\0')
    && normalized.split('/').every((part) => part && part !== '.' && part !== '..');
}

function saveProfile() {
  state.profiles[state.activeProfileIndex] = state.profile;
  autoProfiles.reconcile(state.profiles, state.profile);
  const revision = ++saveRevision;
  const navigating = currentPage() !== scheduledPage;
  void syncDeviceRuntime(navigating);
  const status = document.querySelector('#saveState');
  status.textContent = t('saving');
  status.classList.add('saving');
  scheduleAutomaticPageImages(navigating);
  const write = new Promise((resolve, reject) => persistenceWaiters.push({ revision, resolve, reject }));
  write.catch(() => {});
  clearTimeout(persistenceTimer);
  persistenceTimer = setTimeout(() => { void flushProfilePersistence(); }, profilePersistenceDelayMs);
  return write;
}

async function flushProfilePersistence() {
  persistenceTimer = null;
  if (persistenceBusy || persistenceWaiters.length === 0) return;
  persistenceBusy = true;
  const waiters = persistenceWaiters;
  persistenceWaiters = [];
  const revision = waiters.at(-1).revision;
  const snapshot = {
    profiles: structuredClone(state.profiles),
    activeProfileIndex: autoProfiles.startupIndex(state.profiles, state.activeProfileIndex)
  };
  try {
    await persistProfiles(snapshot);
    if (revision === saveRevision) {
      const status = document.querySelector('#saveState');
      status.textContent = t('saved');
      status.classList.remove('saving');
    }
    for (const waiter of waiters) waiter.resolve();
  } catch (error) {
    if (revision === saveRevision) {
      const status = document.querySelector('#saveState');
      status.textContent = t('saveError');
      status.classList.remove('saving');
    }
    for (const waiter of waiters) waiter.reject(error);
  } finally {
    persistenceBusy = false;
    if (persistenceWaiters.length > 0 && !persistenceTimer) {
      persistenceTimer = setTimeout(() => { void flushProfilePersistence(); }, 0);
    }
  }
}

function scheduleAutomaticPageImages(navigating = currentPage() !== scheduledPage) {
  clearTimeout(automaticPageSyncTimer);
  automaticPageSyncTimer = null;
  scheduledPage = currentPage();
  if (state.deckScreenSleeping || state.deckScreenSaverActive) return;
  if (!state.hidDevice?.native) return;
  if (navigating && !deviceConnectSyncPending) navigationStartedAt = performance.now();
  automaticPageSyncTimer = setTimeout(() => {
    automaticPageSyncTimer = null;
    if (!state.hidDevice?.native || state.deckScreenSleeping || state.deckScreenSaverActive) return;
    if (state.deviceOutputBusy || state.metricImagesBusy) {
      state.pageImagesPending = true;
      return;
    }
    const clearBeforeSync = deviceConnectSyncPending;
    deviceConnectSyncPending = false;
    void sendCurrentPageImages(clearBeforeSync);
  }, navigating && !deviceConnectSyncPending ? 0 : automaticPageSyncDelayMs);
}

function flushPendingPageImages() {
  if (!state.pageImagesPending || state.deviceOutputBusy || state.metricImagesBusy) return;
  state.pageImagesPending = false;
  if (automaticPageSyncTimer || state.deckScreenSleeping || state.deckScreenSaverActive || !state.hidDevice?.native) return;
  const clear = deviceConnectSyncPending;
  deviceConnectSyncPending = false;
  void sendCurrentPageImages(clear);
}

function scheduleDeviceConnectSync() {
  navigationStartedAt = null;
  deviceConnectSyncPending = true;
  scheduleAutomaticPageImages();
}

function openProfileDatabase() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) { reject(new Error('IndexedDB unavailable')); return; }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains('state')) request.result.createObjectStore('state');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Could not open profile database'));
  });
}

async function readStoredProfiles() {
  const database = await openProfileDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction('state', 'readonly');
    const request = transaction.objectStore('state').get('profiles');
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error || new Error('Could not read stored profiles'));
    transaction.oncomplete = () => database.close();
    transaction.onerror = () => database.close();
  });
}

async function writeStoredProfiles(value) {
  const database = await openProfileDatabase();
  try {
    await new Promise((resolve, reject) => {
      const transaction = database.transaction('state', 'readwrite');
      transaction.objectStore('state').put(value, 'profiles');
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error || new Error('Could not persist profiles'));
      transaction.onabort = () => reject(transaction.error || new Error('Profile write aborted'));
    });
  } finally {
    database.close();
  }
}

function queueStoredProfiles(value) {
  const write = browserProfileBackupQueue.then(() => writeStoredProfiles(value));
  browserProfileBackupQueue = write.catch(() => {});
  return write;
}

async function persistProfiles(value) {
  let serialized = '';
  let browserSnapshot = value;
  try {
    const appState = {
      version: 1,
      ...value,
      preferences: {
        language: state.lang,
        physicalActionsEnabled: state.physicalActionsEnabled,
        theme: state.theme
      }
    };
    browserSnapshot = { ...value, preferences: appState.preferences };
    serialized = JSON.stringify(appState);
    const { response, data: result } = await requestJsonWithTimeout('/api/app-state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: serialized
    });
    if (!response.ok) throw new Error('Could not persist app state on this PC');
    browserSnapshot = { ...browserSnapshot, ...(typeof result?.revision === 'string' ? { revision: result.revision } : {}) };
    if (serialized.length <= localStorageProfileLimit) {
      try {
        localStorage.setItem(STORAGE_KEY, serialized);
        void queueStoredProfiles(browserSnapshot).catch(() => {});
        return;
      } catch { /* Use IndexedDB when the local-storage quota is exhausted. */ }
    }
    await queueStoredProfiles(browserSnapshot).catch(() => {});
    return;
  } catch {
    // Keep the browser database as a fallback for older hosts or restricted PCs.
  }
  try {
    await queueStoredProfiles(browserSnapshot);
    return;
  } catch (databaseError) {
    try {
      localStorage.setItem(STORAGE_KEY, serialized || JSON.stringify(value));
      return;
    } catch {
      throw databaseError;
    }
  }
}

function hasValidProfileCollection(saved) {
  return Array.isArray(saved?.profiles) && saved.profiles.length > 0
    && saved.profiles.every((profile) => profile?.format === 'org.streamstation.next.profile'
      && Array.isArray(profile.pages) && profile.pages.length >= 1 && profile.pages.length <= 10);
}

function applyProfileSnapshot(saved) {
  state.profiles = saved.profiles;
  state.profiles.forEach(normalizeProfileButtonSizes);
  state.activeProfileIndex = Math.min(Math.max(0, Number(saved.activeProfileIndex) || 0), saved.profiles.length - 1);
  state.profile = state.profiles[state.activeProfileIndex];
  const preferences = saved.preferences;
  if (preferences?.language === 'es' || preferences?.language === 'en') state.lang = preferences.language;
  if (typeof preferences?.physicalActionsEnabled === 'boolean') state.physicalActionsEnabled = preferences.physicalActionsEnabled;
  if (preferences?.theme && typeof preferences.theme === 'object') state.theme = normalizeTheme(preferences.theme);
}

async function hydrateProfiles() {
  let browserSaved = null;
  try { browserSaved = await readStoredProfiles(); } catch { /* Fall through to the host and browser fallback. */ }
  const browserCacheValid = hasValidProfileCollection(browserSaved);
  let hostStoreAvailable = false;
  if (browserCacheValid && typeof browserSaved.revision === 'string' && browserSaved.preferences) {
    try {
      const { response: revisionResponse, data: revisionData } = await requestJsonWithTimeout('/api/app-state/revision', { cache: 'no-store' }, localRequestTimeouts.status);
      if (revisionResponse.ok) {
        hostStoreAvailable = true;
        const { revision } = revisionData || {};
        if (revision && revision === browserSaved.revision) {
          applyProfileSnapshot(browserSaved);
          try {
            localStorage.setItem(PREF_KEY, JSON.stringify({ version: 1, ...browserSaved.preferences }));
          } catch { /* The IndexedDB snapshot remains available. */ }
          return;
        }
      }
    } catch { /* A full host read or the browser backup will recover the state. */ }
  }
  try {
    const { response, data: hostData } = await requestJsonWithTimeout('/api/app-state', { cache: 'no-store' }, localRequestTimeouts.state);
    if (!response.ok) throw new Error('Host app-state endpoint unavailable');
    hostStoreAvailable = true;
    const { state: saved, recovered = false, revision } = hostData || {};
    if (saved?.version === 1 && hasValidProfileCollection(saved)) {
      applyProfileSnapshot(saved);
      try {
        localStorage.setItem(PREF_KEY, JSON.stringify({ version: 1, language: state.lang, physicalActionsEnabled: state.physicalActionsEnabled, theme: state.theme }));
      } catch { /* Host storage is authoritative. */ }
      void queueStoredProfiles({
        profiles: state.profiles,
        activeProfileIndex: state.activeProfileIndex,
        preferences: saved.preferences || {
          language: state.lang,
          physicalActionsEnabled: state.physicalActionsEnabled,
          theme: state.theme
        },
        ...(typeof revision === 'string' ? { revision } : {})
      }).catch(() => {});
      if (recovered) showToast(t('stateRecovered'));
      return;
    }
  } catch {
    // Fall back to browser storage if this is an older host or local storage is unavailable.
  }
  try {
    browserSaved ||= await readStoredProfiles();
  } catch {
    // Continue to the synchronous browser fallback only after the host and IndexedDB fail.
  }
  if (hasValidProfileCollection(browserSaved)) {
    applyProfileSnapshot(browserSaved);
    if (hostStoreAvailable) await saveProfile();
    return;
  }
  const browserFallback = readProfiles();
  state.profiles = browserFallback.profiles;
  state.activeProfileIndex = browserFallback.activeProfileIndex;
  state.profile = state.profiles[state.activeProfileIndex];
  if (hostStoreAvailable) await saveProfile().catch(() => {});
}

function showToast(message, action = null) {
  const toast = document.querySelector('#toast');
  const text = document.createElement('span');
  text.textContent = message;
  toast.replaceChildren(text);
  if (action?.label && typeof action.onClick === 'function') {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'toast-action';
    button.textContent = action.label;
    button.addEventListener('click', action.onClick, { once: true });
    toast.append(button);
  }
  toast.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => {
    toast.classList.remove('show');
    toast.replaceChildren();
  }, action ? 5000 : 2200);
}

function setStartupProgress(messageKey, percent, step) {
  const heading = document.querySelector('.startup-card h1');
  const status = document.querySelector('#startupStatus');
  const progress = document.querySelector('#startupProgressBar');
  const fill = document.querySelector('#startupProgressFill');
  const stepLabel = document.querySelector('#startupStep');
  if (!status || !progress || !fill || !stepLabel) return;
  const value = Math.max(0, Math.min(100, Math.round(percent)));
  if (heading) heading.textContent = t('startupHeading');
  status.textContent = t(messageKey);
  progress.setAttribute('aria-label', t('startupProgressLabel'));
  document.querySelector('#startupOverlay')?.setAttribute('aria-label', t('startupHeading'));
  fill.style.width = `${value}%`;
  progress.setAttribute('aria-valuenow', String(value));
  const stepText = t('startupStep', { step: String(step) });
  progress.setAttribute('aria-valuetext', stepText);
  stepLabel.textContent = stepText;
}

async function finishStartupProgress() {
  setStartupProgress('startupReady', 100, 4);
  const minimumVisibleMs = 1200;
  const remainingVisibleMs = Math.max(180, minimumVisibleMs - (performance.now() - startupProgressStartedAt));
  await new Promise((resolve) => setTimeout(resolve, remainingVisibleMs));
  document.querySelector('#startupOverlay')?.classList.add('startup-complete');
}

function localizedDeviceError() {
  if (state.deviceErrorCode === 'hid_access_denied') return t('deviceAccessDenied');
  return state.deviceError ? t('deviceHostIssue', { message: state.deviceError }) : '';
}

function localizePage() {
  document.documentElement.lang = state.lang;
  document.title = 'Stream Station Next';
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle); });
  document.querySelectorAll('[data-i18n-aria-label]').forEach((el) => { el.setAttribute('aria-label', t(el.dataset.i18nAriaLabel)); });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => { el.placeholder = t(el.dataset.i18nPlaceholder); });
  document.querySelector('#languageButton').textContent = state.lang.toUpperCase();
  document.querySelector('#physicalActionsEnabled').checked = state.physicalActionsEnabled;
  document.querySelector('#metricsRefreshInterval').value = String(state.metricsRefreshIntervalMs);
  document.querySelector('#singlePageRefresh').checked = state.singlePageRefresh;
  document.querySelector('#themeSelect').value = state.theme.preset;
  document.querySelector('#themeBackground').value = state.theme.background;
  document.querySelector('#themePanel').value = state.theme.panel;
  document.querySelector('#themeAccent').value = state.theme.accent;
  document.querySelector('#customThemeControls').hidden = state.theme.preset !== 'custom';
  applyTheme();
  document.querySelector('#profileTitle').textContent = state.profile.name;
  document.querySelector('#deviceMenuBadge').textContent = t(state.hidDevice ? 'identified' : 'demo');
  document.querySelector('#deviceMenuSummary').classList.toggle('is-disconnected', !state.hidDevice?.native);
  const deviceButton = document.querySelector('#identifyDeviceButton');
  deviceButton.textContent = t(state.hidDevice ? 'disconnectDevice' : 'connectDevice');
  const copyDiagnostics = document.querySelector('#copyDeviceDiagnosticsButton');
  copyDiagnostics.textContent = t('copyDeviceDiagnostics');
  copyDiagnostics.hidden = !state.deviceIdentity;
  document.querySelector('#profileManagerButton').title = t('manageProfiles');
  document.querySelector('#profileManagerButton').setAttribute('aria-label', t('manageProfiles'));
  renderProfileNavigation();
  document.querySelector('#saveState').textContent = t('saved');
  if (state.deviceIdentity) {
    const { vendorId, productId, productName } = state.deviceIdentity;
    document.querySelector('#deviceIdentity').textContent = `${productName} · USB ${vendorId.toString(16).padStart(4, '0').toUpperCase()}:${productId.toString(16).padStart(4, '0').toUpperCase()}`;
    document.querySelector('#deviceCard').classList.add('verified');
    const inputReports = state.deviceIdentity.collections.flatMap((collection) => collection.inputReports);
    const outputReports = state.deviceIdentity.collections.flatMap((collection) => collection.outputReports);
    const featureReports = state.deviceIdentity.collections.flatMap((collection) => collection.featureReports);
    document.querySelector('#deviceDescriptor').textContent = `${t('descriptorSummary', {
      collections: String(state.deviceIdentity.collections.length),
      input: formatReportList(inputReports),
      output: formatReportList(outputReports),
      feature: formatReportList(featureReports)
    })}\n${formatCollectionDetails(state.deviceIdentity.collections)}`;
    renderHidReports();
  } else {
    document.querySelector('#deviceIdentity').textContent = t('devicePending');
    document.querySelector('#deviceDescriptor').textContent = localizedDeviceError();
    document.querySelector('#deviceReadout').textContent = '';
  }
  updateDeviceOutputButtons();
}

function renderGrid() {
  const grid = document.querySelector('#keyGrid');
  grid.replaceChildren();
  if (!state.tileDeletionBound) {
    state.tileDeletionBound = true;
    document.addEventListener('dragover', (event) => {
      if (!event.dataTransfer?.types?.includes('text/key-index') || grid.contains(event.target)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
    });
    document.addEventListener('drop', (event) => {
      if (!event.dataTransfer?.types?.includes('text/key-index') || grid.contains(event.target)) return;
      event.preventDefault();
      const sourceKey = Number(event.dataTransfer.getData('text/key-index'));
      if (!Number.isInteger(sourceKey) || sourceKey < 0 || sourceKey >= 15) return;
      removeTileWithUndo(currentPage(), sourceKey);
    });
  }
  const buttons = currentPage()?.buttons || [];
  for (let i = 0; i < 15; i += 1) {
    const resolved = buttonAnchorAt(currentPage(), i);
    if (resolved && resolved.anchor !== i) continue;
    const button = buttons[i];
    const size = buttonSize(button);
    const hasAction = Boolean(button?.actionId);
    const action = hasAction ? definition(button.actionId) : null;
    const asset = tileImageAsset(button, state.profile.legacy?.assets);
    const hasImage = Boolean(asset?.mimeType?.startsWith('image/'));
    const hasVisual = Boolean(hasAction || buttonDeckDisplayText(button).trim() || (typeof button?.icon === 'string' && button.icon.trim()) || hasImage || size.width > 1 || size.height > 1);
    const slot = document.createElement('div');
    slot.className = 'deck-cell';
    slot.style.gridColumn = `${(i % 5) + 1} / span ${size.width}`;
    slot.style.gridRow = `${Math.floor(i / 5) + 1} / span ${size.height}`;
    const el = document.createElement('button');
    const resized = size.width > 1 || size.height > 1;
    const metricTile = button?.actionId === 'system.metric';
    const clockTile = button?.actionId === 'system.clock';
    const weatherTile = button?.actionId === 'system.weather';
    const pageIndicatorTile = button?.actionId === 'profile.pageIndicator';
    el.className = `deck-key${i === state.selectedKey ? ' selected' : ''}${resized ? ' resized-key' : ''}`;
    el.type = 'button';
    el.dataset.keyIndex = String(i);
    const draggableTile = buttonHasAssignedContent(button);
    el.draggable = draggableTile;
    if (draggableTile) el.classList.add('draggable-key');
    const tileBackground = tileBackgroundCss(button?.background);
    const display = document.createElement('span');
    display.className = 'key-display';
    if (tileBackground) display.style.background = tileBackground;
    if (metricTile || clockTile || weatherTile) el.style.setProperty('--tile-accent', tileAccentColor(button));
    el.style.setProperty('--key-span-width', String(size.width));
    el.style.setProperty('--key-span-height', String(size.height));
    const previewSizes = tilePreviewSizes(button);
    el.style.setProperty('--clock-dial-size', `${previewSizes.clockDial}px`);
    el.style.setProperty('--key-icon-size', `${previewSizes.keyIcon}px`);
    el.style.setProperty('--key-title-size', `${previewSizes.title.toFixed(1)}px`);
    if (tileTextColor(button)) el.style.setProperty('--tile-text-color', tileTextColor(button));
    el.style.setProperty('--tile-title-scale', tilePartCssScale(button, 'title').toFixed(3));
    el.style.setProperty('--tile-value-scale', tilePartCssScale(button, 'value').toFixed(3));
    el.style.setProperty('--tile-detail-scale', tilePartCssScale(button, 'detail').toFixed(3));
    el.style.setProperty('--tile-location-scale', tilePartCssScale(button, 'location').toFixed(3));
    el.style.setProperty('--tile-condition-scale', tilePartCssScale(button, 'condition').toFixed(3));
    el.style.setProperty('--tile-icon-scale', tilePartScale(button, 'icon').toFixed(3));
    el.style.setProperty('--tile-icon-size', `${previewSizes.tileIcon}px`);
    el.style.setProperty('--metric-value-size', `${previewSizes.metricValue}px`);
    el.style.setProperty('--metric-net-size', `${previewSizes.metricNet}px`);
    el.style.setProperty('--metric-compact-value-size', `${previewSizes.metricCompactValue}px`);
    el.style.setProperty('--metric-compact-net-size', `${previewSizes.metricCompactNet}px`);
    el.style.setProperty('--metric-ring-value-size', `${previewSizes.metricRingValue}px`);
    el.style.setProperty('--metric-ring-size', `${previewSizes.metricRingSize}px`);
    el.style.setProperty('--clock-value-size', `${previewSizes.clockValue}px`);
    el.style.setProperty('--weather-value-size', `${previewSizes.weatherValue}px`);
    el.style.setProperty('--weather-icon-size', `${previewSizes.weatherIcon}px`);
    el.style.setProperty('--weather-location-size', `${previewSizes.weatherLocation}px`);
    el.style.setProperty('--weather-condition-size', `${previewSizes.weatherCondition}px`);
    const catalogName = localizedText(button?.actionLabel?.name);
    const actionName = (button?.actionId === 'star.panel' && buttonDeckText(button)) || button?.title || (button?.actionId === 'legacy.action' ? catalogName || localizedText(action?.name) : localizedText(action?.name) || catalogName) || (hasAction ? t('unknownAction') : hasVisual ? t('keyAppearance') : t('emptyKey'));
    el.setAttribute('aria-label', `${t('selectedKey', { n: i + 1 })}: ${actionName}`);
    if (hasVisual) {
      if (hasImage) {
        el.classList.add('has-key-background');
        if (!resized && buttonDeckDisplayText(button).trim()) el.classList.add('has-key-title');
        const background = document.createElement('img');
        background.className = 'key-background';
        background.alt = '';
        background.src = `data:${asset.mimeType};base64,${asset.data}`;
        display.append(background);
      }
      const content = document.createElement('span');
      content.className = 'key-content';
      const icon = document.createElement('span');
      icon.className = 'key-icon';
      const title = document.createElement('span');
      title.className = 'key-title';
      title.textContent = buttonDeckDisplayText(button);
      if (pageIndicatorTile) {
        el.classList.add('page-indicator-key');
        content.classList.add('tile-content', 'page-indicator-content');
        const pageCount = Math.max(1, state.profile.pages.length);
        const currentPageNumber = state.profile.activePage + 1;
        const dial = document.createElement('span');
        dial.className = 'page-indicator-dial';
        dial.style.setProperty('--page-progress', `${Math.round(currentPageNumber / pageCount * 100)}%`);
        const value = document.createElement('span');
        value.className = 'page-indicator-value';
        value.textContent = String(currentPageNumber).padStart(2, '0');
        const count = document.createElement('span');
        count.className = 'page-indicator-count';
        count.textContent = `${currentPageNumber} / ${pageCount}`;
        dial.append(value, count);
        content.append(dial);
        if (!resized && buttonDeckDisplayText(button).trim()) {
          const label = document.createElement('span');
          label.className = 'page-indicator-label';
          label.textContent = buttonDeckDisplayText(button);
          content.append(label);
        }
      } else if (metricTile) {
        el.classList.add('metric-key');
        const metric = button.config?.metric || 'cpu';
        const presentation = button.config?.presentation || 'dashboard';
        const ringPresentation = presentation === 'ring' && metric !== 'net';
        const historyPresentation = presentation === 'history';
        if (presentation === 'compact') el.classList.add('metric-compact');
        if (presentation === 'minimal') el.classList.add('metric-minimal');
        if (ringPresentation) el.classList.add('metric-ring-layout');
        if (historyPresentation) el.classList.add('metric-history-layout');
        if (metric === 'net' && !hasImage) {
          icon.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3v18m0 0-4-4m4 4 4-4M16 21V3m0 0 4 4m-4-4-4 4"/></svg>';
          icon.classList.add('metric-network-icon');
        } else {
          icon.textContent = hasImage ? '' : (typeof button.icon === 'string' && button.icon.trim()) || ({ cpu: '◉', gpu: '▰', ram: '▤' })[metric] || '◉';
        }
        icon.classList.add('tile-icon');
        const tileLabel = document.createElement('span');
        tileLabel.className = 'tile-label';
        tileLabel.textContent = buttonDeckDisplayText(button);
        const value = document.createElement('span');
        value.className = `metric-value${metric === 'net' ? ' metric-net-value' : ''}`;
        value.textContent = formatMetricValue(metric);
        const numeric = metric === 'ram' ? Number(state.metrics.ram?.percent) : Number(state.metrics[metric]);
        content.classList.add('tile-content');
        if (historyPresentation) {
          const header = document.createElement('span');
          header.className = 'metric-header';
          if (!hasImage) header.append(icon);
          if (tileLabel.textContent) header.append(tileLabel);
          content.append(header, value);
          const chart = document.createElement('span');
          chart.className = 'metric-history-chart';
          updateMetricHistoryChart(chart, metric, tileAccentColor(button));
          content.append(chart);
        } else if (ringPresentation) {
          if (tileLabel.textContent) content.append(tileLabel);
          const ring = document.createElement('span');
          ring.className = 'metric-ring';
          ring.style.setProperty('--metric-progress', `${Math.max(0, Math.min(100, Number.isFinite(numeric) ? numeric : 0))}%`);
          ring.append(value);
          content.append(ring);
        } else {
          if (presentation === 'compact' || presentation === 'minimal') {
            if (tileLabel.textContent) content.append(tileLabel);
          } else {
            const header = document.createElement('span');
            header.className = 'metric-header';
            if (!hasImage) header.append(icon);
            if (tileLabel.textContent) header.append(tileLabel);
            content.append(header);
          }
          content.append(value);
          const meter = document.createElement('span');
          meter.className = 'metric-meter';
          const fill = document.createElement('span');
          const initialMeterPercent = metric === 'net'
            ? (() => { const down = Number(state.metrics.down) || 0; const up = Number(state.metrics.up) || 0; return Math.max(down, up) ? down / Math.max(down, up) * 100 : 0; })()
            : Math.max(0, Math.min(100, Number.isFinite(numeric) ? numeric : 0));
          fill.style.width = `${initialMeterPercent}%`;
          meter.append(fill);
          content.append(meter);
        }
      } else if (clockTile) {
        el.classList.add('clock-key');
        const parts = clockParts(button);
        const tileLabel = document.createElement('span');
        tileLabel.className = 'tile-label';
        tileLabel.textContent = buttonDeckDisplayText(button);
        const value = document.createElement('span');
        const displayMode = button.config?.showDate === true || button.config?.displayMode === 'date' ? 'date' : 'time';
        const analog = displayMode === 'time' && button.config?.clockStyle === 'analog';
        if (analog) el.classList.add('clock-analog-layout');
        value.className = `clock-value${displayMode === 'date' ? ' clock-date-value' : ''}`;
        value.textContent = displayMode === 'date' ? parts.date : parts.time;
        content.classList.add('tile-content', 'clock-content');
        if (tileLabel.textContent) content.append(tileLabel);
        if (analog) {
          const dial = document.createElement('span');
          dial.className = 'clock-dial';
          dial.style.setProperty('--clock-hour-angle', `${((parts.clockHour % 12) + parts.clockMinute / 60) * 30}deg`);
          dial.style.setProperty('--clock-minute-angle', `${parts.clockMinute * 6}deg`);
          dial.innerHTML = '<span class="clock-hour-hand"></span><span class="clock-minute-hand"></span><span class="clock-center-dot"></span>';
          content.append(dial);
        } else {
          content.append(value);
        }
        if (button.config?.showZone === true && displayMode === 'time') {
          const zone = document.createElement('span');
          zone.className = 'clock-zone';
          zone.textContent = parts.zone;
          content.append(zone);
          el.classList.add('clock-show-zone');
        }
      } else if (weatherTile) {
        el.classList.add('weather-key');
        if (button.config?.layout === 'compact') el.classList.add('weather-compact');
        if (button.config?.layout === 'icon') el.classList.add('weather-icon-layout');
        if (button.config?.layout === 'forecast') el.classList.add('weather-forecast-layout');
        if (button.config?.layout === 'thermal') el.classList.add('weather-thermal-layout');
        if (button.config?.layout === 'air-quality') el.classList.add('weather-air-quality-layout');
        const weather = state.weather.get(String(button.config?.city || '').trim());
        const symbol = document.createElement('img');
        symbol.className = 'weather-symbol';
        symbol.src = weatherIconSrc(weather, button);
        symbol.alt = '';
        symbol.setAttribute('aria-hidden', 'true');
        const value = document.createElement('span');
        value.className = 'weather-value';
        value.textContent = weatherValueLabel(weather, button);
        const condition = document.createElement('span');
        condition.className = 'weather-condition';
        condition.textContent = weatherDetailLabel(weather, button);
        const weatherCity = document.createElement('span');
        weatherCity.className = 'weather-city';
        weatherCity.textContent = weatherTileLocationLabel(weather, button);
        content.classList.add('tile-content', 'weather-content');
        const cityLabel = document.createElement('span');
        cityLabel.className = 'tile-label';
        cityLabel.textContent = buttonDeckDisplayText(button);
        if (cityLabel.textContent) content.append(cityLabel);
        if (button.config?.layout === 'icon') content.append(symbol);
        content.append(value, weatherCity, condition);
      } else {
        el.classList.add('simple-action-key');
        const selectedApplicationIcon = button?.actionId === 'system.open' && button.applicationIcon?.mimeType === 'image/png' && typeof button.applicationIcon.data === 'string';
        const actionTitle = buttonDeckDisplayText(button).trim();
        if (selectedApplicationIcon && !actionTitle) el.classList.add('application-icon-only');
        icon.textContent = hasImage || selectedApplicationIcon ? '' : (typeof button?.icon === 'string' ? button.icon.trim() : '') || action?.icon || (hasAction ? '↺' : '•');
        if (!hasImage && selectedApplicationIcon) {
          const appIcon = document.createElement('img');
          appIcon.className = 'key-icon application-icon';
          appIcon.alt = '';
          appIcon.src = `data:${button.applicationIcon.mimeType};base64,${button.applicationIcon.data}`;
          content.append(appIcon);
        } else if (!hasImage) content.append(icon);
        if (actionTitle && !resized) {
          el.classList.add('simple-action-title');
          title.replaceChildren(...deckTitleLines(actionTitle).slice(0, 3).map((line) => {
            const lineElement = document.createElement('span');
            lineElement.className = 'key-title-line';
            lineElement.textContent = line;
            return lineElement;
          }));
          content.append(title);
        }
      }
      if (hasAction && !action) el.classList.add('unknown-action');
      display.append(content);
    } else {
      const number = document.createElement('span');
      number.className = 'key-number';
      number.textContent = String(i + 1);
      const plus = document.createElement('span');
      plus.className = 'empty-plus';
      plus.textContent = '+';
      display.append(number, plus);
    }
    el.append(display);
    el.addEventListener('click', () => {
      state.selectedKey = i;
      state.inspectorTab = 'properties';
      renderGrid();
      renderEditor();
      setInspectorTab(state.inspectorTab);
    });
    el.addEventListener('dragstart', (event) => {
      if (!draggableTile) return;
      event.dataTransfer.setData('text/key-index', String(i));
      event.dataTransfer.effectAllowed = 'move';
      el.classList.add('dragging-key');
      grid.classList.add('tile-drag-active');
    });
    el.addEventListener('dragend', () => {
      el.classList.remove('dragging-key');
      grid.classList.remove('tile-drag-active');
      grid.querySelectorAll('.drop-target').forEach((target) => target.classList.remove('drop-target'));
    });
    el.addEventListener('dragover', (event) => {
      event.preventDefault();
      if (Array.from(event.dataTransfer.types).includes('Files')) {
        event.dataTransfer.dropEffect = 'copy';
        el.classList.add('drop-target');
        return;
      }
      if (event.dataTransfer.types.includes('text/key-index')) {
        event.dataTransfer.dropEffect = 'move';
        el.classList.add('drop-target');
      }
    });
    el.addEventListener('dragleave', (event) => {
      if (!el.contains(event.relatedTarget)) el.classList.remove('drop-target');
    });
    el.addEventListener('drop', (event) => {
      event.preventDefault();
      el.classList.remove('drop-target');
      const sourceKey = event.dataTransfer.getData('text/key-index');
      if (sourceKey !== '') {
        const result = moveTile(currentPage(), Number(sourceKey), i);
        if (!result.moved) {
          if (result.reason === 'space') showToast(t('tileMoveInvalid'));
          return;
        }
        state.selectedKey = result.anchor;
        saveProfile();
        renderAll();
        showToast(t('tileMoved'));
        return;
      }
      const actionId = event.dataTransfer.getData('text/action-id');
      if (actionId) {
        assignAction(actionId, i);
        return;
      }
      const droppedFiles = [...(event.dataTransfer.files || [])];
      if (droppedFiles.length) {
        const imageFile = droppedFiles.find((file) => keyImageMimeType(file));
        if (!imageFile) {
          showToast(t('keyImageInvalid'));
          return;
        }
        state.selectedKey = i;
        state.inspectorTab = 'properties';
        const target = currentPage()?.buttons[i] || { title: '', icon: '' };
        void applyKeyImageFile(target, imageFile);
      }
    });
    slot.append(el);
    if (i === state.selectedKey && buttonHasAssignedContent(button)) {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'delete-tile-button';
      remove.textContent = '×';
      remove.title = t('deleteTile');
      remove.setAttribute('aria-label', t('deleteTile'));
      remove.addEventListener('click', (event) => {
        event.stopPropagation();
        clearSelectedKey();
      });
      slot.append(remove);
    }
    grid.append(slot);
    if (button?.actionId === 'star.panel') el.classList.add('star-key');
    if (metricTile || clockTile || weatherTile || pageIndicatorTile || button?.actionId === 'star.panel' || isGamePanel(button) || providerOf(button)) refreshTileFacePreview(el, button);
  }

  const nav = document.querySelector('#pageNav');
  nav.replaceChildren();
  const folderStack = Array.isArray(state.profile.folderStack) ? state.profile.folderStack : [];
  if (folderStack.length) {
    const folderLabels = folderStack.map((entry) => {
      const folderButton = state.profile.pages[entry.fromPage]?.buttons?.[entry.folderKey];
      return buttonDeckDisplayText(folderButton) || localizedText(definition('profile.folder')?.name, 'Folder');
    });
    const back = document.createElement('button');
    back.className = 'folder-back-tab';
    back.type = 'button';
    back.textContent = `↶ ${folderLabels.map((label) => label.slice(0, 12)).join(' › ')}`;
    back.title = `${t('folderBackLabel')} · ${folderLabels.join(' / ')}`;
    back.setAttribute('aria-label', `${t('folderBackLabel')}: ${folderLabels.join(' / ')}`);
    back.addEventListener('click', () => applyProfileNavigation({ navigation: 'back' }));
    nav.append(back);
  }
  state.profile.pages.forEach((page, index) => {
    const tab = document.createElement('div');
    tab.className = 'page-tab';
    const button = document.createElement('button');
    button.className = `page-button${index === state.profile.activePage ? ' active' : ''}`;
    button.type = 'button';
    button.title = `${t('page')} ${index + 1} · ${t('renamePageHint')}`;
    button.textContent = page.name || String(index + 1);
    button.setAttribute('aria-keyshortcuts', 'F2');
    button.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      openPageRenameDialog(index);
    });
    button.addEventListener('keydown', (event) => {
      if (event.key !== 'F2') return;
      event.preventDefault();
      openPageRenameDialog(index);
    });
    button.addEventListener('click', () => {
      state.profile.activePage = index;
      state.profile.folderStack = [];
      state.selectedKey = 0;
      saveProfile();
      renderActivePage();
    });
    tab.append(button);
    if (state.profile.pages.length > 1) {
      const remove = document.createElement('button');
      remove.className = 'remove-page';
      remove.type = 'button';
      remove.textContent = '×';
      remove.title = t('deletePage');
      remove.setAttribute('aria-label', `${t('deletePage')} ${index + 1}`);
      remove.addEventListener('click', () => deletePage(index));
      tab.append(remove);
    }
    nav.append(tab);
  });
  const add = document.createElement('button');
  add.className = 'add-page';
  add.type = 'button';
  add.title = t('newProfile');
  add.textContent = '+';
  add.addEventListener('click', addPage);
  nav.append(add);
  updateTilePreviewScales(grid);
  observeTilePreviewScale(grid);
  watchStarProfile(state.profile, {
    canSwitch: () => !state.physicalKeysDown.size && !state.deckScreenSleeping && !state.deckScreenSaverActive
      && !document.querySelector('dialog[open], #selectionEditor :focus'),
    navigate: targetPage => applyProfileNavigation({targetPage}),
    status: () => { if (currentButton()?.actionId === 'star.panel') renderEditor(); },
    refresh: () => {
      let changed = false;
      for (const tile of grid.querySelectorAll('.star-key')) {
        const panel = currentPage().buttons[Number(tile.dataset.keyIndex)];
        const signature = JSON.stringify(dynamicKeyImageSignature(panel));
        if (tile.dataset.starSignature === signature) continue;
        tile.dataset.starSignature = signature;
        refreshTileFacePreview(tile,panel);
        changed = true;
      }
      if (changed && state.hidDevice?.native) scheduleMetricImages();
    }
  });
  updateDeviceOutputButtons();
}

function updateDeviceOutputButtons() {
  const connected = state.hidDevice?.native === true;
  const clearDeviceButton = document.querySelector('#clearDeviceKeysButton');
  const brightnessSlider = document.querySelector('#deviceBrightness');
  if (clearDeviceButton) clearDeviceButton.disabled = !connected || state.deviceOutputBusy;
  if (brightnessSlider) brightnessSlider.disabled = !connected || state.deviceOutputBusy;
  flushPendingPageImages();
  flushPendingMetricImages();
}

function flushPendingMetricImages() {
  if (!state.metricImagesPending || state.deviceOutputBusy || state.metricImagesBusy
    || state.deckScreenSleeping || state.deckScreenSaverActive || !state.hidDevice?.native) return;
  state.metricImagesPending = false;
  scheduleMetricImages();
}

async function postDeviceCommand(path, payload) {
  const { response, data: result } = await requestJsonWithTimeout(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  }, localRequestTimeouts.command);
  if (!response.ok) throw new Error(result.error || 'device_command_failed');
  return result;
}

async function clearDeviceKeys() {
  if (!state.hidDevice?.native || state.deviceOutputBusy) return;
  if (!window.confirm(t('confirmClearDeviceKeys'))) return;
  state.deviceOutputBusy = true;
  updateDeviceOutputButtons();
  try {
    await postDeviceCommand('/api/device/clear', { confirmed: true });
    state.physicalImageCache.clear();
    showToast(t('deviceCleared'));
  } catch {
    showToast(t('deviceCommandFailed'));
  } finally {
    state.deviceOutputBusy = false;
    updateDeviceOutputButtons();
  }
}

function paintTileBackground(context, button, tileWidth = 1, tileHeight = 1, tileX = 0, tileY = 0) {
  const background = normalizeTileBackground(button?.background);
  if (!background) return;
  const width = tileWidth * 300;
  const height = tileHeight * 300;
  context.save();
  context.translate(-tileX * 300, -tileY * 300);
  if (background.type === 'solid') {
    context.fillStyle = background.color;
  } else if (background.type === 'radial') {
    const centerX = width / 2;
    const centerY = height / 2;
    const gradient = context.createRadialGradient(centerX, centerY, 0, centerX, centerY, Math.hypot(width, height) / 2);
    background.stops.forEach((stop) => gradient.addColorStop(stop.position / 100, stop.color));
    context.fillStyle = gradient;
  } else {
    const radians = (background.angle - 90) * Math.PI / 180;
    const length = Math.abs(width * Math.cos(radians)) + Math.abs(height * Math.sin(radians));
    const centerX = width / 2;
    const centerY = height / 2;
    const gradient = context.createLinearGradient(
      centerX - Math.cos(radians) * length / 2,
      centerY - Math.sin(radians) * length / 2,
      centerX + Math.cos(radians) * length / 2,
      centerY + Math.sin(radians) * length / 2
    );
    background.stops.forEach((stop) => gradient.addColorStop(stop.position / 100, stop.color));
    context.fillStyle = gradient;
  }
  context.fillRect(0, 0, width, height);
  context.restore();
}

async function drawWeatherIcon(context, weather, button, centerX, centerY, size) {
  const icon = new Image();
  try {
    icon.src = weatherIconSrc(weather, button);
    await icon.decode();
    context.drawImage(icon, centerX - size / 2, centerY - size / 2, size, size);
    return true;
  } catch {
    return false;
  } finally {
    icon.src = '';
  }
}

async function keyFaceAsset(button, physicalKey, profileAssets = state.profile.legacy?.assets, blank = false, tileAnchor = physicalKey - 1) {
  const asset = tileImageAsset(button, profileAssets);
  const action = button ? definition(button.actionId) : null;
  const faceTitle = buttonDeckDisplayText(button).trim();
  const faceTextColor = tileTextColor(button);
  const { width: tileWidth, height: tileHeight } = buttonSize(button);
  const resized = tileWidth > 1 || tileHeight > 1;
  const previewSizes = tilePreviewSizes(button);
  const scaledFont = (pixels, part = 'value') => tileCanvasFont(button, pixels, part, resized ? tileHeight : 1);
  const titleFont = () => scaledFont(previewSizes.title, 'title');
  const detailFont = (pixels) => scaledFont(pixels, 'detail');
  const iconFont = (pixels) => scaledFont(pixels, 'icon');
  const tileX = (physicalKey - 1) % 5 - (tileAnchor % 5);
  const tileY = Math.floor((physicalKey - 1) / 5) - Math.floor(tileAnchor / 5);
  const canvas = document.createElement('canvas');
  canvas.width = 300;
  canvas.height = 300;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('canvas_unavailable');
  context.fillStyle = '#000000';
  context.fillRect(0, 0, 300, 300);
  if (blank) return canvas;
  paintTileBackground(context, button, tileWidth, tileHeight, tileX, tileY);
  if (isGamePanel(button) && !asset) {
    context.translate(-tileX * 300, -tileY * 300);
    context.scale(tileWidth, tileHeight);
    drawGamePanel(context,button,{
      title:faceTitle, lang:state.lang, textColor:faceTextColor, resized,
      titleScale:tilePartCssScale(button,'title'), iconScale:tilePartScale(button,'icon'),
      background:normalizeTileBackground(button.background)
    });
    return canvas;
  }
  if (button?.actionId === 'star.panel' || providerOf(button)) {
    const cfg = button.config || {};
    if (asset?.mimeType?.startsWith('image/')) {
      const image = new Image();
      image.src = `data:${asset.mimeType};base64,${asset.data}`;
      try {
        await image.decode();
        context.drawImage(image,-tileX*300,-tileY*300,300*tileWidth,300*tileHeight);
        context.fillStyle='#0009';
        context.fillRect(0,0,300,300);
      } catch { /* Preserve the instruments even if an imported image is missing. */ }
    }
    context.translate(-tileX*300,-tileY*300);
    context.scale(tileWidth,tileHeight);
    if (providerOf(button)) {
      drawUsage(context,usageFace(button),{
        title:resized ? '' : faceTitle, provider:providerOf(button), textColor:faceTextColor,
        titleScale:tilePartScale(button,'title'), valueScale:tilePartCssScale(button,'value'),
        background:Boolean(asset || normalizeTileBackground(button.background))
      });
      return canvas;
    }
    drawPanel(context,panelData(cfg,starLink,state.lang),resized ? '' : faceTitle,cfg.style,faceTextColor,
      tilePartCssScale(button,cfg.field ? 'value' : 'icon'),tilePartScale(button,'title'),Boolean(asset || normalizeTileBackground(button.background)));
    return canvas;
  }
  if (asset?.mimeType?.startsWith('image/')) {
    const image = new Image();
    try {
      image.src = `data:${asset.mimeType};base64,${asset.data}`;
      await image.decode();
      if (resized) {
        const compositeWidth = 300 * tileWidth;
        const compositeHeight = 300 * tileHeight;
        context.translate(-tileX * 300, -tileY * 300);
        if (!normalizeTileBackground(button?.background)) {
          context.fillStyle = '#000000';
          context.fillRect(0, 0, compositeWidth, compositeHeight);
        }
        const scale = Math.max(compositeWidth / image.width, compositeHeight / image.height);
        const width = image.width * scale;
        const height = image.height * scale;
        context.drawImage(image, (compositeWidth - width) / 2, (compositeHeight - height) / 2, width, height);
        return canvas;
      }
      const imageHeight = faceTitle ? 228 : 300;
      const scale = Math.max(300 / image.width, imageHeight / image.height);
      const width = image.width * scale;
      const height = image.height * scale;
      context.drawImage(image, (300 - width) / 2, (imageHeight - height) / 2, width, height);
      if (imageHeight < 300 && !normalizeTileBackground(button?.background)) {
        context.fillStyle = '#000000';
        context.fillRect(0, imageHeight, 300, 300 - imageHeight);
      }
    } catch { /* Keep the standard key background if the saved image cannot be decoded. */ }
    finally { image.src = ''; }
  }
  if (resized) {
    // Paint the tile's content in one logical 300×300 coordinate space, scaled
    // across the whole tile. Each key image then contains only its own crop.
    context.translate(-tileX * 300, -tileY * 300);
    context.scale(tileWidth, tileHeight);
  }
  if (button?.actionId === 'system.metric') {
    const metric = button.config?.metric || 'cpu';
    const historyPresentation = button.config?.presentation === 'history';
    const compact = button.config?.presentation === 'compact';
    const minimal = button.config?.presentation === 'minimal';
    const ringPresentation = button.config?.presentation === 'ring' && metric !== 'net';
    const resized = buttonSize(button).width > 1 || buttonSize(button).height > 1;
    const tileTitle = buttonDeckDisplayText(button);
    const imageTitle = !resized && asset?.mimeType?.startsWith('image/');
    const label = resized || imageTitle ? '' : tileTitle;
    const accent = tileAccentColor(button);
    if (historyPresentation) {
      context.textAlign = 'left';
      context.textBaseline = 'middle';
      if (!asset?.mimeType?.startsWith('image/')) {
        context.fillStyle = accent;
        if (label) {
          if (metric === 'net') drawMetricNetworkIcon(context, 38, 50, iconFont(previewSizes.tileIcon), accent);
          else {
            context.font = `bold ${iconFont(previewSizes.tileIcon)}px "Segoe UI", sans-serif`;
            context.fillText(({ cpu: '◉', gpu: '▰', ram: '▤' })[metric] || '◉', 38, 50);
          }
        } else if (metric === 'net') drawMetricNetworkIcon(context, 150, 50, iconFont(previewSizes.tileIcon), accent);
        else {
          context.textAlign = 'center';
          context.font = `bold ${iconFont(previewSizes.tileIcon)}px "Segoe UI", sans-serif`;
          context.fillText(({ cpu: '◉', gpu: '▰', ram: '▤' })[metric] || '◉', 150, 50);
        }
      }
      if (label) {
        context.textAlign = asset?.mimeType?.startsWith('image/') ? 'center' : 'left';
        context.fillStyle = faceTextColor || '#f1f4f8';
        context.font = `bold ${titleFont()}px "Segoe UI", sans-serif`;
        context.fillText(label.slice(0, 22), asset?.mimeType?.startsWith('image/') ? 150 : 70, 50, asset?.mimeType?.startsWith('image/') ? 270 : 194);
      }
      context.textAlign = 'center';
      context.fillStyle = faceTextColor || accent;
      if (metric === 'net') {
        context.font = `bold ${scaledFont(previewSizes.metricNet)}px "Segoe UI", sans-serif`;
        fillCanvasTextToWidth(context, `↓ ${Number.isFinite(state.metrics.down) ? formatRate(state.metrics.down) : '—'}`, 150, 91, 270);
        context.fillStyle = faceTextColor || '#54c8ee';
        fillCanvasTextToWidth(context, `↑ ${Number.isFinite(state.metrics.up) ? formatRate(state.metrics.up) : '—'}`, 150, 117, 270);
        drawMetricHistoryChart(context, metric, 36, 141, 228, 96, accent);
      } else {
        context.font = `bold ${scaledFont(previewSizes.metricValue)}px "Segoe UI", sans-serif`;
        context.fillText(formatMetricValue(metric), 150, 106, 270);
        drawMetricHistoryChart(context, metric, 36, 148, 228, 90, accent);
      }
      if (imageTitle) {
        context.fillStyle = faceTextColor || '#e6ebf2';
        context.font = `bold ${titleFont()}px "Segoe UI", sans-serif`;
        context.fillText(tileTitle.slice(0, 24), 150, 278, 270);
      }
      return canvas;
    }
    if (minimal) {
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      if (label) {
        context.fillStyle = faceTextColor || '#cbd4e2';
        context.font = `bold ${titleFont()}px "Segoe UI", sans-serif`;
        context.fillText(label.toLocaleUpperCase(state.lang === 'es' ? 'es-CO' : 'en-US').slice(0, 22), 150, 61, 270);
      }
      context.fillStyle = faceTextColor || accent;
      if (metric === 'net') {
        context.font = `bold ${scaledFont(previewSizes.metricCompactNet)}px "Segoe UI", sans-serif`;
        context.fillText(`↓ ${Number.isFinite(state.metrics.down) ? formatRate(state.metrics.down) : '—'}`, 150, 136, 270);
        context.fillStyle = faceTextColor || accent;
        context.fillText(`↑ ${Number.isFinite(state.metrics.up) ? formatRate(state.metrics.up) : '—'}`, 150, 194, 270);
        const down = Number.isFinite(state.metrics.down) ? state.metrics.down : 0;
        const up = Number.isFinite(state.metrics.up) ? state.metrics.up : 0;
        const total = Math.max(down, up, 1);
        context.fillStyle = '#ffffff24';
        context.fillRect(36, 250, 228, 12);
        context.fillStyle = accent;
        context.fillRect(36, 250, 228 * down / total, 12);
      } else {
        const numeric = metric === 'ram' ? Number(state.metrics.ram?.percent) : Number(state.metrics[metric]);
        context.font = `bold ${scaledFont(previewSizes.metricCompactValue)}px "Segoe UI", sans-serif`;
        context.fillText(formatMetricValue(metric), 150, label ? 156 : 142, 270);
        context.fillStyle = '#ffffff24';
        context.fillRect(36, 246, 228, 15);
        context.fillStyle = accent;
        context.fillRect(36, 246, 228 * Math.max(0, Math.min(100, Number.isFinite(numeric) ? numeric : 0)) / 100, 15);
      }
      if (imageTitle) {
        context.fillStyle = faceTextColor || '#e6ebf2';
        context.font = `bold ${titleFont()}px "Segoe UI", sans-serif`;
        context.fillText(tileTitle.slice(0, 24), 150, 278, 270);
      }
      return canvas;
    }
    if (compact) {
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      if (label) {
        context.fillStyle = faceTextColor || '#cbd4e2';
        context.font = `bold ${titleFont()}px "Segoe UI", sans-serif`;
        context.fillText(label.slice(0, 22), 150, 62, 270);
      }
      context.fillStyle = faceTextColor || accent;
      if (metric === 'net') {
        context.font = `bold ${scaledFont(previewSizes.metricCompactNet)}px "Segoe UI", sans-serif`;
        context.fillText(`↓ ${Number.isFinite(state.metrics.down) ? formatRate(state.metrics.down) : '—'}`, 150, 174, 270);
        context.font = `bold ${scaledFont(previewSizes.metricCompactNet)}px "Segoe UI", sans-serif`;
        context.fillText(`↑ ${Number.isFinite(state.metrics.up) ? formatRate(state.metrics.up) : '—'}`, 150, 222, 270);
      } else {
        context.font = `bold ${scaledFont(previewSizes.metricCompactValue)}px "Segoe UI", sans-serif`;
        context.fillText(formatMetricValue(metric), 150, label ? 155 : 145, 270);
      }
      if (imageTitle) {
        context.fillStyle = faceTextColor || '#e6ebf2';
        context.font = `bold ${titleFont()}px "Segoe UI", sans-serif`;
        context.fillText(tileTitle.slice(0, 24), 150, 270, 270);
      }
      return canvas;
    }
    if (ringPresentation) {
      const numeric = metric === 'ram' ? Number(state.metrics.ram?.percent) : Number(state.metrics[metric]);
      const progress = Math.max(0, Math.min(100, Number.isFinite(numeric) ? numeric : 0));
      const centerX = 150; const centerY = 152; const radius = previewSizes.metricRingSize * 1.5 / (resized ? tileHeight : 1);
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillStyle = faceTextColor || '#f1f4f8';
      context.font = `bold ${titleFont()}px "Segoe UI", sans-serif`;
      if (label) context.fillText(label.slice(0, 22), 150, 43, 270);
      context.lineWidth = 16;
      context.lineCap = 'round';
      context.strokeStyle = '#ffffff20';
      context.beginPath(); context.arc(centerX, centerY, radius, -Math.PI / 2, Math.PI * 1.5); context.stroke();
      context.strokeStyle = accent;
      context.beginPath(); context.arc(centerX, centerY, radius, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * progress / 100)); context.stroke();
      context.fillStyle = faceTextColor || accent;
      context.font = `bold ${scaledFont(previewSizes.metricRingValue)}px "Segoe UI", sans-serif`;
      context.fillText(formatMetricValue(metric), centerX, centerY, 132);
      if (imageTitle) {
        context.fillStyle = faceTextColor || '#e6ebf2';
        context.font = `bold ${titleFont()}px "Segoe UI", sans-serif`;
        context.fillText(tileTitle.slice(0, 24), 150, 278, 270);
      }
      return canvas;
    }
    context.textAlign = 'left';
    context.textBaseline = 'middle';
    if (!asset?.mimeType?.startsWith('image/')) {
      context.fillStyle = accent;
      if (metric === 'net') {
        drawMetricNetworkIcon(context, 36, 81, iconFont(previewSizes.tileIcon), accent);
      } else {
        context.font = `bold ${iconFont(previewSizes.tileIcon)}px "Segoe UI", sans-serif`;
        context.fillText(({ cpu: '◉', gpu: '▰', ram: '▤' })[metric] || '◉', 36, 81);
      }
    }
    const metricLabelX = asset?.mimeType?.startsWith('image/') ? 36 : 150;
    const metricLabelWidth = asset?.mimeType?.startsWith('image/') ? 228 : 114;
    context.fillStyle = faceTextColor || '#f1f4f8';
    context.font = `bold ${titleFont()}px "Segoe UI", sans-serif`;
    context.fillText(label.slice(0, 16), metricLabelX, 81, metricLabelWidth);
    context.fillStyle = faceTextColor || accent;
    context.font = `bold ${scaledFont(previewSizes.metricValue)}px "Segoe UI", sans-serif`;
    if (metric === 'net') {
      const down = Number.isFinite(state.metrics.down) ? state.metrics.down : 0;
      const up = Number.isFinite(state.metrics.up) ? state.metrics.up : 0;
      const total = Math.max(down, up, 1);
      context.fillText('↓', 36, 137);
      context.font = `bold ${scaledFont(previewSizes.metricNet)}px "Segoe UI", sans-serif`;
      fillCanvasTextToWidth(context, Number.isFinite(state.metrics.down) ? formatRate(down) : '—', 84, 137, 178);
      context.fillStyle = faceTextColor || '#bac4d1';
      context.font = `bold ${scaledFont(previewSizes.metricNet)}px "Segoe UI", sans-serif`;
      context.fillText('↑', 36, 202);
      fillCanvasTextToWidth(context, Number.isFinite(state.metrics.up) ? formatRate(up) : '—', 84, 202, 178);
      context.fillStyle = '#6a7482';
      context.fillRect(36, imageTitle ? 222 : 252, 228, 15);
      context.fillStyle = accent;
      context.fillRect(36, imageTitle ? 222 : 252, 228 * down / total, 15);
    } else {
      context.fillText(formatMetricValue(metric), 36, 195, 228);
      const numeric = metric === 'ram' ? Number(state.metrics.ram?.percent) : Number(state.metrics[metric]);
      context.fillStyle = '#ffffff38';
      context.fillRect(36, 246, 228, 15);
      context.fillStyle = accent;
      context.fillRect(36, 246, 228 * Math.max(0, Math.min(100, Number.isFinite(numeric) ? numeric : 0)) / 100, 15);
    }
    if (imageTitle) {
      context.textAlign = 'center';
      context.fillStyle = faceTextColor || '#e6ebf2';
      context.font = `bold ${titleFont()}px "Segoe UI", sans-serif`;
      context.fillText(tileTitle.slice(0, 24), 150, 270, 270);
    }
    return canvas;
  }
  if (button?.actionId === 'system.clock') {
    const parts = clockParts(button);
    const resized = buttonSize(button).width > 1 || buttonSize(button).height > 1;
    const tileTitle = buttonDeckDisplayText(button);
    const imageTitle = !resized && asset?.mimeType?.startsWith('image/');
    const label = resized || imageTitle ? '' : tileTitle;
    const displayMode = button.config?.showDate === true || button.config?.displayMode === 'date' ? 'date' : 'time';
    if (displayMode === 'time' && button.config?.clockStyle === 'analog') {
      const centerX = 150; const centerY = 156; const radius = previewSizes.clockDial * 1.5 / (resized ? tileHeight : 1);
      const accent = tileAccentColor(button);
      context.textAlign = 'center'; context.textBaseline = 'middle';
      context.fillStyle = faceTextColor || '#f1f4f8';
      context.font = `bold ${titleFont()}px "Segoe UI", sans-serif`;
      if (label) context.fillText(label.slice(0, 22), 150, 39, 270);
      context.fillStyle = '#090d16'; context.strokeStyle = accent; context.lineWidth = 5;
      context.beginPath(); context.arc(centerX, centerY, radius, 0, Math.PI * 2); context.fill(); context.stroke();
      context.strokeStyle = '#d8e2f044'; context.lineWidth = 2;
      for (let mark = 0; mark < 12; mark += 1) {
        const angle = (mark * Math.PI / 6) - Math.PI / 2;
        const start = radius - (mark % 3 === 0 ? 13 : 8);
        context.beginPath();
        context.moveTo(centerX + Math.cos(angle) * start, centerY + Math.sin(angle) * start);
        context.lineTo(centerX + Math.cos(angle) * (radius - 4), centerY + Math.sin(angle) * (radius - 4));
        context.stroke();
      }
      const hourAngle = ((parts.clockHour % 12) + parts.clockMinute / 60) * Math.PI / 6 - Math.PI / 2;
      const minuteAngle = parts.clockMinute * Math.PI / 30 - Math.PI / 2;
      context.lineCap = 'round'; context.lineWidth = 9 / (resized ? tileHeight : 1); context.strokeStyle = '#f2f6fc';
      context.beginPath(); context.moveTo(centerX, centerY); context.lineTo(centerX + Math.cos(hourAngle) * radius * 0.51, centerY + Math.sin(hourAngle) * radius * 0.51); context.stroke();
      context.lineWidth = 6 / (resized ? tileHeight : 1); context.strokeStyle = accent;
      context.beginPath(); context.moveTo(centerX, centerY); context.lineTo(centerX + Math.cos(minuteAngle) * radius * 0.77, centerY + Math.sin(minuteAngle) * radius * 0.77); context.stroke();
      context.fillStyle = '#f6f8fc'; context.beginPath(); context.arc(centerX, centerY, 9 / (resized ? tileHeight : 1), 0, Math.PI * 2); context.fill();
      if (button.config?.showZone === true) {
        context.fillStyle = '#aab6c6'; context.font = `bold ${detailFont(9)}px "Segoe UI", sans-serif`;
        context.fillText(parts.zone.slice(0, 24), 150, 246, 270);
      }
      if (imageTitle) {
        context.fillStyle = faceTextColor || '#e6ebf2';
        context.font = `bold ${titleFont()}px "Segoe UI", sans-serif`;
        context.fillText(tileTitle.slice(0, 24), 150, 278, 270);
      }
      return canvas;
    }
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = faceTextColor || '#f1f4f8';
    context.font = `bold ${titleFont()}px "Segoe UI", sans-serif`;
    context.fillText(label.slice(0, 22), 150, 82, 270);
    context.fillStyle = faceTextColor || tileAccentColor(button);
    const hourFormat = button.config?.hourFormat === false || button.config?.hourFormat === '12h' ? '12h' : '24h';
    context.font = `bold ${scaledFont(previewSizes.clockValue)}px "Segoe UI", sans-serif`;
    const showZone = button.config?.showZone === true && displayMode === 'time';
    fillCanvasTextToWidth(context, (displayMode === 'date' ? parts.date : parts.time).slice(0, 24), 150, showZone ? 151 : 178, 280);
    if (button.config?.showZone === true && displayMode === 'time') {
      context.fillStyle = faceTextColor || '#aab6c6';
      context.font = `bold ${detailFont(9)}px "Segoe UI", sans-serif`;
      context.fillText(parts.zone.slice(0, 24), 150, 224, 270);
    }
    if (imageTitle) {
      context.fillStyle = faceTextColor || '#e6ebf2';
      context.font = `bold ${titleFont()}px "Segoe UI", sans-serif`;
      context.fillText(tileTitle.slice(0, 24), 150, 270, 270);
    }
    return canvas;
  }
  if (button?.actionId === 'system.weather') {
    const weather = state.weather.get(String(button.config?.city || '').trim());
    const title = buttonDeckDisplayText(button);
    const imageTitle = !resized && asset?.mimeType?.startsWith('image/');
    const layout = button.config?.layout || 'summary';
    const compact = layout === 'compact';
    const iconLayout = layout === 'icon';
    const extendedDetails = layout === 'forecast' || layout === 'thermal';
    if (layout === 'air-quality') {
      const standard = button.config?.aqiStandard === 'us' ? 'us' : 'european';
      const aqi = airQualityValue(weather, button);
      const accent = tileAccentColor(button);
      const centerX = 150;
      const centerY = 104;
      const radius = 43;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillStyle = faceTextColor || '#e6ebf2';
      context.font = `bold ${Math.min(detailFont(9), 24)}px "Segoe UI", sans-serif`;
      fillCanvasTextToWidth(context, standard === 'us' ? 'US AQI' : 'EU AQI', centerX, 27, 270, 12);
      context.lineWidth = 13;
      context.lineCap = 'round';
      context.strokeStyle = '#ffffff20';
      context.beginPath();
      context.arc(centerX, centerY, radius, -Math.PI / 2, Math.PI * 1.5);
      context.stroke();
      if (aqi !== null) {
        const aqiMaximum = standard === 'us' ? 500 : 100;
        context.strokeStyle = accent;
        context.beginPath();
        context.arc(centerX, centerY, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(aqiMaximum, aqi) / aqiMaximum);
        context.stroke();
      }
      context.fillStyle = faceTextColor || accent;
      context.font = `bold ${Math.min(scaledFont(previewSizes.weatherValue, 'value'), 58)}px "Segoe UI", sans-serif`;
      fillCanvasTextToWidth(context, aqi === null ? '—' : String(aqi), centerX, centerY - 1, 82, 10);
      context.fillStyle = faceTextColor || accent;
      context.font = `bold ${Math.min(scaledFont(previewSizes.weatherCondition, 'condition'), 38)}px "Segoe UI", sans-serif`;
      fillCanvasTextToWidth(context, airQualityLabel(aqi, standard), centerX, 167, 270, 18);
      context.fillStyle = faceTextColor || '#aab6c6';
      context.font = `bold ${Math.min(detailFont(12), 30)}px "Segoe UI", sans-serif`;
      fillCanvasTextToWidth(context, airQualityDetail(weather), centerX, 211, 270, 18);
      context.fillStyle = faceTextColor || '#aab6c6';
      context.font = `bold ${Math.min(scaledFont(previewSizes.weatherLocation, 'location'), 27)}px "Segoe UI", sans-serif`;
      fillCanvasTextToWidth(context, weatherTileLocationLabel(weather, button).slice(0, 24), centerX, 258, 270, 16);
      return canvas;
    }
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = faceTextColor || tileAccentColor(button);
    context.font = `bold ${titleFont()}px "Segoe UI", sans-serif`;
    if (!resized && !imageTitle) context.fillText(title.slice(0, 22), 150, iconLayout ? 15 : 54, 270);
    if (iconLayout) {
      const iconSize = previewSizes.weatherIcon * 3 * tilePartScale(button, 'icon') / (resized ? tileHeight : 1);
      if (!await drawWeatherIcon(context, weather, button, 150, 102, iconSize)) {
        context.font = `bold ${iconFont(previewSizes.weatherIcon)}px "Segoe UI Emoji", sans-serif`;
        context.fillText('☁', 150, 102, 100);
      }
    }
    context.fillStyle = faceTextColor || tileAccentColor(button);
    context.font = `bold ${scaledFont(previewSizes.weatherValue)}px "Segoe UI", sans-serif`;
    context.fillText(weatherValueLabel(weather, button), 150, iconLayout ? 220 : 142, 260);
    context.fillStyle = faceTextColor || '#c5d2e2';
    context.font = `bold ${scaledFont(previewSizes.weatherLocation, 'location')}px "Segoe UI", sans-serif`;
    context.fillText(weatherTileLocationLabel(weather, button).slice(0, 24), 150, iconLayout ? 284 : 205, 270);
    if (!compact && !iconLayout) {
      context.fillStyle = faceTextColor || '#91a2b7';
      context.font = `bold ${scaledFont(previewSizes.weatherCondition, 'condition')}px "Segoe UI", sans-serif`;
      context.fillText(weatherDetailLabel(weather, button), 150, 246, 270);
    }
    if (imageTitle) {
      context.fillStyle = faceTextColor || '#e6ebf2';
      context.font = `bold ${titleFont()}px "Segoe UI", sans-serif`;
      context.fillText(title.slice(0, 24), 150, 270, 270);
    }
    return canvas;
  }
  if (button?.actionId === 'profile.pageIndicator') {
    const pageCount = Math.max(1, state.profile.pages.length);
    const currentPageNumber = state.profile.activePage + 1;
    const accent = tileAccentColor(button);
    const radius = 82;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.lineWidth = 9;
    context.strokeStyle = '#ffffff24';
    context.beginPath();
    context.arc(150, 140, radius, -Math.PI / 2, Math.PI * 1.5);
    context.stroke();
    context.strokeStyle = accent;
    context.beginPath();
    context.arc(150, 140, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * currentPageNumber / pageCount);
    context.stroke();
    context.fillStyle = faceTextColor || accent;
    context.font = `bold ${scaledFont(38)}px "Segoe UI", sans-serif`;
    context.fillText(String(currentPageNumber).padStart(2, '0'), 150, 132, 210);
    context.fillStyle = faceTextColor || '#aab6c6';
    context.font = `bold ${detailFont(10)}px "Segoe UI", sans-serif`;
    context.fillText(`${currentPageNumber} / ${pageCount}`, 150, 180, 190);
    if (faceTitle && !resized) {
      context.fillStyle = faceTextColor || '#e6ebf2';
      context.font = `bold ${titleFont()}px "Segoe UI", sans-serif`;
      context.fillText(faceTitle.slice(0, 24), 150, 270, 270);
    }
    return canvas;
  }
  context.fillStyle = tileActionIconColor(button, action);
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.font = `${iconFont(previewSizes.keyIcon)}px "Segoe UI", Arial, sans-serif`;
  if (!asset?.mimeType?.startsWith('image/')) {
    const appIcon = button?.actionId === 'system.open' && button.applicationIcon?.mimeType === 'image/png' ? button.applicationIcon : null;
    if (appIcon?.data) {
      const image = new Image();
      try {
        image.src = `data:${appIcon.mimeType};base64,${appIcon.data}`;
        await image.decode();
        const size = Math.min(264, previewSizes.keyIcon * 3 * tilePartScale(button, 'icon') / (resized ? tileHeight : 1));
        const iconCenterY = faceTitle ? (resized ? 145 : 105) : 150;
        context.drawImage(image, 150 - size / 2, iconCenterY - size / 2, size, size);
      } catch { /* Fall back to the standard action symbol if the saved icon is invalid. */ }
      finally { image.src = ''; }
    } else {
      context.fillText((typeof button?.icon === 'string' ? button.icon.trim() : '') || action?.icon || String(physicalKey), 150, faceTitle ? (resized ? 145 : 105) : 150, 260);
    }
  }
  if (resized) return canvas;
  const lines = deckTitleLines(faceTitle);
  context.font = `bold ${titleFont()}px "Segoe UI", sans-serif`;
  context.fillStyle = faceTextColor || '#e6ebf2';
  if (asset?.mimeType?.startsWith('image/')) {
    context.fillText(lines.join(' ').slice(0, 22), 150, 264, 270);
  } else {
    const lineHeight = Math.max(25, titleFont() + 8);
    const firstLine = 268 - (Math.min(3, lines.length) - 1) * lineHeight;
    lines.slice(0, 3).forEach((entry, index) => context.fillText(entry, 150, firstLine + index * lineHeight, 270));
  }
  return canvas;
}

function bytesToBase64(bytes) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 0x8000, bytes.length)));
  }
  return btoa(binary);
}

async function prepareKeyImage(physicalKey, button, profileAssets, blank = false, tileAnchor = physicalKey - 1) {
  const face = await keyFaceAsset(button, physicalKey, profileAssets, blank, tileAnchor);
  try {
    const jpegBase64 = await encodeSs550KeyImage(face, { quality: 0.82, base64: true });
    return { physicalKey, jpegBase64 };
  } finally {
    face.width = 0;
    face.height = 0;
  }
}

async function showScreensaverFrame(frameIndex, clearFirst) {
  if (!state.deckScreenSaverActive || !state.hidDevice?.native || state.deckScreenSleeping) return;
  if (state.screenSaverFrameBusy) {
    // Keep only the newest requested frame so slow image encoding cannot build a queue.
    state.screenSaverFramePending = { frameIndex, clearFirst, generation: state.screenSaverGeneration };
    return;
  }
  state.screenSaverFrameBusy = true;
  const generation = state.screenSaverGeneration;
  try {
  const saver = currentPage()?.buttons?.find((button) => button?.actionId === 'system.screensaver');
  const refs = saver?.config?.imageRefs || [];
  const assets = state.profile.legacy?.assets || {};
  const asset = refs.length ? assets[String(refs[frameIndex % refs.length] || '').toLowerCase()] : null;
  let image = null;
  if (asset?.mimeType?.startsWith('image/')) {
    image = new Image();
    image.src = `data:${asset.mimeType};base64,${asset.data}`;
    try { await image.decode(); } catch { image = null; }
  }
  if (!state.deckScreenSaverActive || generation !== state.screenSaverGeneration) {
    image?.removeAttribute('src');
    return;
  }
  const wide = document.createElement('canvas'); wide.width = 500; wide.height = 300;
  const wideContext = wide.getContext('2d');
  wideContext.fillStyle = '#000'; wideContext.fillRect(0, 0, 500, 300);
  if (image?.naturalWidth) {
    const scale = Math.max(500 / image.naturalWidth, 300 / image.naturalHeight);
    const width = image.naturalWidth * scale; const height = image.naturalHeight * scale;
    wideContext.drawImage(image, (500 - width) / 2, (300 - height) / 2, width, height);
  }
  const entries = [];
  for (let physicalKey = 1; physicalKey <= 15; physicalKey += 1) {
    const tile = document.createElement('canvas'); tile.width = 100; tile.height = 100;
    const context = tile.getContext('2d');
    const column = (physicalKey - 1) % 5; const row = Math.floor((physicalKey - 1) / 5);
    context.drawImage(wide, column * 100, row * 100, 100, 100, 0, 0, 100, 100);
    const jpegBase64 = await encodeSs550KeyImage(tile,{base64:true});
    entries.push({ physicalKey, jpegBase64 });
  }
  image?.removeAttribute('src');
  if (!state.deckScreenSaverActive || generation !== state.screenSaverGeneration) return;
  try {
    const { response, data } = await requestJsonWithTimeout('/api/device/images', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ images: entries, screensaver:true, singleRefresh:state.singlePageRefresh,
        clearBeforeSync:clearFirst && !state.singlePageRefresh })
    }, localRequestTimeouts.imageBatch);
    if (!response.ok) throw new Error(data?.error || 'screensaver_send_failed');
    // Screensaver frames never belong to the page cache.
  } catch { /* On wake, the normal active page is restored by the next HID event. */ }
  } finally {
    state.screenSaverFrameBusy = false;
    const pending = state.screenSaverFramePending;
    state.screenSaverFramePending = null;
    if (pending && state.deckScreenSaverActive && pending.generation === state.screenSaverGeneration) {
      queueMicrotask(() => { void showScreensaverFrame(pending.frameIndex, pending.clearFirst); });
    }
  }
}

async function prepareKeyImageBatch(entries) {
  const images = new Array(entries.length);
  let nextIndex = 0;
  const worker = async () => {
    while (nextIndex < entries.length) {
      const index = nextIndex++;
      const { physicalKey, button, profileAssets, blank = false, tileAnchor = physicalKey - 1, cachePage } = entries[index];
      try {
        const reusable = keyImageRenderCacheEntry({ physicalKey, button, profileAssets, blank, tileAnchor, cachePage });
        const cached = reusable?.images.get(physicalKey);
        if (reusable && cached?.signature === reusable.signature) {
          images[index] = cached.image;
          continue;
        }
        images[index] = await prepareKeyImage(physicalKey, button, profileAssets, blank, tileAnchor);
        if (reusable) reusable.images.set(physicalKey, { signature: reusable.signature, image: images[index] });
      } catch (error) {
        throw Object.assign(new Error(error?.message || 'image_prepare_failed'), { failedKey: physicalKey, cause: error });
      }
    }
  };
  const results = await Promise.allSettled(Array.from({ length: Math.min(3, entries.length) }, worker));
  const failure = results.find((result) => result.status === 'rejected');
  if (failure) throw failure.reason;
  return images;
}

function dynamicKeyImageSignature(button) {
  if (providerOf(button)) return [providerOf(button),usageFace(button)];
  if (isGamePanel(button)) return [button.config.poePanel,button.config.silverPanel,button.config.game,button.config.panel,button.config.shortcut];
  if (button?.actionId === 'star.panel') return [button.config,panelData(button.config || {},starLink,state.lang)];
  if (button?.actionId === 'system.metric') {
    const metric = button.config?.metric || 'cpu';
    const presentation = button.config?.presentation || 'dashboard';
    const barPixels = (value) => Math.round(248 * Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0)) / 100);
    if (metric === 'net') {
      const down = Number.isFinite(state.metrics.down) ? state.metrics.down : 0;
      const up = Number.isFinite(state.metrics.up) ? state.metrics.up : 0;
      const total = Math.max(down, up, 1);
      return [metric, formatRate(down), formatRate(up), Math.round(248 * down / total), presentation, tileAccentColor(button), ...(presentation === 'history' ? [metricHistorySignature(metric)] : [])];
    }
    const value = state.metrics[metric];
    const numeric = metric === 'ram' ? Number(state.metrics.ram?.percent) : Number(value);
    const detail = metric === 'ram' && state.metrics.ram
      ? `${formatBytes(state.metrics.ram.used)} / ${formatBytes(state.metrics.ram.total)}`
      : t('metricLive');
    return [metric, formatMetricValue(metric), barPixels(numeric), detail, presentation, tileAccentColor(button), ...(presentation === 'history' ? [metricHistorySignature(metric)] : [])];
  }
  if (button?.actionId === 'system.clock') {
    const parts = clockParts(button);
    const displayMode = button.config?.showDate === true || button.config?.displayMode === 'date' ? 'date' : 'time';
    return [displayMode, button.config?.clockStyle || 'digital', displayMode === 'date' ? parts.date : parts.time, parts.clockHour, parts.clockMinute, button.config?.showZone === true && displayMode === 'time' ? parts.zone : ''];
  }
  if (button?.actionId === 'system.weather') {
    const weather = state.weather.get(String(button.config?.city || '').trim());
    const selectedDay = weatherSelectedDay(weather, button);
    return [weatherTileLocationLabel(weather, button), weatherValueLabel(weather, button), selectedDay?.code ?? weather?.code, selectedDay?.windSpeed ?? weather?.windSpeed, weather?.isDay, selectedDay?.high, selectedDay?.low, selectedDay?.precipitationProbability, selectedDay?.uvIndex, weather?.humidity, weather?.apparentTemperature, weather?.high, weather?.low, weather?.precipitationProbability, weather?.uvIndex, weather?.airQuality?.europeanAqi, weather?.airQuality?.usAqi, weather?.airQuality?.pm25, weather?.airQuality?.pm10, button.config?.aqiStandard, button.config?.layout || 'summary', tileAccentColor(button), tileTextColor(button)];
  }
  return null;
}

function keyImageRenderCacheEntry({ physicalKey, button, profileAssets, blank, tileAnchor, cachePage }) {
  if (!cachePage) return null;
  const asset = tileImageAsset(button, profileAssets);
  let assetId = 0;
  if (asset && typeof asset === 'object') {
    assetId = keyFaceAssetIds.get(asset) || 0;
    if (!assetId) {
      assetId = ++nextKeyFaceAssetId;
      keyFaceAssetIds.set(asset, assetId);
    }
  }
  const action = definition(button?.actionId);
  const signature = JSON.stringify([
    state.lang,
    physicalKey,
    tileAnchor,
    blank,
    buttonDeckDisplayText(button),
    tileTextColor(button),
    button?.icon || '',
    JSON.stringify(normalizeTileBackground(button?.background)),
    button?.textSize || 22,
    JSON.stringify(button?.tileSizes || {}),
    buttonSize(button),
    assetId,
    action?.icon,
    dynamicKeyImageSignature(button),
    button?.actionId === 'profile.pageIndicator' ? [state.profile.activePage, state.profile.pages.length] : null
  ]);
  let images = state.keyImageRenderCache.get(cachePage);
  if (!images) {
    images = new Map();
    state.keyImageRenderCache.set(cachePage, images);
  }
  return { images, signature };
}

async function sendKeyImageBatch(entries, { clearBeforeSync = false, changedOnly = false, singleRefresh = false } = {}) {
  const images = await prepareKeyImageBatch(entries);
  if (state.deckScreenSleeping || state.deckScreenSaverActive || !state.hidDevice?.native ||
      (!clearBeforeSync && entries[0]?.cachePage !== currentPage())) {
    return { sent: 0, total: 0, skipped: images.length, physicalKeys: [] };
  }
  const changedImages = changedOnly && !clearBeforeSync
    ? images.filter((image) => state.physicalImageCache.get(image.physicalKey) !== image.jpegBase64)
    : images;
  if (!changedImages.length) return { sent: 0, total: 0, skipped: images.length, physicalKeys: [] };
  // If the request times out, the host may still have sent part of the page.
  if (clearBeforeSync) state.physicalImageCache.clear();
  else for (const image of changedImages) state.physicalImageCache.delete(image.physicalKey);
  const { response, data: result } = await requestJsonWithTimeout('/api/device/images', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      images: changedImages,
      ...(clearBeforeSync ? { clearBeforeSync: true } : {}),
      ...(singleRefresh && changedImages.length > 1 ? { singleRefresh: true } : {})
    })
  }, localRequestTimeouts.imageBatch);
  if (!response.ok) {
    if (!clearBeforeSync && Number.isInteger(result?.sent) && result.sent > 0) {
      changedImages.slice(0, result.sent).forEach((image) => state.physicalImageCache.set(image.physicalKey, image.jpegBase64));
    }
    const error = new Error(result?.error || 'image_send_failed');
    Object.assign(error, result || {}, { batchTotal: changedImages.length, batchSent: Number.isInteger(result?.sent) ? result.sent : 0 });
    throw error;
  }
  changedImages.forEach((image) => state.physicalImageCache.set(image.physicalKey, image.jpegBase64));
  return { ...result, sent: changedImages.length, total: changedImages.length, skipped: images.length - changedImages.length };
}

async function sendCurrentPageImages(clearBeforeSync = false) {
  if (!state.hidDevice?.native) return;
  if (state.deckScreenSleeping || state.deckScreenSaverActive) return;
  if (state.deviceOutputBusy || state.metricImagesBusy) {
    state.pageImagesPending = true;
    if (clearBeforeSync) deviceConnectSyncPending = true;
    return;
  }
  const page = currentPage();
  const started = navigationStartedAt;
  navigationStartedAt = null;
  const restoring = restoreDisplayPending;
  restoreDisplayPending = false;
  const resendAll = clearBeforeSync || forceIndividualRefresh || restoring;
  const singleRefresh = (started !== null || restoring) && !clearBeforeSync && !forceIndividualRefresh && state.singlePageRefresh;
  forceIndividualRefresh = false;
  const profileAssets = state.profile.legacy?.assets ?? null;
  const entries = Array.from({ length: 15 }, (_, index) => {
    const resolved = buttonAnchorAt(page, index);
    const button = resolved?.button || null;
    return { button: button ? { ...button } : null, physicalKey: index + 1, tileAnchor: resolved?.anchor ?? index, profileAssets, blank: !button, cachePage: page };
  });
  state.deviceOutputBusy = true;
  updateDeviceOutputButtons();
  let sent = 0;
  let failedKey = entries[0].physicalKey;
  try {
    const result = await sendKeyImageBatch(entries, {clearBeforeSync, changedOnly: !resendAll, singleRefresh});
    sent = result.sent;
    if (page === currentPage() && (sent > 0 || clearBeforeSync)) {
      const elapsed = started === null ? '' : ' · ' + Math.round(performance.now() - started) + ' ms';
      showToast(t('pageImagesSent', { count: String(sent) }) + elapsed);
    }
  } catch (error) {
    sent = Number.isInteger(error?.batchSent) ? error.batchSent : (Number.isInteger(error?.sent) ? error.sent : sent);
    failedKey = Number.isInteger(error?.failedKey) && error.failedKey > 0
      ? error.failedKey
      : entries[Math.min(sent, entries.length - 1)].physicalKey;
    const total = Number.isInteger(error?.batchTotal) && error.batchTotal > 0 ? error.batchTotal : entries.length;
    const detail = String(error?.message || t('imageSendFailed')).replace(/\s+/g, ' ').slice(0, 180);
    showToast(t('pageImagesPartial', { sent: String(sent), total: String(total), key: String(failedKey), error: detail }));
  } finally {
    state.deviceOutputBusy = false;
    updateDeviceOutputButtons();
  }
}

function renderActions() {
  const list = document.querySelector('#actionList');
  const query = state.query.trim().toLocaleLowerCase(state.lang);
  const matching = state.actions.filter((action) => {
    const category = localizedText(action.category);
    const name = localizedText(action.name);
    const description = localizedText(action.description);
    return !query || `${name} ${category} ${description}`.toLocaleLowerCase(state.lang).includes(query);
  });
  list.replaceChildren();
  const renderGroup = (categoryName, actions, open) => {
    const group = document.createElement('details');
    group.className = 'action-group';
    group.open = open;
    const summary = document.createElement('summary');
    const heading = document.createElement('span');
    heading.textContent = categoryName;
    const count = document.createElement('small');
    count.textContent = String(actions.length);
    summary.append(heading, count);
    group.append(summary);
    const items = document.createElement('div');
    items.className = 'action-group-items';
    actions.forEach((action) => {
      const card = document.createElement('div');
      card.className = 'action-card';
      card.draggable = true;
      card.dataset.actionId = action.id;
      card.addEventListener('dragstart', (event) => {
        if (event.target.closest('.action-favorite-button')) { event.preventDefault(); return; }
        event.dataTransfer.setData('text/action-id', action.id);
      });
      card.addEventListener('click', () => assignAction(action.id));
      const icon = document.createElement('span');
      icon.className = 'action-icon';
      icon.textContent = action.icon;
      const copy = document.createElement('span');
      copy.className = 'action-card-copy';
      const name = document.createElement('div');
      name.className = 'action-label';
      name.textContent = localizedText(action.name, action.id);
      copy.append(name);
      const descriptionText = localizedText(action.description);
      if (descriptionText) {
        const description = document.createElement('small');
        description.className = 'action-description';
        description.textContent = descriptionText;
        copy.append(description);
      }
      const favorite = document.createElement('button');
      favorite.type = 'button';
      favorite.className = 'action-favorite-button';
      const isFavorite = state.favoriteActionIds.has(action.id);
      favorite.textContent = isFavorite ? '★' : '☆';
      favorite.title = t(isFavorite ? 'removeFavorite' : 'addFavorite');
      favorite.setAttribute('aria-label', `${favorite.title}: ${name.textContent}`);
      favorite.setAttribute('aria-pressed', String(isFavorite));
      favorite.addEventListener('dragstart', (event) => { event.preventDefault(); event.stopPropagation(); });
      favorite.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (state.favoriteActionIds.has(action.id)) state.favoriteActionIds.delete(action.id);
        else state.favoriteActionIds.add(action.id);
        if (!writeFavoriteActionIds()) showToast(t('favoritesSaveError'));
        renderActions();
      });
      card.append(icon, copy, favorite);
      items.append(card);
    });
    group.append(items);
    list.append(group);
  };
  if (!query) {
    const favorites = matching.filter((action) => state.favoriteActionIds.has(action.id));
    if (favorites.length) renderGroup(t('favorites'), favorites, true);
  }
  const grouped = new Map();
  const categorized = query ? matching : matching.filter((action) => !state.favoriteActionIds.has(action.id));
  categorized.forEach((action) => {
    const category = localizedText(action.category);
    if (!grouped.has(category)) grouped.set(category, []);
    grouped.get(category).push(action);
  });
  [...grouped].forEach(([categoryName, actions], index) => {
    renderGroup(categoryName, actions, Boolean(query) || index === 0);
  });
  if (matching.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'editor-empty';
    empty.textContent = t('noActions');
    list.append(empty);
  }
}

function renderEditor() {
  const editor = document.querySelector('#selectionEditor');
  const button = currentButton();
  setInspectorTab(state.inspectorTab);
  if (!button) {
    editor.hidden = true;
    editor.replaceChildren();
    return;
  }
  editor.hidden = false;
  const editableButton = button || { actionId: '', title: '', icon: '', config: {} };
  const hasAction = Boolean(editableButton.actionId);
  const action = hasAction ? definition(editableButton.actionId) : null;
  if (!hasAction) {
    const heading = document.createElement('div');
    heading.className = 'editor-title';
    heading.textContent = `${t('selectedKey', { n: state.selectedKey + 1 })} · ${button ? t('keyAppearance') : t('emptyKey')}`;
    const summary = document.createElement('div');
    summary.className = 'editor-empty';
    summary.textContent = t('assignHint');
    editor.replaceChildren(heading, summary);
    appendTileDesignEditor(editor, editableButton, true);
    return;
  }
  if (!action) {
    const heading = document.createElement('div');
    heading.className = 'editor-title';
    heading.textContent = `${t('selectedKey', { n: state.selectedKey + 1 })} · ${t('unknownAction')}`;
    const summary = document.createElement('div');
    summary.className = 'editor-empty';
    summary.textContent = `${t('legacyActionId')}: ${button.legacy?.UUID || button.actionId}`;
    editor.replaceChildren(heading, summary);
    appendLegacyDetails(editor, button);
    appendTileDesignEditor(editor, button, true);
    return;
  }
  const actions = document.createElement('div');
  actions.className = 'editor-actions';
  const kind = document.createElement('span');
  kind.className = 'action-category';
  kind.textContent = localizedText(action.name, action.id);
  if ((button.actionId === 'star.panel' && button.config?.command) || isProfileNavigationAction(button.actionId) || ['system.open', 'system.openFolder', 'system.website', 'system.hotkey', 'system.text', 'multi.action', 'system.switch', 'system.screenOff', 'system.screensaver', 'media.playPause', 'media.mute', 'media.previous', 'media.next', 'media.stop', 'media.volumeUp', 'media.volumeDown'].includes(button.actionId)) {
    const run = document.createElement('button');
    run.type = 'button';
    run.className = 'mini-button';
    run.textContent = t('testAction');
    if (isGamePanel(button) && !hasShortcut(button)) run.disabled = true;
    let testActionBusy = false;
    run.addEventListener('click', async () => {
      if (testActionBusy) return;
      testActionBusy = true;
      run.disabled = true;
      try { await executeConfiguredAction(button); }
      finally {
        setTimeout(() => {
          testActionBusy = false;
          if (run.isConnected) run.disabled = false;
        }, 300);
      }
    });
    actions.append(kind, run);
  } else {
    actions.append(kind);
  }
  editor.replaceChildren();
  const heading = document.createElement('div');
  heading.className = 'editor-title';
  heading.textContent = t('selectedKey', { n: state.selectedKey + 1 });
  editor.append(heading, actions);
  if (isGamePanel(button)) {
    const hint = document.createElement('small');
    hint.className = 'field-hint';
    hint.textContent = !hasShortcut(button)
      ? (state.lang === 'es' ? 'Sin asignar. Si el juego permite vincular este panel a una tecla, usa «Capturar tecla» para grabarla aquí.' : 'Unbound. If the game supports a key for this panel, record it here with Capture key.')
      : (state.lang === 'es' ? 'Usa el SS-550 con Path of Exile 2 en primer plano. Si cambiaste el atajo en el juego, grábalo aquí.' : 'Use the SS-550 with Path of Exile 2 in the foreground. Record your in-game binding here if it differs.');
    if (isSilverPanel(button)) hint.textContent = hint.textContent.replace('Path of Exile 2','Silver Palace');
    const space = spacePanel(button);
    if (space) hint.textContent = space.galaxy
      ? (state.lang === 'es' ? 'Usa las teclas naranjas dentro del mapa galáctico de No Man’s Sky.' : 'Use the orange keys inside the No Man’s Sky galaxy map.')
      : hint.textContent.replace('Path of Exile 2', space.name);
    editor.append(hint);
  }
  if (button.actionId === 'star.panel') appendStarEditor(editor,button,state.profile,state.lang,() => {
    saveProfile();
    renderGrid();
    renderEditor();
  });
  if (button.actionId === 'system.screensaver') appendScreensaverEditor(editor, button);
  if (providerOf(button)) appendUsageEditor(editor,button,usageClient,state.lang,showToast);
  const configFields = action.configSchema.filter((field) => field.key !== 'accentColor');
  if (configFields.length) {
    const section = document.createElement('div');
    section.className = 'config-section';
    const title = document.createElement('div');
    title.className = 'field-label config-heading';
    const usesTileData = ['system.metric', 'system.clock', 'system.weather'].includes(button.actionId);
    title.textContent = usesTileData ? t('tileContentSettings') : t('configuration');
    section.append(title);
    configFields.forEach((field) => {
      const visualChoiceField = (button.actionId === 'system.metric' && field.key === 'presentation')
        || (button.actionId === 'system.clock' && field.key === 'clockStyle')
        || (button.actionId === 'system.weather' && field.key === 'layout');
      const fieldLabel = document.createElement(visualChoiceField ? 'div' : 'label');
      fieldLabel.className = visualChoiceField ? 'field-label visual-choice-field' : 'field-label';
      fieldLabel.dataset.configKey = field.key;
      fieldLabel.textContent = localizedText(field.label, field.key);
      let control;
      if (field.type === 'textarea') {
        control = document.createElement('textarea');
        control.rows = Number.isInteger(field.rows) ? Math.min(8, Math.max(2, field.rows)) : 3;
        control.maxLength = Number.isInteger(field.maxLength) ? Math.min(3000, Math.max(1, field.maxLength)) : 3000;
      } else if (field.type === 'select') {
        control = document.createElement('select');
        for (const option of field.options) {
          if (button.actionId === 'system.metric' && field.key === 'presentation' && option.value === 'ring' && button.config?.metric === 'net') continue;
          const choice = document.createElement('option');
          choice.value = option.value;
          choice.textContent = localizedText(option.label, option.value);
          control.append(choice);
        }
        if (visualChoiceField) {
          control.classList.add('visual-choice-source');
          control.tabIndex = -1;
          control.setAttribute('aria-hidden', 'true');
        }
      } else if (field.type === 'destination-profile' || field.type === 'destination-page') {
        control = document.createElement('select');
        const pickingProfile = field.type === 'destination-profile';
        const { profile } = profileDestination(button.config);
        const choices = pickingProfile ? state.profiles : profile?.pages || [];
        if (!choices.some((item) => item.navigationId === button.config?.[field.key])) {
          const placeholder = new Option(t(pickingProfile ? 'chooseProfileTarget' : 'choosePageTarget'), '');
          placeholder.disabled = true;
          control.append(placeholder);
        }
        for (const [index, item] of choices.entries()) {
          const number = String(index + 1);
          const pageName = item.name && item.name !== number ? ` · ${item.name}` : '';
          const label = pickingProfile ? `${number} · ${item.name || t('newProfile')}` : `${t('page')} ${number}${pageName}`;
          control.append(new Option(label, item.navigationId));
        }
        control.disabled = !choices.length;
      } else if (field.type === 'profile-page') {
        control = document.createElement('select');
        const folderAction = button.actionId === 'profile.folder';
        for (const [pageIndex, page] of state.profile.pages.entries()) {
          const choice = document.createElement('option');
          choice.value = String(pageIndex);
          choice.textContent = `${t('page')} ${pageIndex + 1}${page.name ? ` · ${page.name}` : ''}`;
          if (folderAction && pageIndex === state.profile.activePage) choice.disabled = true;
          control.append(choice);
        }
        if (folderAction && state.profile.pages.length < 2) control.disabled = true;
      } else if (field.type === 'timezone') {
        control = document.createElement('input');
        control.type = 'text';
        control.maxLength = 128;
        control.setAttribute('list', 'timezone-options');
        let list = document.querySelector('#timezone-options');
        if (!list) {
          list = document.createElement('datalist');
          list.id = 'timezone-options';
          const localOption = document.createElement('option');
          localOption.value = 'local';
          localOption.label = t('clockPc');
          list.append(localOption);
          supportedTimeZones().forEach((zone) => {
            const option = document.createElement('option');
            option.value = zone;
            option.label = timeZoneLabel(zone);
            list.append(option);
          });
          document.body.append(list);
        }
      } else if (field.type === 'checkbox') {
        control = document.createElement('input');
        control.type = 'checkbox';
        control.className = 'setting-toggle';
        control.checked = field.key === 'hourFormat'
          ? button.config?.hourFormat !== false && button.config?.hourFormat !== '12h'
          : field.key === 'showDate'
            ? button.config?.showDate === true || button.config?.displayMode === 'date'
            : button.config?.[field.key] === true;
      } else {
        control = document.createElement('input');
        control.type = ['text', 'url', 'number'].includes(field.type) ? field.type : 'text';
        if (field.type === 'number') {
          if (Number.isFinite(field.min)) control.min = String(field.min);
          if (Number.isFinite(field.max)) control.max = String(field.max);
          control.step = String(Number.isFinite(field.step) ? field.step : 1);
        } else {
          control.maxLength = Number.isInteger(field.maxLength) ? Math.min(3000, Math.max(1, field.maxLength)) : 3000;
        }
      }
      if (field.type === 'checkbox') control.className = 'setting-toggle';
      else if (!visualChoiceField) control.className = 'text-input';
      if (field.type !== 'checkbox') control.value = button.config?.[field.key] ?? action.config?.[field.key] ?? '';
      if (field.type === 'destination-profile' || field.type === 'destination-page') {
        if (control.selectedIndex < 0) control.value = '';
        if (field.type === 'destination-profile' && state.profiles.length === 1) {
          const hint = document.createElement('span');
          hint.className = 'field-hint';
          hint.textContent = t('onlyOneProfile');
          fieldLabel.append(hint);
        }
      }
      if (field.placeholder) control.placeholder = localizedText(field.placeholder);
      fieldLabel.append(control);
      if (field.type === 'profile-page' && button.actionId === 'profile.folder') {
        const hint = document.createElement('span');
        hint.className = 'field-hint';
        hint.textContent = state.profile.pages.length < 2 ? t('folderAddPageHint') : t('folderDestinationHint');
        fieldLabel.append(hint);
      }
      if (field.description) {
        const hint = document.createElement('span');
        hint.className = 'field-hint';
        hint.textContent = localizedText(field.description);
        fieldLabel.append(hint);
      }
      if (visualChoiceField) fieldLabel.append(createTileLayoutChoices(button, field, control));
      if (field.key === 'target' && button.actionId === 'system.open') {
        if (button.config?.applicationName) control.value = button.config.applicationName;
        const browse = document.createElement('button');
        browse.type = 'button';
        browse.className = 'mini-button browse-target-button';
        browse.textContent = t('browseTarget');
        browse.addEventListener('click', () => chooseApplicationTarget(button, control));
        fieldLabel.append(browse);
        const installed = document.createElement('button');
        installed.type = 'button';
        installed.className = 'mini-button browse-target-button';
        installed.textContent = t('chooseApplication');
        installed.addEventListener('click', () => openInstalledApplications(button, control));
        fieldLabel.append(installed);
        control.addEventListener('change', () => refreshApplicationIcon(button, control.value.trim()));
      }
      if (field.key === 'path' && button.actionId === 'system.openFolder') {
        const browse = document.createElement('button');
        browse.type = 'button';
        browse.className = 'mini-button browse-target-button';
        browse.textContent = t('browseFolder');
        browse.addEventListener('click', () => chooseFolderTarget(button, control));
        fieldLabel.append(browse);
      }
      if (field.key === 'shortcut' && button.actionId === 'system.hotkey') {
        control.readOnly = true;
        control.placeholder = t('hotkeyCaptureHint');
        const capture = document.createElement('button');
        capture.type = 'button';
        capture.className = 'mini-button';
        capture.textContent = t('captureHotkey');
        capture.addEventListener('click', () => captureShortcut(control, button));
        fieldLabel.append(capture);
      }
      const dateMode = button.config?.showDate === true || button.config?.displayMode === 'date';
      if (field.key === 'dateFormat') fieldLabel.hidden = !dateMode;
      if (field.key === 'hourFormat') fieldLabel.hidden = dateMode;
      if (field.key === 'clockStyle') fieldLabel.hidden = dateMode;
      if (field.key === 'showZone') fieldLabel.hidden = dateMode;
      if (button.actionId === 'system.weather' && field.key === 'forecastOffset') fieldLabel.hidden = button.config?.layout !== 'forecast';
      if (button.actionId === 'system.weather' && field.key === 'aqiStandard') fieldLabel.hidden = button.config?.layout !== 'air-quality';
      if (button.actionId === 'system.metric' && field.key === 'alertThreshold') fieldLabel.hidden = button.config?.metric === 'net';
      const update = (event) => {
        button.config ||= {};
        if (button.actionId === 'system.open' && field.key === 'target') {
          delete button.config.applicationName;
          delete button.applicationIcon;
        }
        if (field.type === 'checkbox') {
          button.config[field.key] = control.checked;
        } else if (field.type === 'number') {
          if (control.value === '') delete button.config[field.key];
          else if (Number.isFinite(control.valueAsNumber)) {
            const min = Number.isFinite(field.min) ? field.min : Number.NEGATIVE_INFINITY;
            const max = Number.isFinite(field.max) ? field.max : Number.POSITIVE_INFINITY;
            const value = Math.max(min, Math.min(max, control.valueAsNumber));
            button.config[field.key] = value;
            if (value !== control.valueAsNumber) control.value = String(value);
          }
        } else {
          button.config[field.key] = control.value;
        }
        if (field.type === 'destination-profile') {
          button.config.pageId = profileDestination(button.config).profile?.pages[0]?.navigationId || '';
        }
        if (button.actionId === 'system.metric' && field.key === 'metric' && control.value === 'net' && button.config.presentation === 'ring') {
          button.config.presentation = 'dashboard';
        }
        saveProfile();
        if (providerOf(button)) {
          renderGrid();
          if (field.key === 'interval') usageClient.restart();
          return;
        }
        if (field.type === 'destination-profile' || field.type === 'destination-page') {
          renderGrid();
          renderEditor();
          return;
        }
        if (button.actionId === 'system.metric' && field.key === 'alertThreshold' && event?.type === 'change') {
          renderGrid();
        }
        if ((button.actionId === 'system.open' && field.key === 'target') || (button.actionId === 'system.openFolder' && field.key === 'path')) renderGrid();
        if (button.actionId === 'system.weather' && field.key === 'layout') {
          renderEditor(); renderGrid();
          if (control.value === 'air-quality') void refreshWeatherTiles();
          return;
        }
        if (button.actionId === 'system.weather' && field.key === 'aqiStandard') {
          refreshTileLayoutChoicePreviews(button);
          renderGrid();
          return;
        }
        if (button.actionId === 'system.weather' && field.key === 'city') { refreshTileLayoutChoicePreviews(button); renderGrid(); void refreshWeatherTiles(); return; }
        if (field.type === 'checkbox' && field.key === 'showDate') { renderEditor(); renderGrid(); refreshClockTiles(); }
        else if (button.actionId === 'system.metric' && field.key === 'metric') { renderEditor(); renderGrid(); }
        else if (field.type === 'select' || field.type === 'timezone' || field.type === 'checkbox') {
          renderGrid();
          if (button.actionId === 'system.clock') refreshClockTiles();
        }
      };
      const commitOnChange = ['select', 'timezone', 'checkbox', 'profile-page', 'destination-profile', 'destination-page'].includes(field.type)
        || (button.actionId === 'system.metric' && field.key === 'alertThreshold');
      control.addEventListener(commitOnChange ? 'change' : 'input', update);
      if (field.type === 'checkbox') fieldLabel.classList.add('field-checkbox');
      section.append(fieldLabel);
    });
    if (button.actionId === 'system.clock') {
      const hourFormat = section.querySelector('[data-config-key="hourFormat"]');
      const showDate = section.querySelector('[data-config-key="showDate"]');
      if (hourFormat && showDate) {
        const displayOptions = document.createElement('div');
        displayOptions.className = 'clock-display-options';
        if (button.config?.showDate === true || button.config?.displayMode === 'date') displayOptions.classList.add('single-option');
        displayOptions.setAttribute('role', 'group');
        displayOptions.setAttribute('aria-label', t('tileContentSettings'));
        displayOptions.append(showDate, hourFormat);
        section.insertBefore(displayOptions, section.querySelector('[data-config-key="clockStyle"]') || null);
      }
    }
    editor.append(section);
  }
  if (PHYSICAL_TRIGGER_ACTION_IDS.includes(button.actionId) && (button.actionId !== 'star.panel' || button.config?.command)) {
    const section = document.createElement('div');
    section.className = 'config-section physical-trigger-section';
    const title = document.createElement('div');
    title.className = 'field-label config-heading';
    title.textContent = t('physicalTrigger');
    const field = document.createElement('label');
    field.className = 'field-label';
    field.textContent = t('physicalTriggerEdge');
    const select = document.createElement('select');
    select.className = 'text-input';
    for (const [value, labelKey] of [['press', 'physicalTriggerPress'], ['release', 'physicalTriggerRelease']]) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = t(labelKey);
      select.append(option);
    }
    select.value = button.config?.triggerEdge === 'release' ? 'release' : 'press';
    select.addEventListener('change', () => {
      button.config ||= {};
      if (select.value === 'press') delete button.config.triggerEdge;
      else button.config.triggerEdge = select.value;
      saveProfile();
    });
    field.append(select);
    const hint = document.createElement('small');
    hint.className = 'field-hint';
    hint.textContent = t('physicalTriggerHint');
    section.append(title, field, hint);
    editor.append(section);
  }
  if (button.actionId === 'multi.action') appendMultiActionEditor(editor, button);
  if (button.actionId === 'system.switch') appendSwitchActionEditor(editor, button);
  appendLegacyDetails(editor, button);
  appendTileDesignEditor(editor, button, false);
}

function createTileLayoutChoices(button, field, sourceSelect) {
  const layoutType = button.actionId === 'system.metric' ? 'metric' : button.actionId === 'system.clock' ? 'clock' : 'weather';
  const grid = document.createElement('div');
  grid.className = `tile-layout-choices tile-layout-choices-${layoutType}`;
  grid.dataset.lang = state.lang;
  grid.setAttribute('role', 'radiogroup');
  grid.setAttribute('aria-label', localizedText(field.label, field.key));
  [...sourceSelect.options].forEach((option) => {
    const choice = document.createElement('button');
    choice.type = 'button';
    choice.className = 'tile-layout-choice';
    choice.setAttribute('role', 'radio');
    choice.setAttribute('aria-checked', String(option.value === sourceSelect.value));
    choice.setAttribute('aria-label', option.textContent);
    const preview = document.createElement('span');
    preview.className = `layout-preview layout-preview-${layoutType}-${option.value}`;
    preview.style.setProperty('--preview-accent', tileAccentColor(button));
    const layout = option.value;
    if (layoutType === 'metric') {
      const metric = button.config?.metric || 'cpu';
      grid.dataset.metric = metric;
      preview.dataset.metric = metric;
      preview.dataset.metricLabel = ({
        es: { cpu: 'CPU', gpu: 'GPU', ram: 'RAM', net: 'RED' },
        en: { cpu: 'CPU', gpu: 'GPU', ram: 'RAM', net: 'NET' },
      })[state.lang]?.[metric] || 'CPU';
    }
    preview.setAttribute('aria-hidden', 'true');
    for (const part of ['icon', 'value', 'location', 'detail', 'bar', 'sparkline']) {
      const weatherIcon = layoutType === 'weather' && part === 'icon' && layout === 'icon';
      const element = document.createElement(weatherIcon ? 'img' : 'span');
      element.className = `layout-preview-${part}`;
      if (layoutType === 'metric') {
        const metric = button.config?.metric || 'cpu';
        if (part === 'icon') element.textContent = metric === 'net' ? '↕' : ({ cpu: '◉', gpu: '▰', ram: '▤' })[metric] || '◉';
        if (part === 'value') element.textContent = metric === 'net' ? '↓120 KB/s\n↑8 KB/s' : '42%';
        if (part === 'detail') element.textContent = preview.dataset.metricLabel;
      } else if (layoutType === 'weather') {
        const city = state.lang === 'es' ? 'Bogotá' : 'City';
        if (part === 'icon' && weatherIcon) {
          element.src = weatherIconSrc(state.weather.get(String(button.config?.city || '').trim()), { ...button, config: { ...button.config, layout: 'icon' } });
          element.alt = '';
        }
        if (part === 'icon' && layout === 'air-quality') element.textContent = button.config?.aqiStandard === 'us' ? 'US' : 'EU';
        if (part === 'value') element.textContent = layout === 'forecast' ? '18° / 9°' : layout === 'air-quality' ? '38' : '16°';
        if (part === 'location' && layout !== 'thermal') element.textContent = city;
        if (part === 'detail') {
          const details = {
            summary: state.lang === 'es' ? 'Lluvia ligera' : 'Light rain',
            humidity: state.lang === 'es' ? 'Humedad 68%' : 'Humidity 68%',
            forecast: state.lang === 'es' ? 'Lluvia 20%' : 'Rain 20%',
            thermal: state.lang === 'es' ? 'Sens. 14° · UV 3' : 'Feels 14° · UV 3',
            'air-quality': state.lang === 'es' ? 'Buena · PM2.5 6' : 'Good · PM2.5 6',
          };
          element.textContent = details[layout] || '';
        }
      }
      preview.append(element);
    }
    const label = document.createElement('span');
    label.className = 'layout-preview-label';
    label.textContent = option.textContent;
    choice.append(preview, label);
    choice.addEventListener('click', () => {
      sourceSelect.value = option.value;
      grid.querySelectorAll('.tile-layout-choice').forEach((item) => item.setAttribute('aria-checked', String(item === choice)));
      sourceSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });
    choice.addEventListener('keydown', (event) => {
      const delta = ['ArrowRight', 'ArrowDown'].includes(event.key) ? 1 : ['ArrowLeft', 'ArrowUp'].includes(event.key) ? -1 : 0;
      if (!delta) return;
      event.preventDefault();
      const choices = [...grid.querySelectorAll('.tile-layout-choice')];
      const next = choices[(choices.indexOf(choice) + delta + choices.length) % choices.length];
      next.focus();
      next.click();
    });
    grid.append(choice);
  });
  return grid;
}

function appendTileDesignEditor(container, button, open = false) {
  const details = document.createElement('details');
  details.className = 'tile-design-details';
  details.open = open;
  const summary = document.createElement('summary');
  summary.textContent = state.lang === 'es' ? 'Diseño del tile' : 'Tile design';
  details.append(summary);
  const controls = document.createElement('div');
  controls.className = 'tile-design-controls';
  const action = button.actionId ? definition(button.actionId) : null;
  appendTileDesignClipboardControls(controls, button);
  const accentField = action?.configSchema?.find((field) => field.key === 'accentColor');
  if (accentField) appendTileAccentEditor(controls, button, accentField, action.config?.accentColor);
  appendTileTextColorEditor(controls, button);
  appendKeyTitleEditor(controls, button);
  appendKeyImageEditor(controls, button);
  appendTilePartSizeEditors(controls, button);
  appendButtonSizeEditor(controls, button);
  details.append(controls);
  container.append(details);
}

function readTileDesign(button) {
  const action = definition(button.actionId);
  const supportsAccent = Boolean(action?.configSchema?.some((field) => field.key === 'accentColor'));
  return captureTileDesign(button, { supportsAccent, defaultAccent: action?.config?.accentColor || 'auto' });
}

function appendTileDesignClipboardControls(container, button) {
  const actions = document.createElement('div');
  actions.className = 'tile-design-clipboard';
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.className = 'mini-button';
  copy.dataset.copyTileDesign = 'true';
  copy.textContent = t('copyTileDesign');
  copy.disabled = !readTileDesign(button);
  copy.addEventListener('click', () => {
    const style = readTileDesign(button);
    const imageRef = String(style?.imageRef || '').toLowerCase();
    const imageAsset = imageRef ? state.profile.legacy?.assets?.[imageRef] : null;
    tileDesignClipboard = style ? { style: structuredClone(style), imageAsset: imageAsset ? structuredClone(imageAsset) : null } : null;
    updateTileDesignClipboardButtons(actions);
    if (tileDesignClipboard) showToast(t('tileDesignCopied'));
  });
  const paste = document.createElement('button');
  paste.type = 'button';
  paste.className = 'mini-button';
  paste.dataset.pasteTileDesign = 'true';
  paste.textContent = t('pasteTileDesign');
  paste.disabled = !tileDesignClipboard;
  paste.addEventListener('click', () => {
    if (!tileDesignClipboard) return;
    const target = currentPage()?.buttons[state.selectedKey] || button;
    const targetAction = definition(target.actionId);
    const supportsAccent = Boolean(targetAction?.configSchema?.some((field) => field.key === 'accentColor'));
    applyTileDesign(target, tileDesignClipboard.style, { supportsAccent, defaultAccent: targetAction?.config?.accentColor || 'auto' });
    if (tileDesignClipboard.style.imageRef) {
      copyTileDesignImageAsset(state.profile, target, tileDesignClipboard.style.imageRef, tileDesignClipboard.imageAsset);
    }
    persistButtonAppearance(target);
    renderEditor();
    showToast(t('tileDesignApplied'));
  });
  const hint = document.createElement('span');
  hint.className = 'tile-design-clipboard-hint';
  hint.textContent = t('tileDesignCopyHint');
  actions.append(copy, paste, hint);
  container.append(actions);
}

function updateTileDesignClipboardButtons(container) {
  if (!container?.isConnected) return;
  const copy = container.querySelector('[data-copy-tile-design]');
  const paste = container.querySelector('[data-paste-tile-design]');
  if (copy) copy.disabled = !readTileDesign(currentButton());
  if (paste) paste.disabled = !tileDesignClipboard;
}

function appendTileTextColorEditor(container, button) {
  const label = document.createElement('label');
  label.className = 'field-label tile-text-color-editor';
  label.textContent = t('tileTextColor');
  const input = document.createElement('input');
  input.type = 'color';
  input.className = 'tile-text-color-picker';
  input.value = tileTextColor(button) || '#e6ebf2';
  input.setAttribute('aria-label', t('tileTextColor'));
  label.append(input);
  container.append(label);
  input.addEventListener('input', () => {
    button.textColor = input.value.toLowerCase();
    const tile = document.querySelector(`#keyGrid [data-key-index="${state.selectedKey}"]`);
    if (tile) tile.style.setProperty('--tile-text-color', button.textColor);
  });
  input.addEventListener('change', () => {
    button.textColor = input.value.toLowerCase();
    persistButtonAppearance(button);
  });
}

function appendTileAccentEditor(container, button, field, defaultValue) {
  const fieldLabel = document.createElement('label');
  fieldLabel.className = 'field-label';
  fieldLabel.textContent = localizedText(field.label, field.key);
  const select = document.createElement('select');
  select.className = 'text-input';
  for (const option of field.options || []) {
    const choice = document.createElement('option');
    choice.value = option.value;
    choice.textContent = localizedText(option.label, option.value);
    select.append(choice);
  }
  select.value = button.config?.accentColor || defaultValue || 'auto';
  select.addEventListener('change', () => {
    button.config ||= {};
    button.config.accentColor = select.value;
    fieldLabel.closest('#selectionEditor')?.querySelectorAll('.layout-preview').forEach((preview) => {
      preview.style.setProperty('--preview-accent', tileAccentColor(button));
    });
    saveProfile();
    renderGrid();
  });
  fieldLabel.append(select);
  container.append(fieldLabel);
}

function updateSwitchTaskBadges(button) {
  const next = switchTurn(button).turn % 2;
  document.querySelectorAll('.switch-task-card').forEach((card, index) => {
    card.classList.toggle('is-next', index === next);
    card.querySelector('.switch-next').hidden = index !== next;
  });
}

function appendSwitchActionEditor(container, button) {
  button.config ||= {};
  if (!Array.isArray(button.config.tasks) || button.config.tasks.length !== 2) {
    button.config.tasks = structuredClone(definition('system.switch')?.config?.tasks || []);
  }
  const section = document.createElement('section');
  section.className = 'multi-action-editor switch-action-editor';
  const heading = document.createElement('div');
  heading.className = 'field-label config-heading';
  heading.textContent = state.lang === 'es' ? 'Alterna: tarea 1 → tarea 2 → tarea 1' : 'Alternates: task 1 → task 2 → task 1';
  const hint = document.createElement('small');
  hint.className = 'image-hint';
  hint.textContent = t('switchImageHint');
  section.append(heading, hint);
  const supported = ['system.open', 'system.openFolder', 'system.website', 'system.hotkey', 'system.text', 'media.playPause', 'media.mute', 'media.previous', 'media.next', 'media.stop', 'media.volumeUp', 'media.volumeDown'];
  button.config.tasks.forEach((task, index) => {
    task.config ||= {};
    const card = document.createElement('div');
    card.className = 'switch-task-card flow-node';
    const title = document.createElement('div');
    title.className = 'field-label config-heading';
    title.textContent = state.lang === 'es' ? `Tarea ${index + 1}` : `Task ${index + 1}`;
    const badge = document.createElement('span');
    badge.className = 'switch-next';
    badge.textContent = t('switchNext');
    title.append(badge);
    const select = document.createElement('select');
    select.className = 'text-input';
    supported.forEach((id) => {
      const option = document.createElement('option');
      option.value = id;
      option.textContent = localizedText(definition(id)?.name, id);
      select.append(option);
    });
    select.value = supported.includes(task.actionId) ? task.actionId : 'system.open';
    select.addEventListener('change', () => {
      task.actionId = select.value;
      task.config = structuredClone(definition(task.actionId)?.config || {});
      saveProfile();
      renderEditor();
    });
    card.append(title, select);
    const configKey = task.actionId === 'system.open' ? 'target' : task.actionId === 'system.openFolder' ? 'path' : task.actionId === 'system.website' ? 'url' : task.actionId === 'system.hotkey' ? 'shortcut' : task.actionId === 'system.text' ? 'text' : '';
    if (configKey) {
      const field = document.createElement('label');
      field.className = 'field-label';
      field.textContent = ({ target: state.lang === 'es' ? 'Aplicación, archivo o script' : 'Application, file or script', path: state.lang === 'es' ? 'Carpeta local' : 'Local folder', url: state.lang === 'es' ? 'Dirección web' : 'Website address', shortcut: state.lang === 'es' ? 'Atajo capturado' : 'Captured shortcut', text: state.lang === 'es' ? 'Texto' : 'Text' })[configKey];
      const input = configKey === 'text' ? document.createElement('textarea') : document.createElement('input');
      input.className = 'text-input';
      input.value = configKey === 'target' && task.config.applicationName ? task.config.applicationName : task.config[configKey] || '';
      if (configKey === 'shortcut') input.readOnly = true;
      input.addEventListener(['text', 'target', 'path'].includes(configKey) ? 'input' : 'change', () => {
        if (configKey === 'target') delete task.config.applicationName;
        task.config[configKey] = input.value;
        saveProfile();
      });
      field.append(input);
      if (configKey === 'target') {
        const pick = document.createElement('button');
        pick.type = 'button'; pick.className = 'mini-button browse-target-button'; pick.textContent = t('browseTarget');
        pick.addEventListener('click', () => openInstalledApplications(button, input, task.config)); field.append(pick);
      }
      if (configKey === 'path') {
        const pick = document.createElement('button');
        pick.type = 'button'; pick.className = 'mini-button browse-target-button'; pick.textContent = t('browseFolder');
        pick.addEventListener('click', () => chooseFolderTarget(button, input)); field.append(pick);
      }
      if (configKey === 'shortcut') {
        const capture = document.createElement('button');
        capture.type = 'button'; capture.className = 'mini-button'; capture.textContent = t('captureHotkey');
        capture.addEventListener('click', () => {
          capture.textContent = t('pressShortcutNow');
          const onKey = (event) => {
            event.preventDefault(); event.stopImmediatePropagation();
            if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return;
            task.config.shortcut = shortcutFromKeyEvent(event); input.value = task.config.shortcut; saveProfile();
            capture.textContent = t('captureHotkey'); window.removeEventListener('keydown', onKey, true);
          };
          window.addEventListener('keydown', onKey, true);
        });
        field.append(capture);
      }
      card.append(field);
    }
    appendKeyImageEditor(card, button, task, t('switchImage', { n: String(index + 1) }));
    section.append(card);
  });
  container.append(section);
  updateSwitchTaskBadges(button);
}

function persistButtonAppearance(button) {
  const page = currentPage();
  if (!page) return;
  const hasAction = Boolean(button.actionId);
  const size = buttonSize(button);
  const hasAppearance = Boolean((typeof button.title === 'string' && button.title.trim()) || (typeof button.icon === 'string' && button.icon.trim()) || button.imageRef || tileTextColor(button) || normalizeTileBackground(button.background) || (button.tileSizes && Object.keys(button.tileSizes).length) || size.width > 1 || size.height > 1);
  page.buttons[state.selectedKey] = hasAction || hasAppearance ? button : null;
  saveProfile();
  renderGrid();
  setInspectorTab(state.inspectorTab);
}

function appendKeyTitleEditor(container, button) {
  const input = document.createElement('input');
  input.className = 'text-input';
  input.maxLength = 40;
  input.value = buttonDeckText(button);
  input.setAttribute('aria-label', t('actionTitle'));
  const label = document.createElement('label');
  label.className = 'field-label title-input-label';
  label.textContent = t('actionTitle');
  label.append(input);
  const visibility = document.createElement('label');
  visibility.className = 'deck-text-toggle';
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = button.showTitle !== false;
  checkbox.setAttribute('aria-label', t('showDeckText'));
  const visibilityText = document.createElement('span');
  visibilityText.textContent = t('showDeckText');
  visibility.append(checkbox, visibilityText);
  const row = document.createElement('div');
  row.className = 'title-editor-row';
  row.append(label, visibility);
  container.append(row);
  input.addEventListener('input', () => {
    button.title = input.value;
    button.titleCleared = !input.value.trim();
    persistButtonAppearance(button);
  });
  checkbox.addEventListener('change', () => {
    button.showTitle = checkbox.checked;
    persistButtonAppearance(button);
  });
}

function appendTilePartSizeEditors(container, button) {
  const sizes = document.createElement('div');
  sizes.className = 'tile-part-sizes';
  const size = buttonSize(button);
  const weatherTile = button.actionId === 'system.weather';
  const metricTile = button.actionId === 'system.metric';
  const clockTile = button.actionId === 'system.clock';
  const titleVisible = size.width === 1 && size.height === 1 && button.showTitle !== false && Boolean(buttonDeckDisplayText(button).trim());
  const starTile = button.actionId === 'star.panel';
  const iconVisible = starTile ? !button.config?.field : !providerOf(button) && button.actionId !== 'profile.pageIndicator' && !button.imageRef && (weatherTile
    ? button.config?.layout === 'icon'
    : metricTile
      ? !['compact', 'ring', 'minimal'].includes(button.config?.presentation)
      : !clockTile);
  const detailVisible = (clockTile && button.config?.showZone === true && button.config?.displayMode !== 'date' && button.config?.showDate !== true)
    || (weatherTile && button.config?.layout === 'air-quality');
  const parts = [
    ...(titleVisible ? [['title', t('tilePartTitleSize')]] : []),
    ...((weatherTile || metricTile || clockTile || providerOf(button) || (starTile && button.config?.field)) ? [['value', t('tilePartValueSize')]] : []),
    ...(weatherTile && button.config?.layout !== 'compact' && button.config?.layout !== 'icon' ? [['condition', t('tilePartConditionSize')]] : []),
    ...(weatherTile ? [['location', t('tilePartLocationSize')]] : []),
    ...(detailVisible ? [['detail', t('tilePartDetailSize')]] : []),
    ...(iconVisible ? [['icon', t('tilePartIconSize')]] : []),
  ];
  for (const [part, labelText] of parts) {
    const label = document.createElement('label');
    label.className = 'field-label text-size-editor';
    label.textContent = labelText;
    const range = document.createElement('input');
    range.type = 'range';
    range.className = 'text-size-range';
    range.min = '50';
    range.max = part === 'icon' ? '250' : '180';
    range.step = '10';
    range.value = String(Math.round(tilePartScale(button, part) * 100));
    const value = document.createElement('output');
    value.className = 'text-size-value';
    value.textContent = `${range.value}%`;
    label.append(range, value);
    sizes.append(label);
    range.addEventListener('input', () => {
      button.tileSizes ||= {};
      button.tileSizes[part] = Number(range.value) / 100;
      value.textContent = `${range.value}%`;
      const tile = document.querySelector(`#keyGrid [data-key-index="${state.selectedKey}"]`);
      if (tile) tile.style.setProperty(`--tile-${part}-scale`, tilePartCssScale(button, part).toFixed(3));
      if (starTile || isGamePanel(button) || providerOf(button)) refreshTileFacePreview(tile,button);
    });
    range.addEventListener('change', () => persistButtonAppearance(button));
  }
  const hint = document.createElement('small');
  hint.className = 'image-hint';
  hint.textContent = t('tilePartSizeHint');
  sizes.append(hint);
  container.append(sizes);
}

function appendMultiActionEditor(container, button) {
  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'primary-button workflow-open-button';
  open.textContent = state.lang === 'es' ? `Editar bloques (${button.config?.steps?.length || 0})` : `Edit blocks (${button.config?.steps?.length || 0})`;
  open.addEventListener('click', () => {
    document.querySelector('#multiActionDialog').showModal();
    renderMultiActionEditorContents(document.querySelector('#multiActionDialogContent'), button);
  });
  container.append(open);
}

function attachWorkflowDragHandle(node, row, index, container, button, step) {
  step.position ||= { x: 30 + (index % 3) * 340, y: 28 + Math.floor(index / 3) * 320 };
  row.dataset.stepIndex = String(index);
  row.style.left = `${Math.max(10, Number(step.position.x) || 0)}px`;
  row.style.top = `${Math.max(10, Number(step.position.y) || 0)}px`;
  const handle = document.createElement('button');
  handle.type = 'button';
  handle.className = 'workflow-drag-handle';
  handle.textContent = '⠿';
  handle.title = state.lang === 'es' ? 'Arrastrar para posicionar el bloque' : 'Drag to position block';
  handle.setAttribute('aria-label', handle.title);
  handle.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    const canvas = row.parentElement;
    const bounds = canvas.getBoundingClientRect();
    const originX = event.clientX;
    const originY = event.clientY;
    const startX = Number.parseFloat(row.style.left) || 0;
    const startY = Number.parseFloat(row.style.top) || 0;
    handle.setPointerCapture(event.pointerId);
    row.classList.add('is-dragging');
    const move = (pointerEvent) => {
      const x = Math.max(10, Math.min(1900, startX + pointerEvent.clientX - originX));
      const y = Math.max(10, Math.min(1900, startY + pointerEvent.clientY - originY));
      row.style.left = `${x}px`; row.style.top = `${y}px`;
      canvas.style.width = `${Math.max(bounds.width, x + row.offsetWidth + 30)}px`;
      canvas.style.height = `${Math.max(bounds.height, y + row.offsetHeight + 40)}px`;
      drawWorkflowConnections(canvas);
    };
    const finish = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', finish);
      handle.removeEventListener('pointercancel', finish);
      row.classList.remove('is-dragging');
      step.position = { x: Math.round(Number.parseFloat(row.style.left) || 0), y: Math.round(Number.parseFloat(row.style.top) || 0) };
      saveProfile(); drawWorkflowConnections(canvas);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', finish, { once: true });
    handle.addEventListener('pointercancel', finish, { once: true });
  });
  node.append(handle);
}

function drawWorkflowConnections(canvas) {
  if (!canvas?.isConnected) return;
  canvas.querySelector('.workflow-connections')?.remove();
  const rows = [...canvas.querySelectorAll('.multi-step[data-step-index]')].sort((a, b) => Number(a.dataset.stepIndex) - Number(b.dataset.stepIndex));
  const width = Math.max(1080, ...rows.map((row) => (Number.parseFloat(row.style.left) || 0) + row.offsetWidth + 30));
  const height = Math.max(420, ...rows.map((row) => (Number.parseFloat(row.style.top) || 0) + row.offsetHeight + 40));
  canvas.style.width = `${width}px`; canvas.style.height = `${height}px`;
  if (rows.length < 2) return;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.classList.add('workflow-connections');
  svg.setAttribute('width', String(canvas.scrollWidth)); svg.setAttribute('height', String(canvas.scrollHeight));
  svg.setAttribute('viewBox', `0 0 ${canvas.scrollWidth} ${canvas.scrollHeight}`);
  const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
  const marker = document.createElementNS('http://www.w3.org/2000/svg', 'marker');
  marker.id = 'workflow-arrow'; marker.setAttribute('viewBox', '0 0 10 10'); marker.setAttribute('refX', '8'); marker.setAttribute('refY', '5'); marker.setAttribute('markerWidth', '6'); marker.setAttribute('markerHeight', '6'); marker.setAttribute('orient', 'auto-start-reverse');
  const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'path'); arrow.setAttribute('d', 'M 0 0 L 10 5 L 0 10 z'); arrow.setAttribute('fill', '#48cdb8'); marker.append(arrow); defs.append(marker);
  svg.append(defs);
  rows.slice(0, -1).forEach((row, index) => {
    const next = rows[index + 1];
    const fromLeft = Number.parseFloat(row.style.left) || 0;
    const fromTop = Number.parseFloat(row.style.top) || 0;
    const toLeft = Number.parseFloat(next.style.left) || 0;
    const toTop = Number.parseFloat(next.style.top) || 0;
    const fromCenterX = fromLeft + row.offsetWidth / 2;
    const fromCenterY = fromTop + row.offsetHeight / 2;
    const toCenterX = toLeft + next.offsetWidth / 2;
    const toCenterY = toTop + next.offsetHeight / 2;
    const horizontal = Math.abs(toCenterX - fromCenterX) >= Math.abs(toCenterY - fromCenterY);
    let fromX; let fromY; let toX; let toY; let curve;
    if (horizontal) {
      const direction = toCenterX >= fromCenterX ? 1 : -1;
      fromX = direction > 0 ? fromLeft + row.offsetWidth : fromLeft;
      toX = direction > 0 ? toLeft : toLeft + next.offsetWidth;
      fromY = fromCenterY;
      toY = toCenterY;
      const reach = Math.max(32, Math.min(120, Math.abs(toX - fromX) * 0.5));
      curve = `C ${fromX + direction * reach} ${fromY}, ${toX - direction * reach} ${toY}, ${toX} ${toY}`;
    } else {
      const direction = toCenterY >= fromCenterY ? 1 : -1;
      fromX = fromCenterX;
      toX = toCenterX;
      fromY = direction > 0 ? fromTop + row.offsetHeight : fromTop;
      toY = direction > 0 ? toTop : toTop + next.offsetHeight;
      const reach = Math.max(32, Math.min(120, Math.abs(toY - fromY) * 0.5));
      curve = `C ${fromX} ${fromY + direction * reach}, ${toX} ${toY - direction * reach}, ${toX} ${toY}`;
    }
    const fromAccent = getComputedStyle(row).getPropertyValue('--node-accent').trim() || '#7665ee';
    const toAccent = getComputedStyle(next).getPropertyValue('--node-accent').trim() || '#7665ee';
    const gradientId = `workflow-connection-gradient-${index}`;
    const gradient = document.createElementNS('http://www.w3.org/2000/svg', 'linearGradient');
    gradient.id = gradientId; gradient.setAttribute('gradientUnits', 'userSpaceOnUse');
    gradient.setAttribute('x1', String(fromX)); gradient.setAttribute('y1', String(fromY));
    gradient.setAttribute('x2', String(toX)); gradient.setAttribute('y2', String(toY));
    const start = document.createElementNS('http://www.w3.org/2000/svg', 'stop'); start.setAttribute('offset', '0%'); start.setAttribute('stop-color', fromAccent);
    const end = document.createElementNS('http://www.w3.org/2000/svg', 'stop'); end.setAttribute('offset', '100%'); end.setAttribute('stop-color', toAccent);
    gradient.append(start, end); defs.append(gradient);
    const markerId = `workflow-arrow-${index}`;
    const edgeMarker = marker.cloneNode(true); edgeMarker.id = markerId;
    edgeMarker.querySelector('path')?.setAttribute('fill', toAccent); defs.append(edgeMarker);
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    line.setAttribute('d', `M ${fromX} ${fromY} ${curve}`);
    line.setAttribute('fill', 'none'); line.setAttribute('stroke', `url(#${gradientId})`); line.setAttribute('stroke-width', '3'); line.setAttribute('stroke-linecap', 'round'); line.setAttribute('marker-end', `url(#${markerId})`); svg.append(line);
  });
  canvas.prepend(svg);
}

function migrateWorkflowPausesToWaitBlocks(steps) {
  if (!Array.isArray(steps)) return false;
  let changed = false;
  const migrated = [];
  for (const step of steps) {
    if (!step || typeof step !== 'object') {
      migrated.push(step);
      continue;
    }
    if (step.type === 'condition') {
      changed = migrateWorkflowPausesToWaitBlocks(step.thenSteps) || changed;
      changed = migrateWorkflowPausesToWaitBlocks(step.elseSteps) || changed;
      if (Object.hasOwn(step, 'delayAfterMs')) {
        delete step.delayAfterMs;
        changed = true;
      }
      migrated.push(step);
      continue;
    }
    migrated.push(step);
    const pause = Number.isInteger(step.delayAfterMs) ? Math.max(0, Math.min(60000, step.delayAfterMs)) : 0;
    if (Object.hasOwn(step, 'delayAfterMs')) {
      delete step.delayAfterMs;
      changed = true;
      if (pause > 0) migrated.push({ type: 'wait', durationMs: pause });
    }
  }
  if (changed) steps.splice(0, steps.length, ...migrated);
  return changed;
}

function workflowStepAccent(step) {
  if (step?.type === 'wait') return '#eab84d';
  if (step?.type === 'condition') return '#aa86ff';
  const accents = {
    'system.open': '#e2a63e',
    'system.website': '#43bfae',
    'system.hotkey': '#7869f3',
    'system.text': '#db6e9d'
  };
  if (accents[step?.actionId]) return accents[step.actionId];
  if (String(step?.actionId || '').startsWith('media.')) return '#ee794d';
  return '#7665ee';
}

function applyWorkflowStepAccent(row, node, badge, step) {
  const accent = workflowStepAccent(step);
  row.style.setProperty('--node-accent', accent);
  node.style.setProperty('--node-accent', accent);
  badge.style.setProperty('--node-accent', accent);
  // Keep the step number tied to its node even if a host theme overrides CSS variables.
  badge.style.backgroundColor = accent;
  badge.style.boxShadow = `0 0 0 2px ${accent}, 0 7px 18px #0009, 0 0 24px color-mix(in srgb, ${accent} 48%, transparent)`;
}

function renderMultiActionEditorContents(container, button) {
  button.config ||= {};
  if (!Array.isArray(button.config.steps)) button.config.steps = [];
  if (migrateWorkflowPausesToWaitBlocks(button.config.steps)) saveProfile();
  const section = document.createElement('section');
  section.className = 'multi-action-editor';
  const list = document.createElement('div');
  list.className = 'multi-step-list workflow-node-canvas';
  const allowedActions = ['system.open', 'system.openFolder', 'system.website', 'system.hotkey', 'system.text', 'media.playPause', 'media.mute', 'media.previous', 'media.next', 'media.stop', 'media.volumeUp', 'media.volumeDown'];

  button.config.steps.forEach((step, index) => {
    if (!step || typeof step !== 'object') button.config.steps[index] = step = { actionId: 'system.hotkey', config: { shortcut: '' } };
    if (step.type === 'wait' || step.type === 'condition') {
      const row = document.createElement('div'); row.className = `multi-step workflow-${step.type}`;
      const badge = document.createElement('span'); badge.className = 'flow-badge'; badge.textContent = String(index + 1).padStart(2, '0'); badge.setAttribute('aria-hidden', 'true');
      const node = document.createElement('div'); node.className = `flow-node workflow-node workflow-${step.type}`;
      applyWorkflowStepAccent(row, node, badge, step);
      attachWorkflowDragHandle(node, row, index, container, button, step);
      node.prepend(badge);
      const heading = document.createElement('div'); heading.className = 'field-label config-heading';
      heading.textContent = step.type === 'wait' ? (state.lang === 'es' ? 'ESPERA' : 'WAIT') : (state.lang === 'es' ? 'CONDICIÓN · SI EXISTE ARCHIVO' : 'CONDITION · FILE EXISTS');
      node.append(heading);
      if (step.type === 'wait') {
        const duration = document.createElement('input'); duration.className = 'text-input'; duration.type = 'number'; duration.min = '0'; duration.max = '60000'; duration.step = '100'; duration.value = String(step.durationMs || 1000);
        duration.setAttribute('aria-label', state.lang === 'es' ? 'Duración de la espera en milisegundos' : 'Wait duration in milliseconds');
        duration.addEventListener('input', () => { step.durationMs = Math.max(0, Math.min(60000, Number(duration.value) || 0)); saveProfile(); });
        node.append(duration);
      } else {
        step.condition ||= { kind: 'fileExists', path: '' };
        const pathInput = document.createElement('input'); pathInput.className = 'text-input'; pathInput.type = 'text'; pathInput.placeholder = 'C:\\Ruta\\archivo'; pathInput.value = step.condition.path || '';
        pathInput.setAttribute('aria-label', state.lang === 'es' ? 'Ruta que se comprobará' : 'Path to check');
        pathInput.addEventListener('input', () => { step.condition.path = pathInput.value; saveProfile(); });
        node.append(pathInput);
        for (const branch of ['thenSteps', 'elseSteps']) {
          const branchName = branch === 'thenSteps' ? (state.lang === 'es' ? 'Si existe' : 'If found') : (state.lang === 'es' ? 'Si no existe' : 'If missing');
          step[branch] ||= [];
          if (!Array.isArray(step[branch])) step[branch] = [];
          const branchSection = document.createElement('div'); branchSection.className = 'workflow-branch';
          const branchHeading = document.createElement('div'); branchHeading.className = 'workflow-branch-heading'; branchHeading.textContent = branchName;
          branchSection.append(branchHeading);
          step[branch].forEach((branchAction, branchIndex) => {
            if (!branchAction || typeof branchAction !== 'object' || !allowedActions.includes(branchAction.actionId)) {
              step[branch][branchIndex] = branchAction = { actionId: 'system.hotkey', config: structuredClone(definition('system.hotkey')?.config || {}) };
            }
            branchAction.config = branchAction.config && typeof branchAction.config === 'object' ? branchAction.config : structuredClone(definition(branchAction.actionId)?.config || {});
            const branchRow = document.createElement('div'); branchRow.className = 'workflow-branch-action';
            const branchSelect = document.createElement('select'); branchSelect.className = 'text-input';
            branchSelect.setAttribute('aria-label', `${branchName} · ${state.lang === 'es' ? 'Acción' : 'Action'} ${branchIndex + 1}`);
            allowedActions.forEach((id) => { const option = document.createElement('option'); option.value = id; option.textContent = localizedText(definition(id)?.name, id); branchSelect.append(option); });
            branchSelect.value = branchAction.actionId;
            branchSelect.addEventListener('change', () => {
              branchAction.actionId = branchSelect.value;
              branchAction.config = structuredClone(definition(branchSelect.value)?.config || {});
              saveProfile(); renderMultiActionEditorContents(container, button);
            });
            branchRow.append(branchSelect);
            const configKey = branchAction.actionId === 'system.open' ? 'target' : branchAction.actionId === 'system.openFolder' ? 'path' : branchAction.actionId === 'system.website' ? 'url' : branchAction.actionId === 'system.hotkey' ? 'shortcut' : branchAction.actionId === 'system.text' ? 'text' : '';
            if (configKey) {
              const branchInput = document.createElement(configKey === 'text' ? 'textarea' : 'input');
              branchInput.className = 'text-input'; branchInput.value = branchAction.config?.[configKey] || '';
              branchInput.setAttribute('aria-label', `${branchName} · ${branchSelect.selectedOptions[0]?.textContent || ''}`);
              if (configKey === 'shortcut') branchInput.readOnly = true;
              branchInput.addEventListener('input', () => { branchAction.config[configKey] = branchInput.value; saveProfile(); });
              branchRow.append(branchInput);
              if (configKey === 'target') {
                const browse = document.createElement('button'); browse.type = 'button'; browse.className = 'mini-button'; browse.textContent = t('browseTarget');
                browse.addEventListener('click', () => chooseApplicationTarget(button, branchInput)); branchRow.append(browse);
                const choose = document.createElement('button'); choose.type = 'button'; choose.className = 'mini-button'; choose.textContent = t('chooseApplication');
                choose.addEventListener('click', () => openInstalledApplications(button, branchInput, branchAction.config)); branchRow.append(choose);
              } else if (configKey === 'path') {
                const browse = document.createElement('button'); browse.type = 'button'; browse.className = 'mini-button'; browse.textContent = t('browseFolder');
                browse.addEventListener('click', () => chooseFolderTarget(button, branchInput)); branchRow.append(browse);
              } else if (configKey === 'shortcut') {
                const capture = document.createElement('button'); capture.type = 'button'; capture.className = 'mini-button'; capture.textContent = t('captureHotkey');
                capture.addEventListener('click', () => {
                  capture.textContent = t('pressShortcutNow');
                  const onKey = (event) => {
                    event.preventDefault(); event.stopImmediatePropagation();
                    if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return;
                    branchAction.config.shortcut = shortcutFromKeyEvent(event); branchInput.value = branchAction.config.shortcut; saveProfile();
                    capture.textContent = t('captureHotkey'); window.removeEventListener('keydown', onKey, true);
                  };
                  window.addEventListener('keydown', onKey, true);
                });
                branchRow.append(capture);
              }
            }
            const removeBranchAction = document.createElement('button'); removeBranchAction.type = 'button'; removeBranchAction.className = 'mini-button danger'; removeBranchAction.textContent = t('removeAction'); removeBranchAction.setAttribute('aria-label', `${t('removeAction')}: ${branchName}`);
            removeBranchAction.addEventListener('click', () => { step[branch].splice(branchIndex, 1); saveProfile(); renderMultiActionEditorContents(container, button); });
            branchRow.append(removeBranchAction);
            branchSection.append(branchRow);
          });
          const addBranchRow = document.createElement('div'); addBranchRow.className = 'workflow-branch-add';
          const addBranchActionSelect = document.createElement('select'); addBranchActionSelect.className = 'text-input';
          const chooseAction = document.createElement('option'); chooseAction.value = ''; chooseAction.textContent = state.lang === 'es' ? '＋ Añadir acción…' : '＋ Add action…'; addBranchActionSelect.append(chooseAction);
          allowedActions.forEach((id) => { const option = document.createElement('option'); option.value = id; option.textContent = localizedText(definition(id)?.name, id); addBranchActionSelect.append(option); });
          const addBranchAction = document.createElement('button'); addBranchAction.type = 'button'; addBranchAction.className = 'mini-button'; addBranchAction.textContent = state.lang === 'es' ? 'Añadir' : 'Add'; addBranchAction.disabled = step[branch].length >= 12;
          addBranchAction.disabled ||= !addBranchActionSelect.value;
          addBranchActionSelect.addEventListener('change', () => { addBranchAction.disabled = step[branch].length >= 12 || !addBranchActionSelect.value; });
          addBranchAction.addEventListener('click', () => {
            const actionId = addBranchActionSelect.value;
            if (!allowedActions.includes(actionId)) return;
            step[branch].push({ actionId, config: structuredClone(definition(actionId)?.config || {}) });
            saveProfile(); renderMultiActionEditorContents(container, button);
          });
          addBranchRow.append(addBranchActionSelect, addBranchAction); branchSection.append(addBranchRow);
          node.append(branchSection);
        }
      }
      const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'mini-button danger'; remove.textContent = t('removeStep');
      remove.addEventListener('click', () => { button.config.steps.splice(index, 1); saveProfile(); renderMultiActionEditorContents(container, button); });
      node.append(remove); row.append(node); list.append(row); return;
    }
    step.config = step.config && typeof step.config === 'object' ? step.config : {};
    const row = document.createElement('div');
    row.className = `multi-step workflow-action workflow-action-${String(step.actionId || 'system-hotkey').replace(/[^a-z0-9-]/gi, '-')}`;
    const badge = document.createElement('span');
    badge.className = 'flow-badge';
    badge.textContent = String(index + 1).padStart(2, '0');
    badge.setAttribute('aria-hidden', 'true');
    const node = document.createElement('div');
    node.className = `flow-node workflow-node workflow-action workflow-action-${String(step.actionId || 'system-hotkey').replace(/[^a-z0-9-]/gi, '-')}`;
    applyWorkflowStepAccent(row, node, badge, step);
    attachWorkflowDragHandle(node, row, index, container, button, step);
    node.prepend(badge);
    const stepTitle = document.createElement('div');
    stepTitle.className = 'field-label config-heading';
    stepTitle.textContent = t('multiStepAction', { n: index + 1 });
    const select = document.createElement('select');
    select.className = 'text-input';
    select.setAttribute('aria-label', stepTitle.textContent);
    for (const actionId of allowedActions) {
      const option = document.createElement('option');
      option.value = actionId;
      const action = definition(actionId);
      option.textContent = localizedText(action?.name, actionId);
      select.append(option);
    }
    select.value = allowedActions.includes(step.actionId) ? step.actionId : 'system.hotkey';
    if (!allowedActions.includes(step.actionId)) {
      step.actionId = select.value;
      step.config = structuredClone(definition(step.actionId)?.config || {});
    }
    select.addEventListener('change', () => {
      step.actionId = select.value;
      step.config = structuredClone(definition(step.actionId)?.config || {});
      saveProfile();
      renderMultiActionEditorContents(container, button);
    });
    node.append(stepTitle, select);

    const fieldInfo = {
      'system.open': { key: 'target', es: 'Aplicación, archivo o script', en: 'Application, file or script', placeholder: 'C:\\Ruta\\programa.exe, documento.pdf o script.cmd/.ps1' },
      'system.openFolder': { key: 'path', es: 'Carpeta local', en: 'Local folder', placeholder: 'C:\\Ruta\\carpeta' },
      'system.website': { key: 'url', es: 'Dirección web', en: 'Website address', placeholder: 'https://' },
      'system.hotkey': { key: 'shortcut', es: 'Combinación', en: 'Key combination', placeholder: 'Ctrl+Shift+S' },
      'system.text': { key: 'text', es: 'Texto para escribir', en: 'Text to type', placeholder: '' }
    }[step.actionId];
    if (fieldInfo) {
      const fieldLabel = document.createElement('label');
      fieldLabel.className = 'field-label';
      fieldLabel.textContent = state.lang === 'es' ? fieldInfo.es : fieldInfo.en;
      const control = step.actionId === 'system.text' ? document.createElement('textarea') : document.createElement('input');
      control.className = 'text-input';
      if (control instanceof HTMLTextAreaElement) control.rows = 3;
      else control.type = step.actionId === 'system.website' ? 'url' : 'text';
      control.maxLength = step.actionId === 'system.text' ? 4000 : step.actionId === 'system.open' ? 2048 : 3000;
      control.placeholder = fieldInfo.placeholder;
      control.value = String(step.config[fieldInfo.key] ?? '');
      control.addEventListener('input', () => {
        step.config[fieldInfo.key] = control.value;
        saveProfile();
      });
      fieldLabel.append(control);
      if (step.actionId === 'system.open') {
        const browse = document.createElement('button');
        browse.type = 'button';
        browse.className = 'mini-button browse-target-button';
        browse.textContent = t('browseTarget');
        browse.addEventListener('click', () => chooseApplicationTarget(button, control));
        fieldLabel.append(browse);
        const installed = document.createElement('button');
        installed.type = 'button'; installed.className = 'mini-button browse-target-button'; installed.textContent = t('chooseApplication');
        installed.addEventListener('click', () => openInstalledApplications(button, control, step.config));
        fieldLabel.append(installed);
      }
      if (step.actionId === 'system.openFolder') {
        const browse = document.createElement('button');
        browse.type = 'button';
        browse.className = 'mini-button browse-target-button';
        browse.textContent = t('browseFolder');
        browse.addEventListener('click', () => chooseFolderTarget(button, control));
        fieldLabel.append(browse);
      }
      if (step.actionId === 'system.hotkey') {
        control.readOnly = true;
        const capture = document.createElement('button'); capture.type = 'button'; capture.className = 'mini-button'; capture.textContent = t('captureHotkey');
        capture.addEventListener('click', () => {
          capture.textContent = t('pressShortcutNow');
          const onKey = (event) => {
            event.preventDefault(); event.stopImmediatePropagation();
            if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return;
            step.config.shortcut = shortcutFromKeyEvent(event); control.value = step.config.shortcut; saveProfile();
            capture.textContent = t('captureHotkey'); window.removeEventListener('keydown', onKey, true);
          };
          window.addEventListener('keydown', onKey, true);
        });
        fieldLabel.append(capture);
      }
      node.append(fieldLabel);
    }

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'mini-button danger workflow-remove-step';
    remove.textContent = t('removeStep');
    remove.addEventListener('click', () => {
      button.config.steps.splice(index, 1);
      saveProfile();
      renderMultiActionEditorContents(container, button);
    });
    node.append(remove);
    row.append(node);
    list.append(row);
  });

  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'mini-button';
  add.textContent = t('addStep');
  add.disabled = button.config.steps.length >= 12;
  add.addEventListener('click', () => {
    button.config.steps.push({ actionId: 'system.hotkey', config: { shortcut: '' } });
    saveProfile();
    renderMultiActionEditorContents(container, button);
  });
  const addWait = document.createElement('button');
  addWait.type = 'button'; addWait.className = 'mini-button'; addWait.textContent = state.lang === 'es' ? '＋ Espera' : '＋ Wait';
  addWait.disabled = button.config.steps.length >= 12;
  addWait.addEventListener('click', () => { button.config.steps.push({ type: 'wait', durationMs: 1000 }); saveProfile(); renderMultiActionEditorContents(container, button); });
  const addCondition = document.createElement('button');
  addCondition.type = 'button'; addCondition.className = 'mini-button'; addCondition.textContent = state.lang === 'es' ? '＋ Condición' : '＋ Condition';
  addCondition.disabled = button.config.steps.length >= 12;
  addCondition.addEventListener('click', () => { button.config.steps.push({ type: 'condition', condition: { kind: 'fileExists', path: '' }, thenSteps: [], elseSteps: [] }); saveProfile(); renderMultiActionEditorContents(container, button); });
  const controls = document.createElement('div');
  controls.className = 'workflow-controls';
  controls.append(add, addWait, addCondition);
  section.append(list, controls);
  container.replaceChildren(section);
  requestAnimationFrame(() => drawWorkflowConnections(list));
}

function builtInIconDisplayName(name) {
  return builtInIconLabels[state.lang]?.[name]
    || name.split('-').map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`).join(' ');
}

function currentTileBackgroundDraft() {
  return iconPickerBackgroundDraft || { type: 'solid', color: '#000000' };
}

function renderTileBackgroundPreview() {
  const background = normalizeTileBackground(currentTileBackgroundDraft()) || { type: 'solid', color: '#000000' };
  const preview = document.querySelector('#tileBackgroundPreview');
  const css = tileBackgroundCss(background);
  if (preview) preview.style.background = css || '#000000';
  const cssOutput = document.querySelector('#tileBackgroundCss');
  if (cssOutput) cssOutput.textContent = `background: ${css || '#000000'};`;
}

function renderTileBackgroundEditor() {
  const draft = currentTileBackgroundDraft();
  const type = document.querySelector('#tileBackgroundType');
  const solidRow = document.querySelector('#tileBackgroundSolidRow');
  const solidColor = document.querySelector('#tileBackgroundSolidColor');
  const angleRow = document.querySelector('#tileBackgroundAngleRow');
  const angle = document.querySelector('#tileBackgroundAngle');
  const angleValue = document.querySelector('#tileBackgroundAngleValue');
  const stopsContainer = document.querySelector('#tileBackgroundStops');
  const addStop = document.querySelector('#addBackgroundStopButton');
  if (!type || !solidRow || !solidColor || !angleRow || !angle || !stopsContainer || !addStop) return;
  type.value = draft.type;
  solidRow.hidden = draft.type !== 'solid';
  solidColor.value = draft.type === 'solid' ? draft.color : '#000000';
  angleRow.hidden = draft.type !== 'linear';
  angle.value = String(draft.type === 'linear' ? draft.angle : 90);
  if (angleValue) angleValue.value = `${angle.value}°`;
  stopsContainer.hidden = draft.type === 'solid';
  addStop.hidden = draft.type === 'solid';
  stopsContainer.replaceChildren();
  if (draft.type !== 'solid') {
    draft.stops.forEach((stop, index) => {
      const row = document.createElement('div');
      row.className = 'background-stop-row';
      const colorLabel = document.createElement('label');
      colorLabel.className = 'background-stop-color';
      const colorName = document.createElement('span');
      colorName.textContent = `${t('backgroundColor')} ${index + 1}`;
      const color = document.createElement('input');
      color.type = 'color';
      color.value = stop.color;
      color.setAttribute('aria-label', `${t('backgroundColor')} ${index + 1}`);
      color.addEventListener('input', () => {
        iconPickerBackgroundDraft.stops[index].color = color.value.toLowerCase();
        renderTileBackgroundPreview();
      });
      colorLabel.append(colorName, color);
      const positionLabel = document.createElement('label');
      positionLabel.className = 'background-stop-position';
      const positionName = document.createElement('span');
      positionName.textContent = `${stop.position}%`;
      const position = document.createElement('input');
      position.type = 'range';
      position.min = '0';
      position.max = '100';
      position.step = '1';
      position.value = String(stop.position);
      position.setAttribute('aria-label', `${t('backgroundStops')} ${index + 1}`);
      position.addEventListener('input', () => {
        iconPickerBackgroundDraft.stops[index].position = Number(position.value);
        positionName.textContent = `${position.value}%`;
        renderTileBackgroundPreview();
      });
      positionLabel.append(position, positionName);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'quiet-button background-stop-remove';
      remove.textContent = t('removeBackgroundStop');
      remove.disabled = draft.stops.length <= 2;
      remove.setAttribute('aria-label', `${t('removeBackgroundStop')} ${index + 1}`);
      remove.addEventListener('click', () => {
        iconPickerBackgroundDraft.stops.splice(index, 1);
        renderTileBackgroundEditor();
      });
      row.append(colorLabel, positionLabel, remove);
      stopsContainer.append(row);
    });
    addStop.disabled = draft.stops.length >= 5;
  }
  renderTileBackgroundPreview();
}

function selectBuiltInIconTab(tabName) {
  const showIcons = tabName === 'icons';
  const title = document.querySelector('#builtInIconDialogTitle');
  const iconTab = document.querySelector('#builtInIconTab');
  const backgroundTab = document.querySelector('#tileBackgroundTab');
  const iconPanel = document.querySelector('#builtInIconPanel');
  const backgroundPanel = document.querySelector('#tileBackgroundPanel');
  iconTab.classList.toggle('active', showIcons);
  iconTab.setAttribute('aria-selected', String(showIcons));
  backgroundTab.classList.toggle('active', !showIcons);
  backgroundTab.setAttribute('aria-selected', String(!showIcons));
  iconPanel.hidden = !showIcons;
  backgroundPanel.hidden = showIcons;
  if (title) title.textContent = t(showIcons ? 'builtInIconTitle' : 'tileBackgroundTitle');
}

function applyTileBackgroundDraft(remove = false) {
  const button = iconPickerTarget?.button;
  if (!button || iconPickerTarget.task) return;
  if (remove) delete button.background;
  else {
    const background = normalizeTileBackground(iconPickerBackgroundDraft);
    if (!background) return;
    button.background = background;
  }
  persistButtonAppearance(button);
  renderEditor();
  if (remove) iconPickerBackgroundDraft = { type: 'solid', color: '#000000' };
  else iconPickerBackgroundDraft = normalizeTileBackground(button.background);
  renderTileBackgroundEditor();
  showToast(t(remove ? 'tileBackgroundRemoved' : 'tileBackgroundSaved'));
}

function updateBackgroundDraftType(type) {
  const current = currentTileBackgroundDraft();
  if (type === 'solid') {
    iconPickerBackgroundDraft = { type: 'solid', color: current.color || current.stops?.[0]?.color || '#000000' };
  } else {
    const previousStops = current.stops;
    const stops = Array.isArray(previousStops) && previousStops.length >= 2
      ? previousStops.map((stop) => ({ ...stop }))
      : [{ color: '#172554', position: 0 }, { color: '#22d3ee', position: 100 }];
    iconPickerBackgroundDraft = { type, ...(type === 'linear' ? { angle: 90 } : {}), stops };
  }
  renderTileBackgroundEditor();
}

async function loadBuiltInIconCatalog() {
  if (Array.isArray(state.builtInIconCatalog)) return state.builtInIconCatalog;
  const { response, data } = await requestJsonWithTimeout('/api/icons/catalog', { cache: 'no-store' }, 5000);
  if (!response.ok || !Array.isArray(data?.icons)) throw new Error('icon_catalog_unavailable');
  state.builtInIconCatalog = data.icons.filter((icon) => icon
    && /^[a-z0-9][a-z0-9-]{0,63}$/.test(icon.name)
    && /^[a-z0-9-]{1,32}$/.test(icon.color)
    && ['svg', 'png'].includes(icon.format)
    && icon.src === `/icons/keys/${encodeURIComponent(icon.color)}/${icon.format}/${encodeURIComponent(`${icon.name}.${icon.format}`)}`);
  return state.builtInIconCatalog;
}

function renderBuiltInIconChoices(color) {
  const grid = document.querySelector('#builtInIconGrid');
  if (!grid) return;
  grid.replaceChildren();
  const byName = new Map();
  for (const icon of state.builtInIconCatalog || []) {
    if (icon.color !== color) continue;
    const existing = byName.get(icon.name);
    if (!existing || (existing.format === 'png' && icon.format === 'svg')) byName.set(icon.name, icon);
  }
  const icons = [...byName.values()].sort((left, right) => left.name.localeCompare(right.name));
  if (!icons.length) {
    const empty = document.createElement('p');
    empty.className = 'built-in-icon-empty';
    empty.textContent = t('noBuiltInIcons');
    grid.append(empty);
    return;
  }
  for (const icon of icons) {
    const choice = document.createElement('button');
    choice.type = 'button';
    choice.className = 'built-in-icon-choice';
    choice.setAttribute('role', 'option');
    choice.setAttribute('aria-label', builtInIconDisplayName(icon.name));
    const preview = document.createElement('img');
    preview.src = icon.src;
    preview.alt = '';
    preview.loading = 'lazy';
    const label = document.createElement('span');
    label.textContent = builtInIconDisplayName(icon.name);
    choice.append(preview, label);
    choice.addEventListener('click', async () => {
      if (!iconPickerTarget) return;
      choice.disabled = true;
      const target = iconPickerTarget;
      try {
        await applyBuiltInKeyIcon(target, icon);
        if (target === iconPickerTarget) document.querySelector('#builtInIconDialog').close();
      } catch {
        choice.disabled = false;
        showToast(t('builtInIconsUnavailable'));
      }
    });
    grid.append(choice);
  }
}

async function applyBuiltInKeyIcon(target, icon) {
  const { button, task } = target;
  state.profile.legacy ||= {};
  const assets = state.profile.legacy.assets ||= {};
  const ref = `builtin-${icon.color}-${icon.name}`.toLowerCase();
  if (!assets[ref]) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(icon.src, { cache: 'force-cache', signal: controller.signal });
      if (!response.ok) throw new Error('icon_asset_unavailable');
      const blob = await response.blob();
      if (blob.type !== icon.mimeType || blob.size > 512 * 1024) throw new Error('invalid_icon_asset');
      const bytes = new Uint8Array(await blob.arrayBuffer());
      assets[ref] = { mimeType: blob.type, data: bytesToBase64(bytes), size: blob.size };
    } finally {
      clearTimeout(timeout);
    }
  }
  if (target !== iconPickerTarget || !isCurrentImageTarget(button, task)) return;
  (task || button).imageRef = ref;
  persistButtonAppearance(button);
  renderEditor();
  showToast(t('builtInIconSaved'));
}

async function openBuiltInIconPicker(button, task) {
  const dialog = document.querySelector('#builtInIconDialog');
  const select = document.querySelector('#builtInIconColor');
  try {
    const catalog = await loadBuiltInIconCatalog();
    if (!catalog.length) throw new Error('empty_icon_catalog');
    const colors = [...new Set(catalog.map((icon) => icon.color))].sort();
    select.replaceChildren();
    for (const color of colors) {
      const option = document.createElement('option');
      option.value = color;
      option.textContent = builtInIconColorLabels[state.lang]?.[color] || color;
      select.append(option);
    }
    select.value = colors.includes('white') ? 'white' : colors[0];
    select.onchange = () => renderBuiltInIconChoices(select.value);
    if (!isCurrentImageTarget(button, task)) return;
    iconPickerTarget = { button, task };
    document.querySelector('#tileBackgroundTab').hidden = Boolean(task);
    iconPickerBackgroundDraft = normalizeTileBackground(button.background) || { type: 'solid', color: '#000000' };
    selectBuiltInIconTab('icons');
    renderBuiltInIconChoices(select.value);
    renderTileBackgroundEditor();
    if (!dialog.open) dialog.showModal();
  } catch {
    showToast(t('builtInIconsUnavailable'));
  }
}

function keyImageMimeType(file) {
  const allowed = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
  if (allowed.has(file?.type)) return file.type;
  const extension = String(file?.name || '').split('.').at(-1)?.toLowerCase();
  return ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' })[extension] || '';
}

function isCurrentImageTarget(button, task) {
  const selected = currentPage()?.buttons[state.selectedKey];
  return (!selected || selected === button) && (!task || (selected === button && button.config?.tasks?.includes(task)));
}

async function applyKeyImageFile(button, selected, task) {
  const mimeType = keyImageMimeType(selected);
  if (!mimeType || selected.size > 8 * 1024 * 1024) {
    showToast(t('keyImageInvalid'));
    return false;
  }
  const sourceProfile = state.profile;
  const sourcePage = currentPage();
  const sourceKey = state.selectedKey;
  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error || new Error('Image read failed'));
      reader.readAsDataURL(selected);
    });
    const data = String(dataUrl).split(',')[1];
    if (!data) throw new Error('Image data missing');
    if (state.profile !== sourceProfile || currentPage() !== sourcePage || state.selectedKey !== sourceKey || !isCurrentImageTarget(button, task)) {
      showToast(t('keyImageTargetChanged'));
      return false;
    }
    const ref = `custom-${crypto.randomUUID()}`;
    state.profile.legacy ||= {};
    state.profile.legacy.assets ||= {};
    state.profile.legacy.assets[ref] = { mimeType, data, size: selected.size };
    (task || button).imageRef = ref;
    if (button.actionId === 'system.screensaver') replaceScreensaverImages(button, [ref]);
    persistButtonAppearance(button);
    renderEditor();
    showToast(t('keyImageSaved'));
    return true;
  } catch {
    showToast(t('keyImageInvalid'));
    return false;
  }
}

function appendKeyImageEditor(container, button, task = null, label = t('keyImage')) {
  const target = task || button;
  const section = document.createElement('section');
  section.className = 'key-image-editor';
  const title = document.createElement('div');
  title.className = 'field-label';
  title.textContent = label;
  section.append(title);

  const currentAsset = typeof target.imageRef === 'string' ? state.profile.legacy?.assets?.[target.imageRef.toLowerCase()] : null;
  if (currentAsset?.mimeType?.startsWith('image/')) {
    const preview = document.createElement('img');
    preview.className = 'key-image-preview';
    preview.alt = label;
    preview.src = `data:${currentAsset.mimeType};base64,${currentAsset.data}`;
    section.append(preview);
  }

  const builtIn = document.createElement('button');
  builtIn.type = 'button';
  builtIn.className = 'mini-button';
  builtIn.textContent = t('browseBuiltInIcons');
  builtIn.addEventListener('click', () => { void openBuiltInIconPicker(button, task); });

  const file = document.createElement('input');
  file.type = 'file';
  file.accept = 'image/png,image/jpeg,image/gif,image/webp';
  file.className = 'key-image-input';
  file.setAttribute('aria-label', task ? `${t('chooseKeyImage')} · ${label}` : t('chooseKeyImage'));
  const choose = document.createElement('label');
  choose.className = 'mini-button image-picker';
  choose.textContent = t('chooseKeyImage');
  choose.append(file);
  const hint = document.createElement('small');
  hint.className = 'image-hint';
  hint.textContent = t('keyImageTypes');
  section.append(builtIn, choose);
  if (target.imageRef) {
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'mini-button danger';
    remove.textContent = t('removeKeyImage');
    remove.addEventListener('click', () => {
      delete target.imageRef;
      persistButtonAppearance(button);
      renderEditor();
    });
    section.append(remove);
  }
  file.addEventListener('change', async () => {
    const selected = file.files?.[0];
    if (!selected) return;
    await applyKeyImageFile(button, selected, task);
    file.value = '';
  });
  section.append(hint);
  container.append(section);
}

function replaceScreensaverImages(button, refs) {
  const config = button.config ||= {};
  const previousRefs = new Set([
    ...(Array.isArray(config.imageRefs) ? config.imageRefs : []),
    ...(button.imageRef ? [button.imageRef] : [])
  ].map((ref) => String(ref).toLowerCase()));
  config.imageRefs = [...new Set(refs.map((ref) => String(ref).toLowerCase()))];
  if (config.imageRefs.length) button.imageRef = config.imageRefs[0];
  else delete button.imageRef;

  const stillUsed = new Set();
  for (const page of state.profile.pages || []) {
    for (const other of page.buttons || []) {
      if (!other || other === button) continue;
      if (other.imageRef) stillUsed.add(String(other.imageRef).toLowerCase());
      if (other.actionId === 'system.switch' && Array.isArray(other.config?.tasks)) {
        for (const task of other.config.tasks) {
          if (task?.imageRef) stillUsed.add(String(task.imageRef).toLowerCase());
        }
      }
    }
  }
  for (const ref of previousRefs) {
    if (!stillUsed.has(ref) && !config.imageRefs.includes(ref)) delete state.profile.legacy?.assets?.[ref];
  }
}

async function encodeScreensaverImage(file) {
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 500;
    canvas.height = 300;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('canvas_unavailable');
    context.fillStyle = '#000000';
    context.fillRect(0, 0, canvas.width, canvas.height);
    const scale = Math.max(canvas.width / bitmap.width, canvas.height / bitmap.height);
    const width = bitmap.width * scale;
    const height = bitmap.height * scale;
    context.drawImage(bitmap, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
    const toJpeg = (quality) => new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('image_encode_failed')), 'image/jpeg', quality));
    let blob = await toJpeg(0.82);
    if (blob.size > 192 * 1024) blob = await toJpeg(0.68);
    if (blob.size > 384 * 1024) throw new Error('screensaver_image_too_large');
    return { data: arrayBufferToBase64(await blob.arrayBuffer()), size: blob.size };
  } finally { bitmap.close(); }
}

function appendScreensaverEditor(container, button) {
  const config = button.config ||= { imageRefs: [], slideSeconds: 10, idleSeconds: 60 };
  if (!Array.isArray(config.imageRefs)) config.imageRefs = [];
  const section = document.createElement('section');
  section.className = 'screensaver-editor config-section';
  const heading = document.createElement('div');
  heading.className = 'field-label config-heading';
  heading.textContent = state.lang === 'es' ? 'Salvapantallas del deck' : 'Deck screensaver';
  const hint = document.createElement('p');
  hint.className = 'editor-empty';
  hint.textContent = state.lang === 'es'
    ? 'Las imágenes cubrirán los 15 botones. Cualquier tecla física volverá a la página normal.'
    : 'Images will cover all 15 keys. Press any physical key to return to the page.';
  section.append(heading, hint);
  const count = document.createElement('p'); count.className = 'editor-empty';
  const updateCount = (progress = '') => {
    const assets = state.profile.legacy?.assets || {};
    const selectedBytes = config.imageRefs.reduce((sum, ref) => {
      const asset = assets[String(ref).toLowerCase()];
      const size = Number(asset?.size);
      return sum + (Number.isFinite(size) ? size : Math.ceil(String(asset?.data || '').length * 0.75));
    }, 0);
    count.textContent = progress || `${state.lang === 'es' ? 'Imágenes seleccionadas' : 'Images selected'}: ${config.imageRefs.length} · ${formatBytes(selectedBytes)}`;
  };
  updateCount();
  const limits = document.createElement('small');
  limits.className = 'field-hint';
  limits.textContent = t('screensaverLimitHint');

  const makePicker = (label, directory) => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = 'image/png,image/jpeg,image/gif,image/webp'; input.multiple = true;
    if (directory) input.setAttribute('webkitdirectory', '');
    input.className = 'key-image-input';
    const buttonLabel = document.createElement('label'); buttonLabel.className = 'mini-button image-picker'; buttonLabel.textContent = label; buttonLabel.append(input);
    input.addEventListener('change', async () => {
      const selectedFiles = [...(input.files || [])];
      const allFiles = selectedFiles.filter((file) => keyImageMimeType(file));
      const maxImages = 2000;
      const files = allFiles.slice(0, maxImages);
      if (!files.length) { if (input.files?.length) showToast(t('keyImageInvalid')); return; }
      const pickers = [...section.querySelectorAll('input[type="file"]')];
      pickers.forEach((picker) => { picker.disabled = true; });
      const nextImages = [];
      let totalBytes = 0;
      let failedCount = 0;
      let storageLimitReached = false;
      try {
        state.profile.legacy ||= {}; state.profile.legacy.assets ||= {};
        for (let index = 0; index < files.length; index += 1) {
          if (totalBytes >= 64 * 1024 * 1024) { storageLimitReached = true; break; }
          try {
            if (files[index].size > 64 * 1024 * 1024) { failedCount += 1; continue; }
            const image = await encodeScreensaverImage(files[index]);
            if (totalBytes + image.size > 64 * 1024 * 1024) { storageLimitReached = true; break; }
            nextImages.push({ ref: `screensaver-${crypto.randomUUID()}`, ...image });
            totalBytes += image.size;
          } catch { failedCount += 1; }
          if ((index + 1) % 20 === 0) {
            updateCount(t('screensaverProgress', { done: String(index + 1), total: String(files.length), size: formatBytes(totalBytes) }));
            await new Promise((resolve) => requestAnimationFrame(resolve));
          }
        }
        if (!nextImages.length) { showToast(t('screensaverNoUsableImages')); return; }
        for (const image of nextImages) state.profile.legacy.assets[image.ref] = { mimeType: 'image/jpeg', data: image.data, size: image.size };
        replaceScreensaverImages(button, nextImages.map((image) => image.ref));
        saveProfile(); renderEditor();
        const skippedReasons = [];
        if (allFiles.length > maxImages) skippedReasons.push(t('screensaverLimitImages'));
        if (storageLimitReached) skippedReasons.push(t('screensaverLimitStorage'));
        const unreadableCount = failedCount + selectedFiles.length - allFiles.length;
        if (unreadableCount > 0) skippedReasons.push(t('screensaverUnreadable', { count: String(unreadableCount) }));
        if (skippedReasons.length) {
          showToast(t('screensaverSomeSkipped', { loaded: String(nextImages.length), total: String(selectedFiles.length), reasons: skippedReasons.join(' · ') }));
        }
      } catch { showToast(t('keyImageInvalid')); }
      finally { pickers.forEach((picker) => { picker.disabled = false; }); input.value = ''; updateCount(); }
    });
    return buttonLabel;
  };
  section.append(makePicker(state.lang === 'es' ? 'Elegir imágenes…' : 'Choose images…', false));
  section.append(makePicker(state.lang === 'es' ? 'Elegir carpeta…' : 'Choose folder…', true));
  section.append(count, limits);
  const controls = [
    { key: 'slideSeconds', min: 1, max: 3600, label: state.lang === 'es' ? 'Cambiar imagen cada (segundos)' : 'Change image every (seconds)' },
    { key: 'idleSeconds', min: 5, max: 3600, label: state.lang === 'es' ? 'Inactividad antes de iniciar (segundos)' : 'Idle time before starting (seconds)' },
  ];
  for (const item of controls) {
    const label = document.createElement('label'); label.className = 'field-label'; label.textContent = item.label;
    const input = document.createElement('input'); input.type = 'number'; input.className = 'text-input'; input.min = String(item.min); input.max = String(item.max); input.step = '1'; input.value = String(config[item.key] || (item.key === 'slideSeconds' ? 10 : 60));
    input.addEventListener('change', () => { config[item.key] = Math.max(item.min, Math.min(item.max, Math.trunc(Number(input.value) || item.min))); input.value = String(config[item.key]); saveProfile(); });
    label.append(input); section.append(label);
  }
  if (config.imageRefs.length) {
    const clear = document.createElement('button'); clear.type = 'button'; clear.className = 'mini-button danger'; clear.textContent = state.lang === 'es' ? 'Quitar imágenes del salvapantallas' : 'Remove screensaver images';
    clear.addEventListener('click', () => {
      replaceScreensaverImages(button, []); saveProfile(); renderEditor();
    }); section.append(clear);
  }
  container.append(section);
}

function appendLegacyDetails(container, button) {
  if (!button.legacy) return;
  const disclosure = document.createElement('details');
  const label = document.createElement('summary');
  label.textContent = t('legacyDetails');
  const payload = document.createElement('pre');
  payload.className = 'legacy-payload';
  payload.textContent = JSON.stringify(button.legacy, null, 2);
  disclosure.append(label, payload);
  container.append(disclosure);
}

function showActionLaunchFailure(detail = '') {
  const message = String(detail || '').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim().slice(0, 180);
  showToast(message && message !== 'open_target_failed'
    ? t('actionLaunchFailedDetail', { detail: message })
    : t('actionLaunchFailed'));
}

async function executeConfiguredAction(button) {
  if (isProfileNavigationAction(button?.actionId)) {
    const changed = navigateFromTile(button, state.selectedKey + 1);
    if (changed) showToast(t('actionStarted'));
    return;
  }
  try {
    const { response, data: result } = await requestJsonWithTimeout('/api/execute-action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ actionId: button.actionId, config: actionConfig(button), physicalKey: state.selectedKey + 1 })
    }, localRequestTimeouts.action);
    if (!response.ok) {
      if (button.actionId === 'star.panel') return showToast(starError(result?.error,state.lang));
      const messages = {
        action_not_supported: 'actionNotSupported',
        target_required: 'targetRequired',
        folder_path_required: 'folderPathRequired',
        invalid_folder_target: 'invalidFolderTarget',
        invalid_url: 'invalidUrl',
        invalid_shortcut: 'invalidShortcut',
        invalid_text: 'invalidText',
        invalid_multi_action: 'invalidMultiAction',
        unsupported_platform: 'unsupportedPlatform',
        launch_failed: 'actionLaunchFailed'
      };
      if (result.error === 'launch_failed') {
        showActionLaunchFailure(result.detail);
        return;
      }
      showToast(t(messages[result.error] || 'actionLaunchFailed'));
      return;
    }
    if (Number.isInteger(result.taskIndex)) applySwitchResult(result);
    showToast(Number.isInteger(result.taskIndex) ? t('switchTaskRan', { n: String(result.taskIndex + 1) }) : t('actionStarted'));
  } catch (error) {
    showActionLaunchFailure(error?.message);
  }
}

let installedApplicationCache = null;
const applicationIconCache = new Map();

async function refreshApplicationIcon(button, target) {
  if (button?.actionId !== 'system.open' || typeof target !== 'string' || !target.trim()) return;
  const configuredTarget = target.trim();
  const normalized = configuredTarget.length >= 2 && ((configuredTarget.startsWith('"') && configuredTarget.endsWith('"')) || (configuredTarget.startsWith("'") && configuredTarget.endsWith("'")))
    ? configuredTarget.slice(1, -1).trim()
    : configuredTarget;
  if (!/\.exe$|\.lnk$/i.test(normalized)) return;
  const cacheKey = normalized.toLocaleLowerCase();
  try {
    let icon = applicationIconCache.get(cacheKey);
    if (icon === undefined) {
      const query = new URLSearchParams({ target: normalized });
      const { response, data } = await requestJsonWithTimeout(`/api/system/application-icon?${query}`, { cache: 'no-store' }, localRequestTimeouts.status);
      icon = response.ok && data?.mimeType === 'image/png' && typeof data.data === 'string' ? data : null;
      applicationIconCache.set(cacheKey, icon);
    }
    if (button.config?.target !== configuredTarget || button.actionId !== 'system.open') return;
    if (icon) button.applicationIcon = icon;
    else delete button.applicationIcon;
    saveProfile();
    renderGrid();
  } catch { /* The default action symbol remains when Windows cannot extract an icon. */ }
}

async function openInstalledApplications(button, control, targetConfig = null) {
  const dialog = document.querySelector('#installedApplicationsDialog');
  const list = document.querySelector('#installedApplicationsList');
  const search = document.querySelector('#installedApplicationsSearch');
  list.replaceChildren();
  const loading = document.createElement('p');
  loading.className = 'editor-empty';
  loading.textContent = t('loadingApplications');
  list.append(loading);
  dialog.showModal();
  try {
    const { response, data } = await requestJsonWithTimeout('/api/system/applications', { cache: 'no-store' }, localRequestTimeouts.action);
    if (!response.ok) throw new Error('application_catalog_unavailable');
    installedApplicationCache = Array.isArray(data.applications) ? data.applications : [];
    const render = () => {
      const query = search.value.trim().toLocaleLowerCase(state.lang);
      const matches = installedApplicationCache.filter((app) => app.name.toLocaleLowerCase(state.lang).includes(query));
      list.replaceChildren();
      for (const app of matches) {
        const pick = document.createElement('button');
        pick.type = 'button';
        pick.className = 'installed-application-option';
        pick.textContent = app.name;
        pick.title = app.target;
        pick.addEventListener('click', () => {
          const config = targetConfig || (button.config ||= {});
          config.target = app.target;
          config.applicationName = app.name;
          control.value = app.name;
          if (!targetConfig) delete button.applicationIcon;
          saveProfile();
          renderGrid();
          renderEditor();
          dialog.close();
          if (!targetConfig) void refreshApplicationIcon(button, app.target);
        });
        list.append(pick);
      }
      if (!matches.length) {
        const empty = document.createElement('p');
        empty.className = 'editor-empty';
        empty.textContent = t(installedApplicationCache.length ? 'noInstalledApplications' : 'noInstalledApplications');
        list.append(empty);
      }
    };
    render();
    search.oninput = render;
  } catch {
    list.replaceChildren();
    const error = document.createElement('p');
    error.className = 'editor-empty';
    error.textContent = t('applicationListFailed');
    list.append(error);
  }
}

function shortcutFromKeyEvent(event) {
  const modifiers = [];
  if (event.ctrlKey) modifiers.push('Ctrl');
  if (event.altKey) modifiers.push('Alt');
  if (event.metaKey) modifiers.push('Win');
  if (event.shiftKey) modifiers.push('Shift');
  const names = {
    ' ': 'Space', Escape: 'Esc', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right',
    PageUp: 'PageUp', PageDown: 'PageDown', Backspace: 'Backspace', Delete: 'Delete', Insert: 'Insert',
    Home: 'Home', End: 'End', Enter: 'Enter', Tab: 'Tab', '+': 'Plus', '=': 'Equals', '-': 'Minus',
    '_': 'Minus', ',': 'Comma', '<': 'Comma', '.': 'Period', '>': 'Period', '/': 'Slash', '?': 'Slash',
    '\\': 'Backslash', '|': 'Backslash', ';': 'Semicolon', ':': 'Semicolon', "'": 'Quote', '"': 'Quote',
    '[': 'BracketLeft', '{': 'BracketLeft', ']': 'BracketRight', '}': 'BracketRight', '`': 'Backquote', '~': 'Backquote',
    '!': '1', '@': '2', '#': '3', '$': '4', '%': '5', '^': '6', '&': '7', '*': '8', '(': '9', ')': '0'
  };
  let key = names[event.key] || event.key.toUpperCase();
  const codeNames = {
    BracketLeft: 'BracketLeft', BracketRight: 'BracketRight', Backslash: 'Backslash', IntlBackslash: 'IntlBackslash',
    Semicolon: 'Semicolon', Quote: 'Quote', Backquote: 'Backquote', Comma: 'Comma', Period: 'Period', Slash: 'Slash',
    Equal: 'Equals', Minus: 'Minus', NumpadAdd: 'NumpadAdd', NumpadSubtract: 'NumpadSubtract',
    NumpadMultiply: 'NumpadMultiply', NumpadDivide: 'NumpadDivide', NumpadDecimal: 'NumpadDecimal',
    NumpadEnter: 'Enter', Escape: 'Esc', Space: 'Space', Enter: 'Enter', Tab: 'Tab', Backspace: 'Backspace',
    Delete: 'Delete', Insert: 'Insert', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown',
    ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right'
  };
  if (/^Key[A-Z]$/.test(event.code || '')) key = event.code.slice(3);
  else if (/^Digit[0-9]$/.test(event.code || '')) key = event.code.slice(5);
  else if (/^Numpad[0-9]$/.test(event.code || '')) key = `Numpad${event.code.slice(-1)}`;
  else if (codeNames[event.code]) key = codeNames[event.code];
  return [...modifiers, key].join('+');
}

function captureShortcut(control, button) {
  const captureButton = control.parentElement.querySelector('button');
  const original = captureButton.textContent;
  captureButton.textContent = t('pressShortcutNow');
  captureButton.classList.add('capture-active');
  const finish = (value) => {
    window.removeEventListener('keydown', onKey, true);
    captureButton.classList.remove('capture-active');
    captureButton.textContent = original;
    if (!value) return;
    button.config ||= {};
    button.config.shortcut = value;
    control.value = value;
    saveProfile();
    if (isGamePanel(button)) {
      renderGrid();
      renderEditor();
    }
  };
  const onKey = (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return;
    finish(shortcutFromKeyEvent(event));
  };
  window.addEventListener('keydown', onKey, true);
}

async function chooseApplicationTarget(button, control) {
  return chooseDesktopTarget(button, control, 'file');
}

async function chooseFolderTarget(button, control) {
  return chooseDesktopTarget(button, control, 'folder');
}

async function chooseDesktopTarget(button, control, kind) {
  if (button.disabled) return;
  button.disabled = true;
  try {
    const { response, data: result } = await requestJsonWithTimeout('/api/desktop/pick-target', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind })
    }, localRequestTimeouts.targetPicker);
    if (!response.ok) throw new Error(result.error || 'picker_failed');
    if (!result.cancelled && typeof result.target === 'string' && result.target) {
      control.value = result.target;
      control.dispatchEvent(new Event('input', { bubbles: true }));
      if (button?.actionId === 'system.open') void refreshApplicationIcon(button, result.target);
    }
  } catch {
    showToast(t(kind === 'folder' ? 'browseFolderFailed' : 'browseTargetFailed'));
  } finally {
    button.disabled = false;
  }
}

function setInspectorTab(tabName) {
  const canShowProperties = buttonHasAssignedContent(currentButton());
  const propertiesTab = document.querySelector('#propertiesTab');
  propertiesTab.hidden = !canShowProperties;
  state.inspectorTab = tabName === 'properties' && canShowProperties ? 'properties' : 'actions';
  document.querySelectorAll('[data-inspector-tab]').forEach((tab) => {
    const active = tab.dataset.inspectorTab === state.inspectorTab;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
  });
  document.querySelector('#actionsPanel').hidden = state.inspectorTab !== 'actions';
  document.querySelector('#propertiesPanel').hidden = state.inspectorTab !== 'properties';
}

function renderAll() {
  localizePage();
  renderGrid();
  renderActions();
  renderEditor();
  setInspectorTab(state.inspectorTab);
  updateMetricPolling();
}

function renderProfileNavigation() {
  const nav = document.querySelector('#profileNav');
  if (!nav) return;
  nav.replaceChildren();
  state.profiles.forEach((profile, index) => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = `profile-tab${index === state.activeProfileIndex ? ' active' : ''}`;
    tab.textContent = profile.name || t('newProfile');
    tab.title = profile.name || t('newProfile');
    tab.setAttribute('aria-current', index === state.activeProfileIndex ? 'page' : 'false');
    tab.addEventListener('click', () => selectProfile(index));
    nav.append(tab);
  });
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'profile-tab profile-add';
  add.textContent = '+';
  add.title = t('newProfile');
  add.setAttribute('aria-label', t('newProfile'));
  add.addEventListener('click', openNewProfileDialog);
  nav.append(add);
}

function openNewProfileDialog() {
  const input = document.querySelector('#profileInput');
  const dialog = document.querySelector('#profileDialog');
  delete dialog.dataset.renameIndex;
  const template = document.querySelector('#starTemplate');
  template.hidden = false;
  template.querySelector('small').textContent = state.lang === 'es' ? 'Crear perfil de 10 páginas para el SS-550' : 'Create a 10-page profile for the SS-550';
  const poeTemplate = document.querySelector('#poe2Template');
  const silver = document.querySelector('#silverTemplate');
  for (const [game,es,en] of [
    ['helldivers','Equipo, combate y comunicación','Equipment, combat and communication'],
    ['nms','Exploración y mapa galáctico','Exploration and galaxy map']
  ]) {
    const card = document.querySelector('#' + game + 'Template');
    card.hidden = false;
    card.querySelector('small').textContent = state.lang === 'es' ? '15 atajos · ' + es : '15 shortcuts · ' + en;
  }
  silver.hidden = false;
  silver.querySelector('small').textContent = state.lang === 'es' ? '28 atajos en dos páginas · Paneles y exploración' : '28 shortcuts on two pages · Panels and exploration';
  poeTemplate.hidden = false;
  poeTemplate.querySelector('small').textContent = state.lang === 'es' ? 'Crear perfil con 12 paneles y 3 teclas libres' : 'Create a profile with 12 panels and 3 free keys';
  dialog.querySelector('h2').textContent = t('newProfile');
  dialog.querySelector('.primary-button').textContent = t('create');
  input.value = state.lang === 'es' ? 'Nuevo perfil' : 'New profile';
  dialog.showModal();
  input.focus();
  input.select();
}

function renderActivePage() {
  renderGrid();
  renderEditor();
  setInspectorTab(state.inspectorTab);
  updateMetricPolling();
}

function assignAction(actionId, keyIndex = state.selectedKey) {
  const action = definition(actionId);
  if (!action) return;
  state.selectedKey = keyIndex;
  state.inspectorTab = 'properties';
  const previous = currentPage().buttons[keyIndex];
  const config = structuredClone(action.config || {});
  if (actionId === 'profile.gotoProfile') {
    const destination = state.profiles[(state.activeProfileIndex + 1) % state.profiles.length];
    config.profileId = destination.navigationId;
    config.pageId = destination.pages[0].navigationId;
  }
  if (actionId === 'profile.folder' && state.profile.pages.length > 1 && Number(config.pageIndex) === state.profile.activePage) {
    config.pageIndex = (state.profile.activePage + 1) % state.profile.pages.length;
  }
  const newMeter = providerOf({actionId}) && previous?.actionId !== actionId;
  currentPage().buttons[keyIndex] = {
    actionId, title: newMeter ? '' : previous?.title || '', icon: previous?.icon || '', config,
    ...(!newMeter && previous?.titleCleared === true ? { titleCleared: true } : {}),
    ...(previous?.legacy ? { legacy: previous.legacy, legacyActionId: previous.actionId } : {}),
    ...(previous?.imageRef ? { imageRef: previous.imageRef } : {}),
    ...(previous?.size ? { size: previous.size } : {})
  };
  saveProfile();
  renderGrid();
  renderEditor();
  setInspectorTab(state.inspectorTab);
  updateMetricPolling();
  showToast(t('assigned'));
}

function removeTileWithUndo(page, keyIndex) {
  const profile = state.profile;
  const removedButton = page?.buttons?.[keyIndex];
  if (!removedButton) return;
  const snapshot = structuredClone(removedButton);
  page.buttons[keyIndex] = null;
  state.selectedKey = keyIndex;
  saveProfile();
  renderAll();
  showToast(t('tileRemoved'), {
    label: t('undo'),
    onClick: () => {
      if (state.profile !== profile || !profile.pages.includes(page) || page.buttons[keyIndex] !== null || !canPlaceButtonSize(page, keyIndex, buttonSize(snapshot))) {
        showToast(t('undoUnavailable'));
        return;
      }
      page.buttons[keyIndex] = snapshot;
      state.selectedKey = keyIndex;
      saveProfile();
      renderAll();
      showToast(t('tileRestored'));
    }
  });
}

function clearSelectedKey() {
  removeTileWithUndo(currentPage(), state.selectedKey);
}

function addPage() {
  if (state.profile.pages.length >= 10) {
    showToast(t('maxPages'));
    return;
  }
  const index = state.profile.pages.length;
  state.profile.pages.push({ navigationId: crypto.randomUUID(), name: String(index + 1), buttons: Array(15).fill(null) });
  state.profile.activePage = index;
  state.profile.folderStack = [];
  state.selectedKey = 0;
  saveProfile();
  renderAll();
  showToast(t('pageAdded'));
}

function openPageRenameDialog(index) {
  const page = state.profile.pages[index];
  const dialog = document.querySelector('#renamePageDialog');
  const input = document.querySelector('#pageNameInput');
  if (!page || !dialog || !input) return;
  dialog.dataset.pageIndex = String(index);
  input.value = page.name || String(index + 1);
  dialog.showModal();
  input.focus();
  input.select();
}

function deletePage(index) {
  if (state.profile.pages.length <= 1) {
    showToast(t('lastPageRequired'));
    return;
  }
  const page = state.profile.pages[index];
  if (!page || !window.confirm(t('confirmDeletePage', { page: page.name || String(index + 1) }))) return;
  const lastPageIndex = state.profile.pages.length - 1;
  for (const current of state.profile.pages) {
    for (const button of current.buttons || []) {
      if (!['profile.gotoPage', 'profile.folder'].includes(button?.actionId)) continue;
      const target = Number(button.config?.pageIndex);
      if (!Number.isInteger(target)) continue;
      if (target === index) button.config.pageIndex = Math.min(index, lastPageIndex - 1);
      else if (target > index) button.config.pageIndex = target - 1;
    }
  }
  state.profile.folderStack = [];
  state.profile.pages.splice(index, 1);
  if (state.profile.activePage > index) state.profile.activePage -= 1;
  else if (state.profile.activePage === index) state.profile.activePage = Math.min(index, state.profile.pages.length - 1);
  state.selectedKey = 0;
  saveProfile();
  renderAll();
}

function createProfile(name, preset = {}) {
  const fresh = {...defaultProfile(), ...preset};
  prepareNavigationIds([fresh], state.profiles);
  fresh.name = name.trim() || fresh.name;
  state.profiles.push(fresh);
  state.activeProfileIndex = state.profiles.length - 1;
  state.profile = fresh;
  state.selectedKey = 0;
  saveProfile();
  renderAll();
  document.querySelector('#profileDialog').close();
  showToast(t('profileCreated'));
}

function duplicateProfile(index) {
  const source = state.profiles[index];
  if (!source) return;
  const base = `${source.name || t('newProfile')} ${t('profileCopySuffix')}`.slice(0, 48);
  const existingNames = new Set(state.profiles.map((profile) => String(profile.name || '').trim().toLocaleLowerCase()));
  let name = base;
  let suffix = 2;
  while (existingNames.has(name.toLocaleLowerCase())) {
    const ending = ` ${suffix++}`;
    name = `${base.slice(0, 48 - ending.length)}${ending}`;
  }
  const copy = structuredClone(source);
  prepareNavigationIds([copy], state.profiles);
  copy.name = name;
  copy.autoSwitchApplication = '';
  copy.autoSwitchEnabled = false;
  copy.activePage = 0;
  copy.folderStack = [];
  state.profiles.push(copy);
  state.activeProfileIndex = state.profiles.length - 1;
  state.profile = copy;
  state.selectedKey = 0;
  void saveProfile();
  renderAll();
  renderProfileManager();
  showToast(t('profileDuplicated'));
}

function renderProfileManager() {
  const list = document.querySelector('#profileList');
  list.replaceChildren();
  state.profiles.forEach((profile, index) => {
    const row = document.createElement('div');
    row.className = `profile-item${index === state.activeProfileIndex ? ' current' : ''}`;
    const info = document.createElement('div');
    info.className = 'profile-item-info';
    const name = document.createElement('strong');
    name.textContent = profile.name || t('newProfile');
    const pages = document.createElement('small');
    pages.textContent = t('pagesCount', { count: String(profile.pages.length) });
    const autoSwitch = document.createElement('details');
    autoSwitch.className = 'profile-auto-switch';
    const autoSwitchSummary = document.createElement('summary');
    autoSwitchSummary.textContent = t('profileAutoSwitch');
    const autoSwitchHint = document.createElement('small');
    autoSwitchHint.className = 'profile-auto-switch-hint';
    autoSwitchHint.textContent = t('profileAutoSwitchHint');
    const autoSwitchToggle = document.createElement('label');
    autoSwitchToggle.className = 'profile-auto-switch-toggle';
    const autoSwitchCheckbox = document.createElement('input');
    autoSwitchCheckbox.type = 'checkbox';
    autoSwitchCheckbox.checked = profile.autoSwitchEnabled === true;
    autoSwitchCheckbox.disabled = !profile.autoSwitchApplication;
    autoSwitchCheckbox.setAttribute('aria-label', `${t('profileAutoSwitchEnable')}: ${name.textContent}`);
    const autoSwitchToggleText = document.createElement('span');
    autoSwitchToggleText.textContent = t('profileAutoSwitchEnable');
    autoSwitchToggle.append(autoSwitchCheckbox, autoSwitchToggleText);
    const executableRow = document.createElement('div');
    executableRow.className = 'profile-auto-switch-executable';
    const executableInput = document.createElement('input');
    executableInput.className = 'text-input';
    executableInput.type = 'text';
    executableInput.readOnly = true;
    executableInput.value = profile.autoSwitchApplication || '';
    executableInput.placeholder = state.lang === 'es' ? 'Ninguna aplicación vinculada' : 'No application linked';
    executableInput.title = executableInput.value;
    executableInput.setAttribute('aria-label', t('profileAutoSwitch'));
    const chooseExecutableButton = document.createElement('button');
    chooseExecutableButton.type = 'button';
    chooseExecutableButton.className = 'mini-button';
    chooseExecutableButton.textContent = t('chooseExecutable');
    const removeExecutableButton = document.createElement('button');
    removeExecutableButton.type = 'button';
    removeExecutableButton.className = 'mini-button danger';
    removeExecutableButton.textContent = t('removeExecutable');
    removeExecutableButton.disabled = !profile.autoSwitchApplication;
    const autoSwitchButtonRow = document.createElement('div');
    autoSwitchButtonRow.className = 'profile-auto-switch-buttons';
    autoSwitchButtonRow.append(chooseExecutableButton, removeExecutableButton);
    executableRow.append(executableInput, autoSwitchButtonRow);
    autoSwitch.append(autoSwitchSummary, autoSwitchHint, autoSwitchToggle, executableRow);
    info.append(name, pages, autoSwitch);
    autoSwitchCheckbox.addEventListener('change', () => {
      const target = profile.autoSwitchApplication.toLocaleLowerCase('en-US');
      const conflict = autoSwitchCheckbox.checked && state.profiles.some((other, otherIndex) => otherIndex !== index
        && other?.autoSwitchEnabled === true && other.autoSwitchApplication?.toLocaleLowerCase('en-US') === target);
      if (conflict) {
        autoSwitchCheckbox.checked = false;
        showToast(t('profileAutoSwitchConflict'));
        return;
      }
      profile.autoSwitchEnabled = autoSwitchCheckbox.checked;
      void saveProfile();
    });
    executableInput.addEventListener('input', () => {
      const target = executableInput.value.trim();
      if (!/^(?:[a-z]:\\|\\\\)/i.test(target) || !/\.exe$/i.test(target)) {
        executableInput.value = profile.autoSwitchApplication || '';
        showToast(t('profileAutoSwitchInvalid'));
        return;
      }
      profile.autoSwitchApplication = target;
      executableInput.value = target;
      executableInput.title = target;
      autoSwitchCheckbox.disabled = false;
      removeExecutableButton.disabled = false;
      void saveProfile();
    });
    chooseExecutableButton.addEventListener('click', () => void chooseApplicationTarget(chooseExecutableButton, executableInput));
    removeExecutableButton.addEventListener('click', () => {
      profile.autoSwitchApplication = '';
      profile.autoSwitchEnabled = false;
      executableInput.value = '';
      executableInput.title = '';
      autoSwitchCheckbox.checked = false;
      autoSwitchCheckbox.disabled = true;
      removeExecutableButton.disabled = true;
      void saveProfile();
    });
    const actions = document.createElement('div');
    actions.className = 'profile-item-actions';
    const select = document.createElement('button');
    select.type = 'button';
    select.className = index === state.activeProfileIndex ? 'mini-button current-profile' : 'mini-button';
    select.textContent = t(index === state.activeProfileIndex ? 'currentProfile' : 'useProfile');
    select.disabled = index === state.activeProfileIndex;
    select.addEventListener('click', () => selectProfile(index));
    const duplicate = document.createElement('button');
    duplicate.type = 'button';
    duplicate.className = 'mini-button';
    duplicate.textContent = t('duplicateProfile');
    duplicate.addEventListener('click', () => duplicateProfile(index));
    const rename = document.createElement('button');
    rename.type = 'button';
    rename.className = 'mini-button';
    rename.textContent = t('renameProfile');
    rename.addEventListener('click', () => renameProfile(index));
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'mini-button danger';
    remove.textContent = t('deleteProfile');
    remove.disabled = state.profiles.length < 2;
    remove.addEventListener('click', () => deleteProfile(index));
    actions.append(select, duplicate, rename);
    if (profile.legacy?.originalPackage?.data) {
      const original = document.createElement('button');
      original.type = 'button';
      original.className = 'mini-button';
      original.textContent = t('exportOriginalPackage');
      original.addEventListener('click', () => exportOriginalPackage(profile));
      actions.append(original);
    }
    actions.append(remove);
    row.append(info, actions);
    list.append(row);
  });
}

function openProfileManager() {
  renderProfileManager();
  document.querySelector('#profilesDialog').showModal();
}

function selectProfile(index) {
  if (!state.profiles[index] || index === state.activeProfileIndex) return;
  state.activeProfileIndex = index;
  state.profile = state.profiles[index];
  state.selectedKey = 0;
  saveProfile();
  renderAll();
  document.querySelector('#profilesDialog').close();
}

function renameProfile(index) {
  const profile = state.profiles[index];
  if (!profile) return;
  const dialog = document.querySelector('#profileDialog');
  dialog.dataset.renameIndex = String(index);
  document.querySelector('#starTemplate').hidden = true;
  document.querySelector('#poe2Template').hidden = true;
  document.querySelector('#silverTemplate').hidden = true;
  document.querySelector('#helldiversTemplate').hidden = true;
  document.querySelector('#nmsTemplate').hidden = true;
  dialog.querySelector('h2').textContent = t('renameProfile');
  dialog.querySelector('.primary-button').textContent = t('savePageName');
  const input = document.querySelector('#profileInput');
  input.value = profile.name || '';
  dialog.showModal();
  input.focus();
  input.select();
}

function saveProfileName(index, name) {
  const profile = state.profiles[index];
  if (!profile) return;
  const trimmed = name.trim().slice(0, 48);
  if (!trimmed) return;
  profile.name = trimmed;
  if (index === state.activeProfileIndex) localizePage();
  else renderProfileNavigation();
  renderGrid();
  renderEditor();
  saveProfile();
  renderProfileManager();
  showToast(t('profileRenamed'));
}

function deleteProfile(index) {
  const profile = state.profiles[index];
  if (!profile || state.profiles.length < 2) return;
  if (!window.confirm(t('confirmDeleteProfile', { name: profile.name || t('newProfile') }))) return;
  state.profiles.splice(index, 1);
  if (index < state.activeProfileIndex) state.activeProfileIndex -= 1;
  else if (index === state.activeProfileIndex) state.activeProfileIndex = Math.min(index, state.profiles.length - 1);
  state.profile = state.profiles[state.activeProfileIndex];
  state.selectedKey = 0;
  saveProfile();
  renderAll();
  renderProfileManager();
}

function exportProfile() {
  const profile = {
    ...structuredClone(state.profile),
    preferences: { ...(state.profile.preferences || {}), theme: structuredClone(state.theme) }
  };
  const file = new Blob([JSON.stringify(profile, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${state.profile.name.replace(/[^\p{L}\p{N}-]+/gu, '_') || 'perfil'}.ssnext.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
  showToast(t('profileExported'));
}

function exportOriginalPackage(profile) {
  const encoded = profile.legacy?.originalPackage?.data;
  if (typeof encoded !== 'string') return;
  const binary = atob(encoded);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  const blob = new Blob([bytes], { type: profile.legacy.originalPackage.mediaType || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${profile.name.replace(/[^\p{L}\p{N}-]+/gu, '_') || 'perfil'}.streamDockProfile`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
  showToast(t('originalPackageExported'));
}

function exportProfilesBackup() {
  const backup = {
    format: 'org.streamstation.next.backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    activeProfileIndex: state.activeProfileIndex,
    preferences: { language: state.lang, physicalActionsEnabled: state.physicalActionsEnabled, theme: state.theme },
    profiles: structuredClone(state.profiles)
  };
  const file = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'stream-station-next.backup.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
  showToast(t('backupCreated'));
}

function normalizeImportedProfile(profile) {
  if (profile?.format !== 'org.streamstation.next.profile' || !Array.isArray(profile.pages) || profile.pages.length < 1 || profile.pages.length > 10) throw new Error('Unknown profile format: page count must be 1–10');
  profile.pages = profile.pages.map((page, index) => ({
    ...page,
    name: String(page.name || String(index + 1)).slice(0, 12),
    buttons: Array.from({ length: 15 }, (_, i) => {
      const button = page.buttons?.[i];
      return button && typeof button === 'object'
        ? { ...button, actionId: typeof button.actionId === 'string' ? button.actionId : '', title: String(button.title || '').slice(0, 40), icon: typeof button.icon === 'string' ? button.icon.slice(0, 8) : '', config: button.config && typeof button.config === 'object' ? button.config : {} }
        : null;
    })
  })).map((page) => { normalizePageButtonSizes(page); return page; });
  normalizeProfileButtonSizes(profile);
  profile.activePage = Math.min(Math.max(0, Number(profile.activePage) || 0), profile.pages.length - 1);
  profile.name = String(profile.name || 'Perfil importado').slice(0, 48);
  profile.autoSwitchApplication = typeof profile.autoSwitchApplication === 'string' && profile.autoSwitchApplication.length <= 2048 ? profile.autoSwitchApplication : '';
  profile.autoSwitchEnabled = profile.autoSwitchEnabled === true && Boolean(profile.autoSwitchApplication);
  return profile;
}

async function importProfile(file) {
  try {
    let incoming;
    if (file.name.toLowerCase().endsWith('.streamdockprofile')) {
      const response = await fetch('/api/import-streamdock-profile', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Legacy profile import failed');
      incoming = result;
    } else {
      incoming = JSON.parse(await file.text());
    }
    if (incoming?.format === 'org.streamstation.next.backup' && incoming.version === 1 && Array.isArray(incoming.profiles) && incoming.profiles.length) {
      const restored = incoming.profiles.map(normalizeImportedProfile);
      prepareNavigationIds(restored, state.profiles);
      const firstIndex = state.profiles.length;
      state.profiles.push(...restored);
      const requestedIndex = Number(incoming.activeProfileIndex);
      state.activeProfileIndex = firstIndex + (Number.isInteger(requestedIndex) ? Math.min(Math.max(requestedIndex, 0), restored.length - 1) : 0);
      if (incoming.preferences?.theme && typeof incoming.preferences.theme === 'object') {
        state.theme = normalizeTheme(incoming.preferences.theme);
        writeThemePreference();
      }
      const language = incoming.preferences?.language;
      let languagePreferenceSaveFailed = false;
      if (language === 'es' || language === 'en') {
        state.lang = language;
        languagePreferenceSaveFailed = !writeLanguagePreference(language);
      }
      if (typeof incoming.preferences?.physicalActionsEnabled === 'boolean') {
        state.physicalActionsEnabled = incoming.preferences.physicalActionsEnabled;
        languagePreferenceSaveFailed = !writePhysicalActionsPreference(state.physicalActionsEnabled) || languagePreferenceSaveFailed;
      }
      state.profile = state.profiles[state.activeProfileIndex];
      state.selectedKey = 0;
      saveProfile();
      localizePage();
      renderAll();
      showToast(t('backupImported', { count: String(restored.length) }));
      if (languagePreferenceSaveFailed) setTimeout(() => showToast(t('preferencesSaveError')), 2300);
      return;
    }
    normalizeImportedProfile(incoming);
    prepareNavigationIds([incoming], state.profiles);
    if (incoming.preferences?.theme && typeof incoming.preferences.theme === 'object') {
      state.theme = normalizeTheme(incoming.preferences.theme);
      writeThemePreference();
      applyTheme();
    }
    state.profiles.push(incoming);
    state.activeProfileIndex = state.profiles.length - 1;
    state.profile = incoming;
    state.selectedKey = 0;
    saveProfile();
    renderAll();
    const assetCount = Object.keys(incoming.legacy?.assets || {}).length;
    const missingAssetCount = incoming.legacy?.missingAssets?.length || 0;
    showToast(assetCount || missingAssetCount
      ? t('importedAssets', { found: String(assetCount), missing: String(missingAssetCount) })
      : t('profileImported'));
  } catch (error) {
    showToast(error instanceof Error && error.message ? error.message : t('importError'));
  }
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 32 * 1024) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 32 * 1024, bytes.length)));
  }
  return btoa(binary);
}

async function importStreamDockDirectory(fileList) {
  const groups = new Map();
  for (const file of fileList) {
    const parts = String(file.webkitRelativePath || file.name).replaceAll('\\', '/').split('/').filter(Boolean);
    const rootIndex = parts.findIndex((part) => part.toLowerCase().endsWith('.sdprofile'));
    if (rootIndex < 0 || rootIndex === parts.length - 1) continue;
    const rootPath = parts.slice(0, rootIndex + 1).join('/');
    const relativePath = parts.slice(rootIndex + 1).join('/');
    if (!groups.has(rootPath)) groups.set(rootPath, new Map());
    groups.get(rootPath).set(relativePath, file);
  }
  const packages = [...groups.values()].filter((files) => files.has('manifest.json'));
  if (!packages.length) {
    showToast(t('directoryImportEmpty'));
    return;
  }

  try {
    const imported = [];
    for (const [index, packageFiles] of packages.entries()) {
      showToast(t('directoryImportProgress', { done: String(index + 1), total: String(packages.length) }));
      const entries = [];
      let totalBytes = 0;
      for (const [path, file] of packageFiles) {
        totalBytes += file.size;
        if (totalBytes > 32 * 1024 * 1024) throw new Error('Un perfil supera el límite de 32 MB.');
        entries.push({ path, data: arrayBufferToBase64(await file.arrayBuffer()) });
      }
      const response = await fetch('/api/import-streamdock-directory-profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ files: entries }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'No se pudo importar una carpeta de perfil.');
      imported.push(normalizeImportedProfile(result));
    }

    const oldLength = state.profiles.length;
    const oldIndex = state.activeProfileIndex;
    const oldProfile = state.profile;
    prepareNavigationIds(imported, state.profiles);
    state.profiles.push(...imported);
    state.activeProfileIndex = oldLength;
    state.profile = state.profiles[state.activeProfileIndex];
    state.selectedKey = 0;
    try {
      await saveProfile();
    } catch (error) {
      state.profiles.splice(oldLength);
      state.activeProfileIndex = oldIndex;
      state.profile = oldProfile;
      throw error;
    }
    localizePage();
    renderAll();
    showToast(t('directoryProfilesImported', { count: String(imported.length) }));
  } catch (error) {
    showToast(error instanceof Error && error.message ? error.message : t('importError'));
  }
}

async function init() {
  setStartupProgress('startupProfileLoading', 8, 1);
  const profileHydration = hydrateProfiles();
  setStartupProgress('startupActionsLoading', 36, 2);
  try {
    const indexResponse = await fetch('/plugins/index.json', { cache: 'no-store' });
    if (!indexResponse.ok) throw new Error('Plugin index unavailable');
    const index = await indexResponse.json();
    if (index?.version !== 1 || !Array.isArray(index.manifests)) throw new Error('Unsupported plugin index');
    const manifests = await Promise.all(index.manifests.map(async (file) => {
      if (!isSafePluginManifestPath(file)) return null;
      try {
        const response = await fetch(`/plugins/${encodeURIComponent(file)}`, { cache: 'no-store' });
        if (!response.ok) return null;
        const manifest = await response.json();
        return isSupportedPluginManifest(manifest) ? manifest : null;
      } catch {
        return null;
      }
    }));
    const seenActionIds = new Set();
    state.actions = manifests.flatMap((manifest) => Array.isArray(manifest?.actions) ? manifest.actions : [])
      .map(normalizeManifestAction)
      .filter((action) => {
        if (!action || seenActionIds.has(action.id)) return false;
        seenActionIds.add(action.id);
        return true;
      });
  } catch {
    state.actions = [];
  }
  await profileHydration;
  prepareNavigationIds(state.profiles);
  setStartupProgress('startupUiPreparing', 64, 3);
  await new Promise((resolve) => requestAnimationFrame(resolve));
  renderAll();
  void syncDeviceRuntime();
  setStartupProgress('startupDeviceConnecting', 82, 4);
  // Subscribe before reading status so a host that is still starting cannot
  // connect in the gap and leave the UI stuck in demo mode.
  attachNativeEventStream();
  // Device discovery is independent of constructing the editor. Keep the
  // interface responsive while the initial status request completes.
  void refreshNativeDeviceStatus();

  document.querySelector('#settingsTopButton').addEventListener('click', () => document.querySelector('#settingsDialog').showModal());
  document.querySelectorAll('[data-inspector-tab]').forEach((tab) => {
    tab.addEventListener('click', () => setInspectorTab(tab.dataset.inspectorTab));
  });
  const updateCustomTheme = (persist) => {
    state.theme = normalizeTheme({
      preset: 'custom',
      background: document.querySelector('#themeBackground').value,
      panel: document.querySelector('#themePanel').value,
      accent: document.querySelector('#themeAccent').value,
    });
    applyTheme();
    if (persist) {
      writeThemePreference();
      void saveProfile();
    }
  };
  document.querySelector('#themeSelect').addEventListener('change', (event) => {
    state.theme = normalizeTheme({ ...state.theme, preset: event.target.value });
    applyTheme();
    localizePage();
    writeThemePreference();
    void saveProfile();
  });
  for (const selector of ['#themeBackground', '#themePanel', '#themeAccent']) {
    const input = document.querySelector(selector);
    input.addEventListener('input', () => updateCustomTheme(false));
    input.addEventListener('change', () => updateCustomTheme(true));
  }
  document.querySelector('#languageButton').addEventListener('click', () => {
    state.lang = state.lang === 'es' ? 'en' : 'es';
    const preferenceSaved = writeLanguagePreference(state.lang);
    void saveProfile();
    renderAll();
    if (!preferenceSaved) showToast(t('languagePreferenceSaveError'));
  });
  document.querySelector('#singlePageRefresh').addEventListener('change', (event) => {
    state.singlePageRefresh = event.target.checked;
    syncDeviceRuntime(true);
    try { localStorage.setItem(SINGLE_PAGE_REFRESH_KEY, String(state.singlePageRefresh)); }
    catch { showToast(t('preferencesSaveError')); }
    if (!state.singlePageRefresh && state.hidDevice?.native && !state.deckScreenSleeping && !state.deckScreenSaverActive) {
      // The device cannot report missing images. Bypass cached sends even if
      // the user switches mode while the previous transfer is still in flight.
      forceIndividualRefresh = true;
      scheduleAutomaticPageImages(false);
    }
  });
  document.querySelector('#metricsRefreshInterval').addEventListener('change', (event) => {
    const value = Number(event.target.value);
    state.metricsRefreshIntervalMs = [1000, 2000, 5000].includes(value) ? value : 1000;
    try { localStorage.setItem(METRICS_REFRESH_KEY, String(state.metricsRefreshIntervalMs)); }
    catch { showToast(t('preferencesSaveError')); }
    updateMetricPolling();
  });
  document.querySelector('#identifyDeviceButton').addEventListener('click', async () => {
    if (state.hidDevice?.native) {
      try {
        state.nativeEventSource?.close();
        state.nativeEventSource = null;
        const response = await fetch('/api/device/disconnect', { method: 'POST' });
        if (!response.ok) throw new Error('device_disconnect_failed');
        state.hidDevice = null;
        state.deviceIdentity = null;
        state.hidReportCount = 0;
        state.hidReports = [];
        state.physicalKeysDown.clear();
        document.querySelector('#deviceCard').classList.remove('verified');
        localizePage();
      } catch {
        showToast(t('disconnectError'));
      }
      return;
    }
    try {
      attachNativeEventStream();
      const response = await fetch('/api/device/connect', { method: 'POST' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'device_host_failed');
      showToast(t('deviceIdentified'));
    } catch (error) {
      showToast(error.message || t('webhidUnavailable'));
    }
  });
  document.querySelector('#copyDeviceDiagnosticsButton').addEventListener('click', async () => {
    if (!state.deviceIdentity) return;
    const { vendorId, productId, productName, collections } = state.deviceIdentity;
    const report = {
      device: productName,
      vendorId: `0x${vendorId.toString(16).padStart(4, '0')}`,
      productId: `0x${productId.toString(16).padStart(4, '0')}`,
      nativeHost: state.deviceIdentity.native === true,
      collections,
      inputReports: state.hidReports.map(({ number, reportId, bytes, decoded }) => ({ number, reportId, ...(bytes?.length ? { bytes: bytes.map((byte) => byte.toString(16).padStart(2, '0')).join(' ') } : {}), ...(decoded ? { decoded } : {}) }))
    };
    try {
      await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
      showToast(t('diagnosticsCopied'));
    } catch {
      showToast(t('diagnosticsCopyFailed'));
    }
  });
  document.querySelector('#profileManagerButton').addEventListener('click', openProfileManager);
  document.querySelector('#physicalActionsEnabled').addEventListener('change', (event) => {
    state.physicalActionsEnabled = event.target.checked;
    state.physicalKeysDown.clear();
    void syncDeviceRuntime();
    if (!writePhysicalActionsPreference(state.physicalActionsEnabled)) showToast(t('preferencesSaveError'));
    else {
      void saveProfile();
      showToast(t(state.physicalActionsEnabled ? 'physicalActionsOn' : 'physicalActionsOff'));
    }
  });
  let brightnessTimer = null;
  document.querySelector('#deviceBrightness').addEventListener('input', (event) => {
    const value = Math.trunc(Number(event.target.value));
    document.querySelector('#deviceBrightnessValue').value = `${value} %`;
    clearTimeout(brightnessTimer);
    brightnessTimer = setTimeout(async () => {
      try {
        const { response } = await requestJsonWithTimeout('/api/device/brightness', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brightness: value })
        }, localRequestTimeouts.command);
        if (!response.ok) showToast(t('deviceCommandFailed'));
      } catch { showToast(t('deviceCommandFailed')); }
    }, 180);
  });
  const applicationsDialog = document.querySelector('#installedApplicationsDialog');
  document.querySelector('#installedApplicationsClose').addEventListener('click', () => applicationsDialog.close());
  document.querySelector('#installedApplicationsCancel').addEventListener('click', () => applicationsDialog.close());
  const renamePageDialog = document.querySelector('#renamePageDialog');
  const renamePageForm = document.querySelector('#renamePageForm');
  const pageNameInput = document.querySelector('#pageNameInput');
  document.querySelector('#pageRenameClose').addEventListener('click', () => renamePageDialog.close());
  document.querySelector('#pageRenameCancel').addEventListener('click', () => renamePageDialog.close());
  renamePageForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const index = Number(renamePageDialog.dataset.pageIndex);
    const page = state.profile.pages[index];
    if (!Number.isInteger(index) || !page) {
      renamePageDialog.close();
      return;
    }
    page.name = pageNameInput.value.trim().slice(0, 12) || String(index + 1);
    saveProfile();
    renderGrid();
    renderEditor();
    setInspectorTab(state.inspectorTab);
    renamePageDialog.close();
    showToast(t('pageRenamed'));
  });
  const multiActionDialog = document.querySelector('#multiActionDialog');
  document.querySelector('#multiActionClose').addEventListener('click', () => multiActionDialog.close());
  document.querySelector('#multiActionDone').addEventListener('click', () => multiActionDialog.close());
  const builtInIconDialog = document.querySelector('#builtInIconDialog');
  document.querySelector('#builtInIconCloseButton').addEventListener('click', () => builtInIconDialog.close());
  document.querySelector('#builtInIconCancelButton').addEventListener('click', () => builtInIconDialog.close());
  document.querySelector('#builtInIconTab').addEventListener('click', () => selectBuiltInIconTab('icons'));
  document.querySelector('#tileBackgroundTab').addEventListener('click', () => selectBuiltInIconTab('background'));
  document.querySelector('#tileBackgroundType').addEventListener('change', (event) => updateBackgroundDraftType(event.target.value));
  document.querySelector('#tileBackgroundSolidColor').addEventListener('input', (event) => {
    iconPickerBackgroundDraft = { type: 'solid', color: event.target.value.toLowerCase() };
    renderTileBackgroundPreview();
  });
  document.querySelector('#tileBackgroundAngle').addEventListener('input', (event) => {
    if (iconPickerBackgroundDraft?.type !== 'linear') return;
    iconPickerBackgroundDraft.angle = Number(event.target.value);
    document.querySelector('#tileBackgroundAngleValue').value = `${event.target.value}°`;
    renderTileBackgroundPreview();
  });
  document.querySelector('#addBackgroundStopButton').addEventListener('click', () => {
    if (!Array.isArray(iconPickerBackgroundDraft?.stops) || iconPickerBackgroundDraft.stops.length >= 5) return;
    const last = iconPickerBackgroundDraft.stops.at(-1);
    iconPickerBackgroundDraft.stops.push({ color: last?.color === '#22d3ee' ? '#f472b6' : '#22d3ee', position: 100 });
    renderTileBackgroundEditor();
  });
  document.querySelector('#applyTileBackgroundButton').addEventListener('click', () => applyTileBackgroundDraft());
  document.querySelector('#removeTileBackgroundButton').addEventListener('click', () => applyTileBackgroundDraft(true));
  builtInIconDialog.addEventListener('close', () => { iconPickerTarget = null; iconPickerBackgroundDraft = null; });
  document.querySelector('#clearDeviceKeysButton').addEventListener('click', clearDeviceKeys);
  document.querySelector('#managerNewProfileButton').addEventListener('click', () => {
    document.querySelector('#profilesDialog').close();
    openNewProfileDialog();
  });
  document.querySelector('#backupProfilesButton').addEventListener('click', exportProfilesBackup);
  document.querySelector('#importStreamDockDirectoryButton').addEventListener('click', () => document.querySelector('#importStreamDockDirectoryInput').click());
  document.querySelector('#importStreamDockDirectoryInput').addEventListener('change', (event) => {
    const files = [...(event.target.files || [])];
    event.target.value = '';
    if (files.length) importStreamDockDirectory(files);
  });
  function createGameProfile(preset) {
    const input = document.querySelector('#profileInput').value.trim();
    const base = input && input !== (state.lang === 'es' ? 'Nuevo perfil' : 'New profile') ? input : preset.name;
    let name = base;
    for (let i = 2; state.profiles.some(p => p.name === name); i++) {
      const suffix = ' (' + i + ')';
      name = base.slice(0, 48 - suffix.length) + suffix;
    }
    createProfile(name, preset);
    setInspectorTab('properties');
  }
  document.querySelector('#starTemplate').addEventListener('click', () => createGameProfile(starProfile(state.lang)));
  document.querySelector('#poe2Template').addEventListener('click', () => createGameProfile(poe2Profile(state.lang)));
  document.querySelector('#silverTemplate').addEventListener('click', () => createGameProfile(silverPalaceProfile(state.lang)));
  for (const game of ['helldivers','nms']) {
    document.querySelector('#' + game + 'Template').addEventListener('click', () => createGameProfile(spaceProfile(game,state.lang)));
  }
  document.querySelector('#profileForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const dialog = document.querySelector('#profileDialog');
    const renameIndex = Number(dialog.dataset.renameIndex);
    if (Number.isInteger(renameIndex)) {
      saveProfileName(renameIndex, document.querySelector('#profileInput').value);
      dialog.close();
      delete dialog.dataset.renameIndex;
      return;
    }
    createProfile(document.querySelector('#profileInput').value);
  });
  document.querySelector('#exportButton').addEventListener('click', exportProfile);
  document.querySelector('#importButton').addEventListener('click', () => document.querySelector('#importInput').click());
  document.querySelector('#importInput').addEventListener('change', (event) => {
    const [file] = event.target.files || [];
    if (file) importProfile(file);
    event.target.value = '';
  });
  document.querySelector('#searchInput').addEventListener('input', (event) => {
    state.query = event.target.value;
    renderActions();
  });
  window.addEventListener('pagehide', () => {
    if (persistenceTimer) {
      clearTimeout(persistenceTimer);
      persistenceTimer = null;
    }
    if (persistenceWaiters.length > 0) void flushProfilePersistence();
    state.nativeEventSource?.close();
    if (state.hidDevice?.opened && !state.hidDevice.native) state.hidDevice.close().catch(() => {});
  }, { once: true });
  await finishStartupProgress();
}

function renderHidReports() {
  const output = document.querySelector('#deviceReadout');
  if (!state.hidDevice) {
    output.textContent = '';
    return;
  }
  const pressedKeys = [...state.physicalKeysDown].sort((left, right) => left - right);
  const currentStatus = t('keysPressedNow', { keys: pressedKeys.length ? pressedKeys.join(', ') : t('noKeysPressed') });
  const events = state.hidReports.map(({ number, reportId, bytes, decoded }) => {
    const raw = Array.isArray(bytes) && bytes.length ? t('reportReceived', {
      number: String(number),
      report: `0x${reportId.toString(16).padStart(2, '0')}`,
      bytes: bytes.map((value) => value.toString(16).padStart(2, '0')).join(' ')
    }) : '';
    if (!decoded) return raw;
    const eventLabel = t(decoded.pressed ? 'physicalKeyPressed' : 'physicalKeyReleased', { key: String(decoded.physicalKey) });
    return raw ? `${raw} · ${eventLabel}` : eventLabel;
  }).join('\n');
  output.textContent = `${currentStatus}\n${t('recentHidEvents')}\n${events || t('reportWaiting')}`;
}

function formatReportList(reports) {
  if (!reports.length) return '—';
  return reports.map((report) => `0x${report.reportId.toString(16).padStart(2, '0')} (${Math.ceil(report.items.reduce((sum, item) => sum + item.reportSize * item.reportCount, 0) / 8)} B)`).join(', ');
}

function formatCollectionDetails(collections) {
  return collections.map((collection, index) => {
    const page = `0x${collection.usagePage.toString(16).padStart(4, '0').toUpperCase()}`;
    const usage = `0x${collection.usage.toString(16).padStart(4, '0').toUpperCase()}`;
    return `#${index + 1} ${page}/${usage} · IN ${formatReportList(collection.inputReports)} · OUT ${formatReportList(collection.outputReports)} · FEATURE ${formatReportList(collection.featureReports)}`;
  }).join('\n');
}

init().catch((error) => {
  setStartupProgress('startupFailed', 100, 4);
  setTimeout(() => document.querySelector('#startupOverlay')?.classList.add('startup-complete'), 1800);
  console.error('Stream Station Next failed to initialize', error);
});
