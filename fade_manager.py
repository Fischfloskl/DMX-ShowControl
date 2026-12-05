import json
import os
import copy
from name_helper import duplicate_name
from project_manager import project_manager

class FadeManager:

    def __init__(self):
        self.file = str(project_manager.data_path("fades.json"))
        self.fades = []

        self.load()

    def set_project_directory(self, data_directory):
        self.file = str(data_directory / "fades.json")
        self.load()

    def load(self):

        if not os.path.exists(self.file):
            self.fades = []
            self.save()
            return

        try:
            with open(
                self.file,
                "r",
                encoding="utf-8"
            ) as f:
                data = json.load(f)

            self.fades = data.get("data", [])
            changed = False

            for fade in self.fades:

                mode = str(
                    fade.get("mode", "merge")
                ).lower()

                if mode == "exclusive":
                    mode = "overwrite"

                if mode not in ("merge", "overwrite"):
                    mode = "merge"

                if fade.get("mode") != mode:
                    fade["mode"] = mode
                    changed = True

                if "devices" not in fade:
                    fade["devices"] = []
                    changed = True

            if changed:
                self.save()

        except Exception as e:

            print(
                "Error loading fades.json:",
                e
            )

            try:
                os.rename(
                    self.file,
                    self.file + ".broken"
                )
            except OSError:
                pass

            self.fades = []
            self.save()


    def save(self):

        data = {

            "type": "fades",

            "version": 1,

            "data": self.fades

        }


        os.makedirs(
            os.path.dirname(self.file),
            exist_ok=True
        )


        with open(
            self.file,
            "w",
            encoding="utf-8"
        ) as f:

            json.dump(
                data,
                f,
                indent=4,
                ensure_ascii=False
            )


    def next_id(self):
        return None


    def add(self, name):
        name = self.validate_name(name)

        fade = {

            "name": name,

            "duration": 2000,

            "mode": "merge",

            "devices": [],

            "targets": []

        }

        self.fades.append(fade)

        self.save()

        return fade


    def delete(self, fade_name):

        self.fades = [

            fade
            for fade in self.fades
            if fade.get("name") != str(fade_name)

        ]

        self.save()


    def get(self, name):

        for fade in self.fades:

            if fade["name"] == name:

                return fade

        return None


    def get_id(self, fade_id):
        return self.get(fade_id)


    def rename(self, fade_id, name):

        fade = self.get_id(fade_id)

        if fade:

            fade["name"] = self.validate_name(name, exclude_name=fade.get("name"))
            self.save()

    def validate_name(self, name, exclude_name=None):
        name = str(name or "").strip()
        if not name:
            raise ValueError("Fade name is required.")
        if any(
            str(fade.get("name", "")).casefold() == name.casefold()
            and str(fade.get("name", "")).casefold() != str(exclude_name or "").casefold()
            for fade in self.fades
        ):
            raise ValueError(f'A fade named "{name}" already exists.')
        return name


    def exists(self, name):

        return self.get(name) is not None

    def duplicate(self, fade_id):

        fade = self.get_id(fade_id)

        if not fade:
            return None

        existing_names = [
            f["name"]
            for f in self.fades
        ]

        new_fade = copy.deepcopy(fade)

        new_fade.pop("id", None)

        new_fade["name"] = duplicate_name(
            fade["name"],
            existing_names
        )

        self.fades.append(new_fade)

        self.save()

        return new_fade


fade_manager = FadeManager()
