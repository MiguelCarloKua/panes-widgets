# Moves the real mouse. Each step is "drag x y x2 y2", "click x y" or "over x y", in real pixels, split by semicolons.
param($steps)
Add-Type 'using System; using System.Runtime.InteropServices; public class M { [DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f,int x,int y,uint d,UIntPtr e); [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(long p); [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr w,uint m,IntPtr a,IntPtr b); [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr w, out uint p); }'
[M]::SetProcessDPIAware() | Out-Null
function To($x,$y){ [M]::SetCursorPos($x,$y) | Out-Null; [M]::mouse_event(1,0,0,0,[UIntPtr]::Zero) }
foreach($s in $steps.Split(';')){ $a=$s.Trim().Split(' '); $x=[int]$a[1]; $y=[int]$a[2]
 To ($x-4) ($y-4); Start-Sleep -m 200; To $x $y; Start-Sleep -m 350
 $w=[M]::WindowFromPoint(([long]$y -shl 32) -bor $x); $o=0; [M]::GetWindowThreadProcessId($w,[ref]$o) | Out-Null
 "$s on $((Get-Process -Id $o).ProcessName) part $([M]::SendMessage($w,0x84,[IntPtr]::Zero,[IntPtr](($y -shl 16) -bor $x)))"
 if($a[0] -eq 'over'){ continue }
 [M]::mouse_event(2,0,0,0,[UIntPtr]::Zero); Start-Sleep -m 120
 if($a[0] -eq 'drag'){ $u=[int]$a[3]; $v=[int]$a[4]; for($i=1;$i -le 14;$i++){ To ([int]($x+($u-$x)*$i/14)) ([int]($y+($v-$y)*$i/14)); Start-Sleep -m 35 }; Start-Sleep -m 150 }
 [M]::mouse_event(4,0,0,0,[UIntPtr]::Zero); Start-Sleep -m 450 }
