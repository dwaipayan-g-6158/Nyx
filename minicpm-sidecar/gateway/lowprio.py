"""Lower or restore a process's Windows priority class (stdlib ctypes).

Brief jobs run whisper-server below normal and drop llama-server below
normal only while an extraction window runs, so chat stays responsive.
"""

from __future__ import annotations

import platform

BELOW_NORMAL_PRIORITY_CLASS = 0x4000
NORMAL_PRIORITY_CLASS = 0x20
_PROCESS_SET_INFORMATION = 0x0200
_PROCESS_QUERY_LIMITED_INFORMATION = 0x1000


def set_priority(pid: int, below: bool) -> bool:
    """True when the priority class was changed; False off Windows or on failure."""
    if platform.system() != "Windows" or not pid:
        return False
    try:
        import ctypes
        from ctypes import wintypes

        kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
        kernel32.OpenProcess.restype = wintypes.HANDLE
        kernel32.SetPriorityClass.argtypes = [wintypes.HANDLE, wintypes.DWORD]
        kernel32.SetPriorityClass.restype = wintypes.BOOL
        kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
        kernel32.CloseHandle.restype = wintypes.BOOL
        handle = kernel32.OpenProcess(
            _PROCESS_SET_INFORMATION | _PROCESS_QUERY_LIMITED_INFORMATION, False, int(pid)
        )
        if not handle:
            return False
        try:
            cls = BELOW_NORMAL_PRIORITY_CLASS if below else NORMAL_PRIORITY_CLASS
            return bool(kernel32.SetPriorityClass(handle, cls))
        finally:
            kernel32.CloseHandle(handle)
    except Exception:
        return False
