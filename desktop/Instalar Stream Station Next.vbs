Option Explicit

Dim shell, fileSystem, scriptFolder, sourceRoot, installRoot, installParent, programsRoot
Dim desktopPath, startMenuFolder, startMenuPath, launcher, iconPath, shellExe
Dim folderName, sourceFolder, destinationFolder, sourceFile, destinationFile
Dim link, shortcutPath, sourceIsInstall
Dim uninstallScript, uninstallShortcut

Set shell = CreateObject("WScript.Shell")
Set fileSystem = CreateObject("Scripting.FileSystemObject")
scriptFolder = fileSystem.GetParentFolderName(WScript.ScriptFullName)
sourceRoot = fileSystem.GetParentFolderName(scriptFolder)
installRoot = fileSystem.BuildPath(shell.ExpandEnvironmentStrings("%LOCALAPPDATA%"), "Programs\Stream Station Next")
installParent = fileSystem.GetParentFolderName(installRoot)
programsRoot = shell.SpecialFolders("Programs")
startMenuFolder = fileSystem.BuildPath(programsRoot, "Stream Station Next")
desktopPath = fileSystem.BuildPath(shell.SpecialFolders("Desktop"), "Stream Station Next.lnk")
startMenuPath = fileSystem.BuildPath(startMenuFolder, "Stream Station Next.lnk")
shellExe = shell.ExpandEnvironmentStrings("%SystemRoot%") & "\System32\wscript.exe"

If Not fileSystem.FileExists(fileSystem.BuildPath(sourceRoot, "server.mjs")) Then
  MsgBox "No se encontraron los archivos de Stream Station Next junto al instalador.", vbCritical, "Stream Station Next"
  WScript.Quit 1
End If

If Not fileSystem.FileExists(fileSystem.BuildPath(sourceRoot, "desktop\launch-tray.vbs")) Then
  MsgBox "No se encontró el lanzador de Stream Station Next.", vbCritical, "Stream Station Next"
  WScript.Quit 1
End If

sourceIsInstall = (LCase(fileSystem.GetAbsolutePathName(sourceRoot)) = LCase(fileSystem.GetAbsolutePathName(installRoot)))
If Not sourceIsInstall Then
  On Error Resume Next
  If Not fileSystem.FolderExists(installParent) Then fileSystem.CreateFolder installParent
  If Err.Number <> 0 Then
    MsgBox "No se pudo preparar la carpeta de programas del usuario:" & vbCrLf & installParent & vbCrLf & vbCrLf & Err.Description, vbCritical, "Stream Station Next"
    WScript.Quit 1
  End If
  If Not fileSystem.FolderExists(installRoot) Then fileSystem.CreateFolder installRoot
  If Err.Number <> 0 Then
    MsgBox "No se pudo preparar la carpeta de instalación:" & vbCrLf & installRoot & vbCrLf & vbCrLf & Err.Description, vbCritical, "Stream Station Next"
    WScript.Quit 1
  End If
  On Error GoTo 0

  For Each sourceFile In Array("index.html", "manifest.webmanifest", "server.mjs", "package.json")
    destinationFile = fileSystem.BuildPath(sourceRoot, sourceFile)
    If fileSystem.FileExists(destinationFile) Then
      On Error Resume Next
      fileSystem.CopyFile destinationFile, fileSystem.BuildPath(installRoot, sourceFile), True
      If Err.Number <> 0 Then
        MsgBox "No se pudo instalar " & sourceFile & ":" & vbCrLf & Err.Description, vbCritical, "Stream Station Next"
        WScript.Quit 1
      End If
      On Error GoTo 0
    End If
  Next

  For Each folderName In Array("ui", "device", "plugins", "server", "icons", "desktop", "profiles")
    sourceFolder = fileSystem.BuildPath(sourceRoot, folderName)
    If fileSystem.FolderExists(sourceFolder) Then
      destinationFolder = fileSystem.BuildPath(installRoot, folderName)
      On Error Resume Next
      If fileSystem.FolderExists(destinationFolder) Then fileSystem.DeleteFolder destinationFolder, True
      If Err.Number = 0 Then fileSystem.CopyFolder sourceFolder, destinationFolder, True
      If Err.Number <> 0 Then
        MsgBox "No se pudo actualizar la carpeta " & folderName & ":" & vbCrLf & Err.Description, vbCritical, "Stream Station Next"
        WScript.Quit 1
      End If
      On Error GoTo 0
    End If
  Next
End If

launcher = fileSystem.BuildPath(installRoot, "desktop\launch-tray.vbs")
uninstallScript = fileSystem.BuildPath(installRoot, "desktop\Desinstalar Stream Station Next.vbs")
iconPath = fileSystem.BuildPath(installRoot, "icons\app\app-icon.ico")
If Not fileSystem.FileExists(launcher) Then
  MsgBox "La instalación terminó sin encontrar el lanzador. Ejecuta de nuevo el instalador desde la carpeta completa del proyecto.", vbCritical, "Stream Station Next"
  WScript.Quit 1
End If
If Not fileSystem.FileExists(uninstallScript) Then
  MsgBox "No se encontró el desinstalador en la instalación. Ejecuta el instalador desde una copia completa y actualizada del proyecto.", vbCritical, "Stream Station Next"
  WScript.Quit 1
End If

On Error Resume Next
If Not fileSystem.FolderExists(startMenuFolder) Then fileSystem.CreateFolder startMenuFolder
If Err.Number <> 0 Then
  MsgBox "No se pudo crear el acceso del menú Inicio:" & vbCrLf & Err.Description, vbCritical, "Stream Station Next"
  WScript.Quit 1
End If

For Each shortcutPath In Array(desktopPath, startMenuPath)
  Set link = shell.CreateShortcut(shortcutPath)
  link.TargetPath = shellExe
  link.Arguments = Chr(34) & launcher & Chr(34)
  link.WorkingDirectory = installRoot
  link.Description = "Stream Station Next para Redragon SS-550"
  If fileSystem.FileExists(iconPath) Then link.IconLocation = iconPath & ",0"
  link.Save
  If Err.Number <> 0 Then
    MsgBox "No se pudo crear el acceso directo:" & vbCrLf & shortcutPath & vbCrLf & vbCrLf & Err.Description, vbCritical, "Stream Station Next"
    WScript.Quit 1
  End If
Next

uninstallShortcut = fileSystem.BuildPath(startMenuFolder, "Desinstalar Stream Station Next.lnk")
Set link = shell.CreateShortcut(uninstallShortcut)
link.TargetPath = shellExe
link.Arguments = Chr(34) & uninstallScript & Chr(34)
link.WorkingDirectory = installRoot
link.Description = "Desinstala Stream Station Next sin borrar perfiles ni preferencias"
If fileSystem.FileExists(iconPath) Then link.IconLocation = iconPath & ",0"
link.Save
If Err.Number <> 0 Then
  MsgBox "No se pudo crear el acceso de desinstalación:" & vbCrLf & uninstallShortcut & vbCrLf & vbCrLf & Err.Description, vbCritical, "Stream Station Next"
  WScript.Quit 1
End If
On Error GoTo 0

MsgBox "Stream Station Next quedó instalado en:" & vbCrLf & installRoot & vbCrLf & vbCrLf & _
  "Ya puedes abrirlo desde el escritorio o el menú Inicio. Tus perfiles y preferencias permanecen en la carpeta de datos del usuario.", _
  vbInformation, "Stream Station Next"

Set link = Nothing
Set fileSystem = Nothing
Set shell = Nothing
