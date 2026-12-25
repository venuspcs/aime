// AIME for Windows: AIME.exe. windows/build-win.py replaces @AIME_VERSION@ with package.json before compiling. A tiny windowed (no console) starter for app\windows\aime-launcher.mjs.
// Build on Windows (no admin, .NET Framework 4.x is part of Windows 10/11):
//   C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe /nologo /optimize+ /target:winexe /platform:x64
//     /win32icon:AIME.ico /r:System.Windows.Forms.dll /out:AIME.exe AIMELauncher.cs
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;

[assembly: AssemblyTitle("AIME")]
[assembly: AssemblyDescription("AIME, the offline AI super-agent")]
[assembly: AssemblyProduct("AIME")]
[assembly: AssemblyCompany("VeteranPrepper")]
[assembly: AssemblyCopyright("GPL-3.0-or-later")]
[assembly: AssemblyVersion("@AIME_VERSION@.0")]
[assembly: AssemblyFileVersion("@AIME_VERSION@.0")]

static class AIMELauncher
{
    [STAThread]
    static int Main(string[] args)
    {
        string dir = AppDomain.CurrentDomain.BaseDirectory;
        string app = Path.Combine(dir, "app");
        string node = Path.Combine(app, "node", "node.exe");
        string script = Path.Combine(app, "windows", "aime-launcher.mjs");
        if (!File.Exists(node) || !File.Exists(script))
        {
            MessageBox.Show("AIME is not installed completely. Run Install-AIME.cmd again.", "AIME", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 2;
        }
        // Only one fixed option is passed on; nothing from the command line reaches node.
        bool stop = args.Length == 1 && args[0] == "--stop";
        ProcessStartInfo psi = new ProcessStartInfo(node, "\"" + script + "\"" + (stop ? " --stop" : ""));
        psi.UseShellExecute = false;
        psi.CreateNoWindow = true;
        psi.RedirectStandardOutput = true;
        psi.WorkingDirectory = app;
        psi.EnvironmentVariables["NoDefaultCurrentDirectoryInExePath"] = "1";
        Process p;
        try { p = Process.Start(psi); }
        catch (Exception e)
        {
            MessageBox.Show("AIME could not start: " + e.Message, "AIME", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
        string line = p.StandardOutput.ReadLine();
        if (stop) return 0;
        if (line == null)
        {
            MessageBox.Show("AIME stopped unexpectedly. Details are in %LOCALAPPDATA%\\AIME\\runtime\\launcher.log", "AIME", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
        if (line.StartsWith("ERROR "))
        {
            MessageBox.Show(line.Substring(6), "AIME", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
        return 0;
    }
}
