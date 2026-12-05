
import sys
import os
import time
import threading
import webbrowser
from pathlib import Path

from file_open_ipc import FileOpenCoordinator

# Claim the single-instance endpoint before importing app.py, which initializes
# hardware and manager threads. Secondary launches forward their paths and exit.
file_open_coordinator = FileOpenCoordinator()
try:
    is_primary_instance = file_open_coordinator.start_or_forward()
except Exception as error:
    message = f"DMX-ShowControl could not forward the opened file to the running application.\n\n{error}"
    try:
        import ctypes
        ctypes.windll.user32.MessageBoxW(None, message, "DMX-ShowControl", 0x10)
    except Exception:
        print(message, file=sys.stderr)
    raise SystemExit(1)

if not is_primary_instance:
    raise SystemExit(0)

# --------------------------------------------------
# Logging and standard stream initialization
# --------------------------------------------------
"""# --> remove " for PyInstaller exe
if getattr(sys, "frozen", False):
    BASE_DIR = Path(sys.executable).resolve().parent
else:
    BASE_DIR = Path(__file__).resolve().parent

LOG_FILE = BASE_DIR / "startup.log"

_log = open(LOG_FILE, "w", encoding="utf-8", buffering=1)

# Redirect all standard output
sys.stdout = _log
sys.stderr = _log

# Prevent input() from accessing a missing console
if sys.stdin is None:
    sys.stdin = open(os.devnull, "r")#----
"""
print("MAIN START")

# --------------------------------------------------
# Project imports
# --------------------------------------------------

print("Importing project modules...")

import webview

# Initialize project selection before importing data managers.
from project_manager import project_manager

from dmx_manager import DMXManager
from reference_checker import ReferenceChecker
from sequence_manager import SequenceManager

from app import (
    app,
    socketio,
    serial,
    midi_manager,
    trigger_manager,
    scene_manager,
    sequence_manager,
    dmx_manager,
    fade_engine,
    fade_manager,
    trigger_engine,
    strobe_manager,
    external_application_manager
)

import secrets
app.config["FILE_OPEN_COORDINATOR"] = file_open_coordinator
app.config["FILE_OPEN_TOKEN"] = secrets.token_urlsafe(32)

from settings import settings

print("All modules imported successfully.")


checker = ReferenceChecker(
    scene_manager,
    sequence_manager,
    trigger_manager,
    fade_manager,
    strobe_manager
)

print("connecting to Arduino...")

WINDOW_TITLE = "DMX ShowControl"

WINDOW_WIDTH = 1460
WINDOW_HEIGHT = 720

if serial.connect():
    print("Arduino connected")
else:
    print("Arduino not connected")



class API:

    def open_browser(self, url):

        webbrowser.open_new_tab(url)

        return True



def serial_watchdog():

    while True:

        serial.update()

        time.sleep(1)

external_application_manager.start_all()

threading.Thread(
    target=serial_watchdog,
    daemon=True
).start()

    
def run_flask():

    socketio.run(
        app,
        host=settings.host,
        port=settings.port,
        debug=False,
        allow_unsafe_werkzeug=True
    )


server_thread = threading.Thread(
    target=run_flask,
    daemon=True
)

server_thread.start()


# Kurz warten, damit Flask den Port öffnen kann
time.sleep(1)

api = API()

webview.create_window(
    WINDOW_TITLE,
    f"http://127.0.0.1:{settings.port}",
    width=WINDOW_WIDTH,
    height=WINDOW_HEIGHT,
    js_api=api
)


try:
    """if settings.midi_input_port: #midi-start
        midi_manager.connect(
                settings.midi_input_port or ""
            )"""
    webview.start()

finally:

    print("DMX-ShowControl is shutting down...")
    external_application_manager.stop_all()
    file_open_coordinator.close()

#os._exit(0)
