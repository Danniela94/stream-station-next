Option Explicit

Dim shell, fileSystem, localAppData, expectedRoot, installRoot
Dim desktopShortcut, startupShortcut, startupDirectory, startMenuPrograms, startMenuFolder, startShortcut, uninstallShortcut
Dim response, commandLine, commandShell

Set shell = CreateObject("WScript.Shell")
Set fileSystem = CreateObject("Scripting.FileSystemObject")
localAppData = shell.ExpandEnvironmentStrings("%LOCALAPPDATA%")

If Len(localAppData) = 0 Or InStr(localAppData, "%LOCALAPPDATA%") > 0 Then
  MsgBox "No se pudo determinar la carpeta de datos del usuario. No se eliminó ningún archivo.", vbCritical, "Stream Station Next"
  WScript.Quit 1
End If

expectedRoot = fileSystem.BuildPath(localAppData, "Programs\Stream Station Next")
installRoot = fileSystem.GetParentFolderName(fileSystem.GetParentFolderName(WScript.ScriptFullName))

If LCase(fileSystem.GetAbsolutePathName(installRoot)) <> LCase(fileSystem.GetAbsolutePathName(expectedRoot)) Then
  MsgBox "La ruta de instalación no coincide con la ubicación esperada. No se eliminó ningún archivo." & vbCrLf & vbCrLf & _
    "Ruta detectada: " & installRoot, vbCritical, "Stream Station Next"
  WScript.Quit 1
End If

If Not fileSystem.FolderExists(expectedRoot) Then
  MsgBox "No se encontró la instalación de Stream Station Next. No se eliminó ningún archivo.", vbExclamation, "Stream Station Next"
  WScript.Quit 1
End If

response = MsgBox("Cierra Stream Station Next desde su menú de bandeja antes de continuar." & vbCrLf & vbCrLf & _
  "Se eliminarán la aplicación instalada y sus accesos directos. Se conservarán tus perfiles, preferencias, imágenes y registros en:" & vbCrLf & _
  fileSystem.BuildPath(localAppData, "Stream Station Next"), vbQuestion + vbYesNo + vbDefaultButton2, "Desinstalar Stream Station Next")
If response <> vbYes Then WScript.Quit 0

desktopShortcut = fileSystem.BuildPath(shell.SpecialFolders("Desktop"), "Stream Station Next.lnk")
startupDirectory = fileSystem.BuildPath(shell.ExpandEnvironmentStrings("%APPDATA%"), "Microsoft\Windows\Start Menu\Programs\Startup")
startupShortcut = fileSystem.BuildPath(startupDirectory, "Stream Station Next.lnk")
startMenuPrograms = shell.SpecialFolders("Programs")
startMenuFolder = fileSystem.BuildPath(startMenuPrograms, "Stream Station Next")
startShortcut = fileSystem.BuildPath(startMenuFolder, "Stream Station Next.lnk")
uninstallShortcut = fileSystem.BuildPath(startMenuFolder, "Desinstalar Stream Station Next.lnk")

On Error Resume Next
If fileSystem.FileExists(desktopShortcut) Then fileSystem.DeleteFile desktopShortcut, True
If Err.Number <> 0 Then
  MsgBox "No se pudo quitar el acceso del escritorio. La aplicación sigue instalada." & vbCrLf & vbCrLf & Err.Description, vbCritical, "Stream Station Next"
  WScript.Quit 1
End If
If fileSystem.FileExists(startupShortcut) Then fileSystem.DeleteFile startupShortcut, True
If Err.Number <> 0 Then
  MsgBox "No se pudo quitar el inicio automático. La aplicación sigue instalada." & vbCrLf & vbCrLf & Err.Description, vbCritical, "Stream Station Next"
  WScript.Quit 1
End If
If fileSystem.FileExists(startShortcut) Then fileSystem.DeleteFile startShortcut, True
If Err.Number <> 0 Then
  MsgBox "No se pudo quitar el acceso del menú Inicio. La aplicación sigue instalada." & vbCrLf & vbCrLf & Err.Description, vbCritical, "Stream Station Next"
  WScript.Quit 1
End If
If fileSystem.FileExists(uninstallShortcut) Then fileSystem.DeleteFile uninstallShortcut, True
If Err.Number <> 0 Then
  MsgBox "No se pudo quitar el acceso de desinstalación. La aplicación sigue instalada." & vbCrLf & vbCrLf & Err.Description, vbCritical, "Stream Station Next"
  WScript.Quit 1
End If
If fileSystem.FolderExists(startMenuFolder) Then
  If fileSystem.GetFolder(startMenuFolder).Files.Count = 0 And fileSystem.GetFolder(startMenuFolder).SubFolders.Count = 0 Then
    fileSystem.DeleteFolder startMenuFolder, True
  End If
End If
If Err.Number <> 0 Then
  MsgBox "No se pudieron quitar todos los accesos directos. No se inició la eliminación de la aplicación." & vbCrLf & vbCrLf & Err.Description, vbCritical, "Stream Station Next"
  WScript.Quit 1
End If
On Error GoTo 0

' Remove the install tree only after this script exits, because it is running from inside that tree.
commandShell = fileSystem.BuildPath(shell.ExpandEnvironmentStrings("%SystemRoot%"), "System32\cmd.exe")
commandLine = Chr(34) & commandShell & Chr(34) & " /d /c timeout /t 2 /nobreak >nul & rmdir /s /q " & Chr(34) & expectedRoot & Chr(34)
On Error Resume Next
shell.Run commandLine, 0, False
If Err.Number <> 0 Then
  MsgBox "No se pudo programar la eliminación de la aplicación:" & vbCrLf & Err.Description & vbCrLf & vbCrLf & _
    "Los perfiles y preferencias siguen intactos.", vbCritical, "Stream Station Next"
  WScript.Quit 1
End If
On Error GoTo 0

MsgBox "La aplicación se está desinstalando. Los perfiles, preferencias, imágenes y registros se conservarán en:" & vbCrLf & _
  fileSystem.BuildPath(localAppData, "Stream Station Next"), vbInformation, "Stream Station Next"

Set fileSystem = Nothing
Set shell = Nothing
