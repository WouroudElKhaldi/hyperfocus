' Runs start-all.ps1 with no console window. Pass "open" (the Desktop shortcut) to restart the app on the newest code
' and open the website in the browser.
Set sh = CreateObject("WScript.Shell")
root = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
extra = ""
If WScript.Arguments.Count > 0 Then
  If LCase(WScript.Arguments(0)) = "open" Then extra = " -Open -Restart"
End If
sh.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & root & "\start-all.ps1""" & extra, 0, False
