# Ventanas visibles de AIUsage en JSON: título, rectángulo (px físicos), si están
# siempre visibles, preferencia de esquinas DWM y estado del acento (4 = acrílico).
Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices; using System.Collections.Generic;
public class AiUsageWindows {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int s);
  [DllImport("user32.dll")] static extern int GetWindowCompositionAttribute(IntPtr h, ref WCAD d);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] struct ACCENT { public int State, Flags, Gradient, Anim; }
  [StructLayout(LayoutKind.Sequential)] struct WCAD { public int Attrib; public IntPtr Data; public int Size; }
  static int Accent(IntPtr h) {
    int size = Marshal.SizeOf(typeof(ACCENT)); IntPtr p = Marshal.AllocHGlobal(size);
    try { Marshal.StructureToPtr(new ACCENT(), p, false);
          var d = new WCAD { Attrib = 19, Data = p, Size = size };
          if (GetWindowCompositionAttribute(h, ref d) == 0) return -1;
          return ((ACCENT)Marshal.PtrToStructure(p, typeof(ACCENT))).State; } finally { Marshal.FreeHGlobal(p); } }
  public static List<string> List(uint pid) {
    var res = new List<string>();
    EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); var sb = new StringBuilder(256); GetWindowText(h, sb, 256);
      var title = sb.ToString();
      if (p == pid && IsWindowVisible(h) && title.Length > 0 && !title.StartsWith("dev.ferox")) {
        RECT r; GetWindowRect(h, out r); int corner; DwmGetWindowAttribute(h, 33, out corner, 4);
        res.Add(String.Format("{{\"title\":\"{0}\",\"x\":{1},\"y\":{2},\"w\":{3},\"h\":{4},\"topmost\":{5},\"corner\":{6},\"accent\":{7}}}",
          title.Replace("\"", ""), r.L, r.T, r.R - r.L, r.B - r.T, ((GetWindowLong(h, -20) & 8) != 0).ToString().ToLower(), corner, Accent(h))); }
      return true; }, IntPtr.Zero);
    return res; }
}
"@
[AiUsageWindows]::SetProcessDPIAware() | Out-Null
$p = Get-Process AIUsage -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $p) { "[]"; exit }
"[" + ([AiUsageWindows]::List([uint32]$p.Id) -join ",") + "]"
