"""Single-instance handoff for files opened through Windows file associations."""

import getpass
import hashlib
import os
import queue
import sys
import threading
import time
from multiprocessing.connection import Client, Listener
from pathlib import Path


class FileOpenCoordinator:
    def __init__(self, argv=None):
        self.pending = queue.Queue()
        self.listener = None
        self._stop = threading.Event()
        self._initial_paths = list(argv if argv is not None else sys.argv[1:])
        identity = f"{Path(__file__).resolve().parent}|{getpass.getuser()}".casefold()
        suffix = hashlib.sha256(identity.encode("utf-8")).hexdigest()[:24]
        self.address = rf"\\.\pipe\DMXShowControl-{suffix}" if os.name == "nt" else ("127.0.0.1", 30000 + int(suffix[:4], 16) % 20000)
        self.authkey = hashlib.sha256((identity + "|file-open-v1").encode("utf-8")).digest()

    def start_or_forward(self):
        try:
            self.listener = Listener(self.address, family="AF_PIPE" if os.name == "nt" else "AF_INET", authkey=self.authkey)
        except OSError:
            # The primary may still be creating its pipe; retry briefly before failing closed.
            for _ in range(10):
                try:
                    connection = Client(self.address, family="AF_PIPE" if os.name == "nt" else "AF_INET", authkey=self.authkey)
                    connection.send(self._initial_paths)
                    accepted = connection.recv()
                    connection.close()
                    if accepted:
                        return False
                except (OSError, EOFError):
                    time.sleep(0.2)
            raise RuntimeError("Another DMX-ShowControl instance is starting, but the file could not be forwarded.")

        self.pending.put(self._initial_paths)
        threading.Thread(target=self._accept_loop, name="file-open-ipc", daemon=True).start()
        return True

    def _accept_loop(self):
        while not self._stop.is_set():
            try:
                connection = self.listener.accept()
            except (OSError, EOFError):
                return
            try:
                paths = connection.recv()
                if isinstance(paths, list) and all(isinstance(path, str) for path in paths):
                    self.pending.put(paths)
                    connection.send(True)
                else:
                    connection.send(False)
            except (OSError, EOFError):
                pass
            finally:
                connection.close()

    def take_pending(self):
        paths = []
        while True:
            try:
                paths.extend(self.pending.get_nowait())
            except queue.Empty:
                return paths

    def close(self):
        self._stop.set()
        if self.listener is not None:
            self.listener.close()
