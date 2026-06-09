Add-Type @'
using System;
using System.Runtime.InteropServices;

public class Session {
    [DllImport("wtsapi32.dll")]
    public static extern bool WTSDisconnectSession(IntPtr hServer, int sessionId, bool bWait);
    
    [DllImport("kernel32.dll")]
    public static extern IntPtr GetCurrentProcess();
    
    [DllImport("kernel32.dll")]
    public static extern int GetCurrentProcessId();
    
    [DllImport("wtsapi32.dll")]
    public static extern bool WTSQuerySessionInformation(IntPtr hServer, int sessionId, int WTSInfoClass, out IntPtr ppBuffer, out int pBytesReturned);
    
    [DllImport("wtsapi32.dll")]
    public static extern void WTSFreeMemory(IntPtr pMemory);
    
    public static void Disconnect() {
        WTSDisconnectSession(IntPtr.Zero, -1, false);
    }
}
'@

Write-Host "远程桌面会话保持活动状态..."
Write-Host "此窗口将保持打开，确保 GUI 会话不会被锁定。"
Write-Host "关闭此窗口将断开会话。"
Write-Host ""
Write-Host "按 Ctrl+C 或关闭窗口退出..."

try {
    while ($true) {
        Start-Sleep -Seconds 60
        Write-Host "$(Get-Date -Format 'HH:mm:ss') - 会话保持活动"
    }
} finally {
    [Session]::Disconnect()
    Write-Host "会话已断开"
}
