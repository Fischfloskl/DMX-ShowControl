import json
import os
import copy
from name_helper import duplicate_name
from project_manager import project_manager


class SceneManager:

    def __init__(self):

        self.file = str(project_manager.data_path("scenes.json"))
        self.scenes = []

        self.load()

    def set_project_directory(self, data_directory):
        self.file = str(data_directory / "scenes.json")
        self.load()



    def load(self):
        if not os.path.exists(self.file):

            self.scenes = []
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
                "scenes.json is invalid or empty - creating a new file"
            )

            self.scenes = []

            self.save()

            return


        # Wrap a single scene in a list.
        if isinstance(content, dict):

            content = [content]


        self.scenes = content



    def reload(self):

        self.load()

        print(
            "Scenes reloaded"
        )



    def save(self):

        os.makedirs(os.path.dirname(self.file), exist_ok=True)


        with open(
            self.file,
            "w",
            encoding="utf-8"
        ) as f:

            json.dump(
                self.scenes,
                f,
                indent=4,
                ensure_ascii=False
            )



    def add(self, scene):
        scene["name"] = self.validate_name(scene.get("name"))
        scene.pop("id", None)

        # Standardstruktur
        if "devices" not in scene:
            scene["devices"] = {}


        self.scenes.append(scene)

        self.save()



    def get_id(self, scene_id):

        for scene in self.scenes:

            if scene.get("name") == str(scene_id):

                return scene


        return None



    def update(self, scene_id, data):

        scene = self.get_id(scene_id)

        if not scene:
            return False


        scene.update(data)

        self.save()

        return True



    def delete(self, scene_id):

        self.scenes = [
            s for s in self.scenes
            if s.get("name") != str(scene_id)
        ]

        self.save()



    def add_device(self, scene_id, device_id):

        scene = self.get_id(scene_id)

        if not scene:
            return


        device_id = str(device_id)


        if device_id not in scene["devices"]:

            scene["devices"][device_id] = {}


        self.save()



    def remove_device(self, scene_id, device_id):

        scene = self.get_id(scene_id)

        if not scene:
            return


        device_id = str(device_id)


        if device_id in scene["devices"]:

            del scene["devices"][device_id]


        self.save()



    def set_channel(
        self,
        scene_id,
        device_id,
        channel,
        value
    ):

        scene = self.get_id(scene_id)

        if not scene:
            return


        device_id = str(device_id)


        if device_id not in scene["devices"]:

            scene["devices"][device_id] = {}


        scene["devices"][device_id][str(channel)] = int(value)


        self.save()



    def get_next_id(self):
        return None

    def validate_name(self, name, exclude_name=None):
        name = str(name or "").strip()
        if not name:
            raise ValueError("Scene name is required.")
        if any(
            str(scene.get("name", "")).casefold() == name.casefold()
            and str(scene.get("name", "")).casefold() != str(exclude_name or "").casefold()
            for scene in self.scenes
        ):
            raise ValueError(f'A scene named "{name}" already exists.')
        return name



    def get(self, name):

        for scene in self.scenes:

            if scene["name"] == name:

                return scene


        return None

    def duplicate(self, scene_id):

        scene = self.get_id(scene_id)

        if not scene:
            return None

        existing_names = [
            s["name"]
            for s in self.scenes
        ]

        new_scene = copy.deepcopy(scene)

        new_scene.pop("id", None)

        new_scene["name"] = duplicate_name(
            scene["name"],
            existing_names
        )

        self.scenes.append(new_scene)

        self.save()

        return new_scene
