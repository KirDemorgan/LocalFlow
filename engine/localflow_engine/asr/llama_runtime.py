"""Acquisition and lifecycle of the llama-server binary (llama.cpp).

The CUDA build is downloaded for every machine: ggml loads backend DLLs
dynamically, so without an NVIDIA driver ggml-cuda fails to load and the
server silently runs on CPU. cublas/cudart DLLs are not bundled — they come
from the nvidia-* pip packages (see config.enable_cuda_dlls), which saves
a ~390 MB cudart zip per user.
"""

from __future__ import annotations

import atexit
import ctypes
import logging
import os
import subprocess
import sys
import urllib.request
import zipfile
from pathlib import Path

from ..config import app_data_dir

log = logging.getLogger("localflow.engine")

LLAMA_CPP_BUILD = "b9596"
_ZIP_URL = ("https://github.com/ggml-org/llama.cpp/releases/download/"
            f"{LLAMA_CPP_BUILD}/llama-{LLAMA_CPP_BUILD}-bin-win-cuda-12.4-x64.zip")
_SERVER_FILES = ("llama-server.exe", "llama-server-impl.dll", "llama-common.dll",
                 "llama.dll", "mtmd.dll", "libomp140.x86_64.dll")


def runtime_dir() -> Path:
    return app_data_dir() / "runtime" / f"llamacpp-{LLAMA_CPP_BUILD}"


def server_exe() -> Path | None:
    override = os.environ.get("LOCALFLOW_LLAMA_SERVER")
    if override:
        return Path(override)
    exe = runtime_dir() / "llama-server.exe"
    return exe if exe.exists() else None


def ensure_server() -> Path:
    exe = server_exe()
    if exe is not None:
        return exe
    if sys.platform != "win32":
        raise RuntimeError("llama-server runtime download is Windows-only for now")

    target = runtime_dir()
    target.mkdir(parents=True, exist_ok=True)
    zip_path = target / "llama.zip"
    log.info("downloading llama.cpp runtime %s", LLAMA_CPP_BUILD)
    urllib.request.urlretrieve(_ZIP_URL, zip_path)
    with zipfile.ZipFile(zip_path) as z:
        for info in z.infolist():
            name = Path(info.filename).name
            if name in _SERVER_FILES or (name.startswith("ggml") and name.endswith(".dll")):
                info.filename = name
                z.extract(info, target)
    zip_path.unlink()
    exe = target / "llama-server.exe"
    if not exe.exists():
        raise RuntimeError("llama-server.exe missing after runtime download")
    return exe


def spawn_server(args: list[str], log_path: Path) -> subprocess.Popen:
    """Starts llama-server attached to a kill-on-close Job object so it cannot
    outlive the engine process (the Electron app kills only the sidecar pid)."""
    creationflags = 0
    if sys.platform == "win32":
        creationflags = subprocess.CREATE_NO_WINDOW
    log_file = open(log_path, "wb")
    proc = subprocess.Popen(args, stdout=log_file, stderr=log_file,
                            creationflags=creationflags)
    if sys.platform == "win32":
        _assign_to_job(proc)
    atexit.register(_terminate, proc)
    return proc


def _terminate(proc: subprocess.Popen) -> None:
    if proc.poll() is None:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()


_job_handle = None


def _assign_to_job(proc: subprocess.Popen) -> None:
    global _job_handle
    kernel32 = ctypes.windll.kernel32

    class JobLimitInfo(ctypes.Structure):
        _fields_ = [("PerProcessUserTimeLimit", ctypes.c_int64),
                    ("PerJobUserTimeLimit", ctypes.c_int64),
                    ("LimitFlags", ctypes.c_uint32),
                    ("MinimumWorkingSetSize", ctypes.c_size_t),
                    ("MaximumWorkingSetSize", ctypes.c_size_t),
                    ("ActiveProcessLimit", ctypes.c_uint32),
                    ("Affinity", ctypes.c_size_t),
                    ("PriorityClass", ctypes.c_uint32),
                    ("SchedulingClass", ctypes.c_uint32)]

    class JobExtendedLimitInfo(ctypes.Structure):
        _fields_ = [("BasicLimitInformation", JobLimitInfo),
                    ("IoInfo", ctypes.c_byte * 48),
                    ("ProcessMemoryLimit", ctypes.c_size_t),
                    ("JobMemoryLimit", ctypes.c_size_t),
                    ("PeakProcessMemoryUsed", ctypes.c_size_t),
                    ("PeakJobMemoryUsed", ctypes.c_size_t)]

    JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x2000
    JobObjectExtendedLimitInformation = 9

    if _job_handle is None:
        _job_handle = kernel32.CreateJobObjectW(None, None)
        info = JobExtendedLimitInfo()
        info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        kernel32.SetInformationJobObject(_job_handle,
                                         JobObjectExtendedLimitInformation,
                                         ctypes.byref(info), ctypes.sizeof(info))
    perm = 0x1F001F  # PROCESS_ALL_ACCESS
    proc_handle = kernel32.OpenProcess(perm, False, proc.pid)
    if proc_handle:
        kernel32.AssignProcessToJobObject(_job_handle, proc_handle)
        kernel32.CloseHandle(proc_handle)
