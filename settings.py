import json
import os
from copy import deepcopy
from pathlib import Path
from project_manager import project_manager


SETTINGS_FILE = str(Path(__file__).resolve().parent / "data" / "settings.json")

VERSION = 1

DEFAULT_SETTINGS = {

    "app-version": "2026.1.4",
    "network_mode": "lan",
    "port": 5000,
    "refresh_rate": 50,
    "create_qr": True,
    "mode": "edit",
    "timing-global-record": "r",
    "timing-global-sim": "mediaplaypause",
    "timing-live": "f3",
    "timing-mode": "live",    
    "external_applications": [],
    "midi_input_port": "",
    "midi_input_port": "",
    "midi_note_name_highest": "G8",
    "midi_note_name_lowest": "C-2",
    "midi_note_number_highest": None,
    "midi_note_number_lowest": None,
    "midi_calibration_saved": False,
}


FILE_TYPES = (
    ("DMX Show", "*.dmxshow"),
    ("DMX Settings", "*.dmxsettings"),
    ("DMX Scene", "*.dmxscene"),
    ("DMX Sequence", "*.dmxseq"),
    ("DMX Device", "*.dmxdevice"),
    ("DMX Trigger", "*.dmxtrigger")
)



class SettingsManager:


    def __init__(self):

        self.file = str(project_manager.data_path("settings.json"))
        self.settings = DEFAULT_SETTINGS.copy()
        self.load()

    def set_project_directory(self, data_directory):
        """Load application settings stored with the selected project."""
        self.file = str(Path(data_directory) / "settings.json")
        self.load()



    def load(self):

        if not os.path.exists(self.file):

            self.save()
            return


        try:

            with open(
                self.file,
                "r",
                encoding="utf-8"
            ) as f:
                content = json.load(f)
        
        
        except (json.JSONDecodeError, FileNotFoundError):
        
            print(
                "settings.json is invalid or empty - creating a new file"
            )

            content = []

            self.save()

            return

        



        # Check whether this is a valid settings file.

        if content.get("type") != "settings":

            print("⚠️ Invalid settings file")
            return



        self.settings = DEFAULT_SETTINGS.copy()

        self.settings.update(
            content.get("data", {})
        )



    def save(self):

        content = {

            "type": "settings",
            "version": 1,
            "data": self.settings

        }


        with open(
            self.file,
            "w",
            encoding="utf-8"
        ) as f:

            json.dump(
                content,
                f,
                indent=4
            )

    def validate(self, values):
        if not isinstance(values, dict):
            raise ValueError("Settings data must be an object.")

        updated = deepcopy(DEFAULT_SETTINGS)
        updated.update(values)

        if updated.get("network_mode") not in ("local", "lan"):
            raise ValueError("Network mode must be 'local' or 'lan'.")
        if isinstance(updated.get("port"), bool) or not isinstance(updated.get("port"), int) or not 1 <= updated["port"] <= 65535:
            raise ValueError("Port must be an integer between 1 and 65535.")
        if isinstance(updated.get("refresh_rate"), bool) or not isinstance(updated.get("refresh_rate"), int) or not 20 <= updated["refresh_rate"] <= 1000:
            raise ValueError("Refresh rate must be an integer between 20 and 1000.")
        if not isinstance(updated.get("create_qr"), bool):
            raise ValueError("QR code setting must be true or false.")
        if updated.get("mode") not in ("edit", "show"):
            raise ValueError("Mode must be 'edit' or 'show'.")
        if not isinstance(updated.get("external_applications"), list):
            raise ValueError("External applications must be a list.")
        if any(not isinstance(item, dict) for item in updated["external_applications"]):
            raise ValueError("Each external application setting must be an object.")
        if not isinstance(updated.get("midi_input_port"), str):
            raise ValueError("MIDI input port must be a string.")

        return updated

    def replace(self, values):
        updated = self.validate(values)
        self.settings = updated
        self.save()
        return deepcopy(self.settings)

    def reset(self):
        self.settings = deepcopy(DEFAULT_SETTINGS)
        self.save()
        return deepcopy(self.settings)



    def get(self,key):

        return self.settings.get(key)



    def set(self,key,value):

        self.settings[key] = value



    @property
    def host(self):

        if self.settings["network_mode"] == "lan":

            return "0.0.0.0"

        return "127.0.0.1"



    @property
    def port(self):

        return self.settings["port"]


    @property
    def midi_input_port(self):

        return self.settings["midi_input_port"]



    @property
    def create_qr(self):

        return self.settings["create_qr"]



    @property
    def refresh_rate(self):

        return self.settings["refresh_rate"]



    @property
    def network_mode(self):

        return self.settings["network_mode"]

    @property
    def mode(self):

        return self.settings["mode"]
    
    def get_timing(self, key):
        return self.settings.get("timing", {}).get(key)

    def get_timing_mode(self):
        return self.settings["timing-mode"]

    def get_timing_live_key(self):
        return self.settings["timing-live"]

    def get_timing_global_playkey(self):
        return self.settings["timing-global-record"]

    def get_timing_global_simkey(self):
        return self.settings["timing-global-sim"]

    def set_timing_live(self, key, value):
        if "timing-live" not in self.settings:
            self.settings["timing-live"] = {}

        self.settings["timing-live"] = value
        self.save()

    def set_timing_global_record(self, key, value):
        if "timing-global-record" not in self.settings:
            self.settings["timing-global-record"] = {}

        self.settings["timing-global-record"] = value
        self.save()

    def set_timing_global_sim(self, key, value):
        if "timing-global-sim" not in self.settings:
            self.settings["timing-global-sim"] = {}

        self.settings["timing-global-sim"] = value
        self.save()


    def get_external_applications(self):

        return self.get(
            "external_applications"
        ) or []


    def set_external_applications(
        self,
        applications
    ):

        self.set(
            "external_applications",
            applications
        )

        self.save()

settings = SettingsManager()
