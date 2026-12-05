import { spawn } from 'node:child_process';
import path from 'node:path';

// A shell may exit before its server, and a server may exit before its helpers.
// A PID walk (even taskkill /T) cannot recover those descendants safely. Put
// the supervisor itself in a private kill-on-close job *before* starting any
// configured code. Only the supervisor holds the unnamed, non-inheritable job
// handle; terminating that ChildProcess closes it even during startup.
const supervisor = `
$ErrorActionPreference = 'Stop'
Add-Type -Name Job -Namespace Studio -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("kernel32.dll", SetLastError=true)]
static extern IntPtr CreateJobObject(IntPtr sa, string name);
[System.Runtime.InteropServices.DllImport("kernel32.dll", SetLastError=true)]
static extern bool SetInformationJobObject(IntPtr job,int cls,IntPtr data,int size);
[System.Runtime.InteropServices.DllImport("kernel32.dll", SetLastError=true)]
static extern bool AssignProcessToJobObject(IntPtr job,IntPtr process);
public static void Enter() {
    IntPtr job = CreateJobObject(IntPtr.Zero,null);
    // JOBOBJECT_EXTENDED_LIMIT_INFORMATION: two LARGE_INTEGERs then LimitFlags.
    int size = IntPtr.Size == 8 ? 144 : 112;
    IntPtr data = System.Runtime.InteropServices.Marshal.AllocHGlobal(size);
    try {
        System.Runtime.InteropServices.Marshal.Copy(new byte[size],0,data,size);
        System.Runtime.InteropServices.Marshal.WriteInt32(data,16,0x2000);
        if (job == IntPtr.Zero || !SetInformationJobObject(job,9,data,size) ||
            !AssignProcessToJobObject(job,System.Diagnostics.Process.GetCurrentProcess().Handle))
            throw new System.ComponentModel.Win32Exception();
    } finally { System.Runtime.InteropServices.Marshal.FreeHGlobal(data); }
}
'@
[Studio.Job]::Enter()
$spec = ConvertFrom-Json $env:STUDIO_MCP_LAUNCH
Remove-Item Env:STUDIO_MCP_LAUNCH
$exe = (Get-Command -Name ([Management.Automation.WildcardPattern]::Escape($spec.command)) -CommandType Application | Select-Object -First 1).Source
$info = New-Object Diagnostics.ProcessStartInfo
$info.UseShellExecute = $false
if ([IO.Path]::GetExtension($exe) -in '.cmd','.bat') {
    if ($exe -match '[%"!^&|<>\r\n]' -or $spec.batchUnsafe) { throw 'Unsupported batch arguments' }
    $info.FileName = [IO.Path]::Combine([Environment]::SystemDirectory,'cmd.exe')
    $info.Arguments = '/d /v:off /s /c ""' + $exe + '" ' + $spec.batchArgs + '"'
} else {
    $info.FileName = $exe
    $info.Arguments = $spec.args
}
$p = [Diagnostics.Process]::Start($info)
$p.WaitForExit()
exit $p.ExitCode
`;
const encoded = Buffer.from(supervisor, 'utf16le').toString('base64');
// CommandLineToArgvW / CRT quoting, including trailing backslashes.
const quote = (arg: string) => '"' + arg.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1') + '"';

export function spawnMcpStdio(command: string, argv: string[]) {
  if (process.platform !== 'win32') return spawn(command, argv, {stdio: 'pipe'});
  const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe');
  const spec = {command, args: argv.map(quote).join(' '), batchArgs: argv.map(a => '"' + a + '"').join(' '),
    batchUnsafe: argv.some(a => /[%"!^&|<>\r\n]/.test(a))};
  return spawn(exe, ['-NoLogo','-NoProfile','-NonInteractive','-EncodedCommand',encoded], {
    windowsHide: true, stdio: 'pipe', env: {...process.env, STUDIO_MCP_LAUNCH: JSON.stringify(spec)},
  });
}
