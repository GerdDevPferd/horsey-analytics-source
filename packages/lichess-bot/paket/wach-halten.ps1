# Haelt Windows wach, solange der Rule-Bot laeuft. Die Energieeinstellungen bleiben unveraendert.
# Die Sperre haengt an diesem Hilfsprozess: Endet der Bot, auch durch Schliessen des Fensters, endet sie mit.
param([Parameter(Mandatory = $true)][int]$BotPid)
Add-Type -TypeDefinition @'
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
public static class Wach {
  [DllImport("kernel32.dll")] static extern uint SetThreadExecutionState(uint flags);
  const uint CONTINUOUS = 0x80000000, SYSTEM_REQUIRED = 0x00000001;
  // Sperren und Warten in einem Thread, denn die Sperre gilt nur, solange dieser lebt
  public static void Halte(int pid) {
    using (Process bot = Process.GetProcessById(pid)) {
      bool ok = SetThreadExecutionState(CONTINUOUS | SYSTEM_REQUIRED) != 0;
      Console.WriteLine(ok ? "wach" : "abgelehnt");
      if (!ok) return;
      bot.WaitForExit();
      SetThreadExecutionState(CONTINUOUS);
    }
  }
}
'@
[Wach]::Halte($BotPid)
