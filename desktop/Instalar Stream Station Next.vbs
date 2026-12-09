Option Explicit

Dim shell, fileSystem, root, launcher, iconPath, desktopPath, startMenuPath
Dim link, shortcutPath, shellExe

Set shell = CreateObject("WScript.Shell")
Set fileSystem = CreateObject("Scripting.FileSystemObject")
root = fileSystem.GetParentFolderName(WScript.ScriptFullName)
launcher = fileSystem.BuildPath(root, "launch-tray.vbs")
iconPath = fileSystem.BuildPath(fileSystem.GetParentFolderName(root), "icons\app\app-icon.ico")
shellExe = shell.ExpandEnvironmentStrings("%SystemRoot%") & "\System32\wscript.exe"

If Not fileSystem.FileExists(launcher) Then
  MsgBox "No se encontró el lanzador de Stream Station Next.", vbCritical, "Stream Station Next"
  WScript.Quit 1
End If

desktopPath = fileSystem.BuildPath(shell.SpecialFolders("Desktop"), "Stream Station Next.lnk")
startMenuPath = fileSystem.BuildPath(shell.SpecialFolders("Programs"), "Stream Station Next.lnk")

For Each shortcutPath In Array(desktopPath, startMenuPath)
  Set link = shell.CreateShortcut(shortcutPath)
  link.TargetPath = shellExe
  link.Arguments = Chr(34) & launcher & Chr(34)
  link.WorkingDirectory = root
  link.Description = "Stream Station Next para Redragon SS-550"
  If fileSystem.FileExists(iconPath) Then link.IconLocation = iconPath & ",0"
  link.Save
Next

MsgBox "Listo. Stream Station Next quedó disponible en el escritorio y en el menú Inicio.", vbInformation, "Stream Station Next"

Set link = Nothing
Set fileSystem = Nothing
Set shell = Nothing

