import json
import os
import copy

from name_helper import duplicate_name
from project_manager import project_manager


DEVICE_LIST_FILE = "data/devices.json"

DEFAULT_DEVICES = {
    "type": "devices",
    "version": 2,
    "data": []
}


def default_physical_settings():
    """start_angle is the physical angle at DMX 0; end_angle at DMX 255."""
    return {
        "pan": {
            "start_angle": 0.0,
            "end_angle": 0.0,
            "invert": False
        },
        "tilt": {
            "start_angle": 0.0,
            "end_angle": 0.0,
            "invert": False
        }
    }


def default_visualizer_settings():
    return {
        "model": "moving_head",
        "emitters": [],
        "color_zones": [],
        "channel_functions": []
    }


class DeviceManager:

    def __init__(self):
        self.file = str(project_manager.data_path("devices.json"))
        self.devices = []
        self.load()

    def set_project_directory(self, data_directory):
        self.file = str(data_directory / "devices.json")
        self.load()

    def normalize_device(self, device):
        """Add new settings without overwriting existing device values."""
        if not isinstance(device, dict):
            return device

        device.setdefault("physical", {})
        if not isinstance(device["physical"], dict):
            device["physical"] = {}

        physical_defaults = default_physical_settings()

        for axis in ("pan", "tilt"):
            current = device["physical"].get(axis)
            if not isinstance(current, dict):
                current = {}

            merged = copy.deepcopy(physical_defaults[axis])
            merged.update(current)
            device["physical"][axis] = merged

        visualizer = device.get("visualizer")
        if not isinstance(visualizer, dict):
            visualizer = {}

        merged_visualizer = default_visualizer_settings()
        merged_visualizer.update(visualizer)

        for key in ("emitters", "color_zones", "channel_functions"):
            if not isinstance(merged_visualizer.get(key), list):
                merged_visualizer[key] = []

        device["visualizer"] = merged_visualizer
        return device

    def normalize_all_devices(self):
        self.devices = [
            self.normalize_device(device)
            for device in self.devices
        ]

    def load(self):
        try:
            os.makedirs(os.path.dirname(self.file), exist_ok=True)

            if not os.path.exists(self.file):
                print("Device file not found. Creating a new file.")
                self.devices = []
                self.save()
                return

            with open(self.file, "r", encoding="utf-8") as f:
                content = json.load(f)

            # Legacy format: a plain list of devices.
            if isinstance(content, list):
                self.devices = content
                print("Legacy device format detected. Migrating...")
                self.normalize_all_devices()
                self.save()
                return

            if not isinstance(content, dict):
                raise ValueError("Invalid device file format.")

            if content.get("type") != "devices":
                raise ValueError("Invalid device file type.")

            data = content.get("data")
            if not isinstance(data, list):
                raise ValueError("Device data must be a list.")

            self.devices = data
            self.normalize_all_devices()

            if content.get("version", 1) < 2:
                self.save()

        except Exception as e:
            print("Error loading devices:", e)
            print("Creating a new device file.")
            self.devices = []
            self.save()

    def save(self):
        os.makedirs(os.path.dirname(self.file), exist_ok=True)
        self.normalize_all_devices()

        content = {
            "type": "devices",
            "version": 2,
            "data": self.devices
        }

        with open(self.file, "w", encoding="utf-8") as f:
            json.dump(content, f, indent=4, ensure_ascii=False)

    def add(self, device):
        device = copy.deepcopy(device)
        self.normalize_device(device)
        device["name"] = self.validate_name(device.get("name"))
        device.pop("id", None)
        self.devices.append(device)
        self.save()

    def validate_name(self, name, exclude_name=None):
        name = str(name or "").strip()
        if not name:
            raise ValueError("Device name is required.")
        if any(
            str(device.get("name", "")).casefold() == name.casefold()
            and str(device.get("name", "")).casefold() != str(exclude_name or "").casefold()
            for device in self.devices
        ):
            raise ValueError(f'A device named "{name}" already exists.')
        return name

    def delete(self, name):
        self.devices = [d for d in self.devices if d.get("name") != str(name)]
        self.save()

    def remove(self, index):
        del self.devices[index]
        self.save()

    def get_id(self, name):
        return self.get(name)

    def get(self, name):
        return next((device for device in self.devices if device.get("name") == str(name)), None)

    def update(self, index, device):
        device = copy.deepcopy(device)
        self.normalize_device(device)
        existing_name = self.devices[index].get("name")
        device["name"] = self.validate_name(device.get("name"), exclude_name=existing_name)
        device.pop("id", None)
        self.devices[index] = device
        self.save()

    def next_id(self):
        return None

    def duplicate(self, device_id):
        device = self.get_id(device_id)
        if not device:
            return None

        existing_names = [d["name"] for d in self.devices]
        new_device = copy.deepcopy(device)
        new_device.pop("id", None)
        new_device["name"] = duplicate_name(
            device["name"],
            existing_names
        )

        self.normalize_device(new_device)
        self.devices.append(new_device)
        self.save()
        return new_device


devices = DeviceManager()
