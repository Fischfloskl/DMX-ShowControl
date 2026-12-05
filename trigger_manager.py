import json
import os
import copy
from name_helper import duplicate_name
from project_manager import project_manager


TRIGGER_FILE = "data/triggers.json"


class TriggerManager:

    def __init__(self):

        self.file = str(project_manager.data_path("triggers.json"))
        self.triggers = []

        self.load()

    def set_project_directory(self, data_directory):
        self.file = str(data_directory / "triggers.json")
        # Do not save the previous project's triggers into a new empty project.
        self.triggers = []
        self.load()

    def load(self):

        if not os.path.exists(self.file):
            self.triggers = []
            self.save()
            return


        try:

            with open(
                self.file,
                "r",
                encoding="utf-8"
            ) as f:

                content = json.load(f)


        except (
            json.JSONDecodeError,
            FileNotFoundError
        ):

            print(
                "triggers.json leer oder beschädigt - neue Datei erstellt"
            )

            self.triggers = []

            self.save()

            return


        if isinstance(content, dict):

            if content.get("type") == "triggers":

                self.triggers = content.get(
                    "data",
                    []
                )

            else:

                self.triggers = []

        elif isinstance(content, list):

            self.triggers = content

        else:

            self.triggers = []


        
        updated = False

        # Migrate and normalize existing triggers
        for trigger in self.triggers:
            if not isinstance(trigger, dict):
                continue

            trigger_type = trigger.get("type", "keyboard")

            if trigger_type == "keyboard":
                if "keys" not in trigger:
                    old_input = trigger.pop("input", None)

                    if isinstance(old_input, list):
                        trigger["keys"] = old_input
                    elif old_input:
                        trigger["keys"] = [old_input]
                    else:
                        trigger["keys"] = []

                    updated = True

                elif not isinstance(trigger["keys"], list):
                    trigger["keys"] = (
                        [trigger["keys"]]
                        if trigger["keys"]
                        else []
                    )
                    updated = True

            elif trigger_type == "midi":
                if "input" in trigger:
                    try:
                        trigger["input"] = int(trigger["input"])
                    except (TypeError, ValueError):
                        pass

        if updated:
            self.save()


    def save(self):

        os.makedirs(os.path.dirname(self.file), exist_ok=True)


        content = {

            "type": "triggers",

            "version": 2,

            "data": self.triggers

        }


        with open(
            self.file,
            "w",
            encoding="utf-8"
        ) as f:

            json.dump(
                content,
                f,
                indent=4,
                ensure_ascii=False
            )

    
    def add(self, trigger):
        trigger["name"] = self.validate_name(trigger.get("name"))
        trigger.pop("id", None)

        if trigger.get("type", "keyboard") == "keyboard":
            if "keys" not in trigger:
                trigger["keys"] = []

        self.triggers.append(trigger)
        self.save()


    def get(self, name):

        for trigger in self.triggers:

            if trigger["name"] == name:

                return trigger

        return None


    # ------------------------------------
    # Trigger prüfen
    # ------------------------------------

    def check_trigger(
        self,
        trigger_type,
        key
    ):

        for trigger in self.triggers:

            if not trigger.get(
                "enabled",
                True
            ):
                continue

            if trigger.get("type") != trigger_type:
                continue

            if key in trigger.get(
                "keys",
                []
            ):
                self.execute(trigger)


    def check_keyboard(self, key):

        self.check_trigger(
            "keyboard",
            key
        )


    def check_midi(self, note):

        self.check_trigger(
            "midi",
            note
        )


    # ------------------------------------
    # Aktionen
    # ------------------------------------

    def execute(self, trigger):

        print(
            "Trigger:",
            trigger["name"]
        )


        for action in trigger.get(
            "actions",
            []
        ):

            print(
                " Aktion:",
                action
            )

    def get_id(self, trigger_id):
        return self.get(trigger_id)

    def get_next_id(self):
        return None

    def delete(self, trigger_id):

        self.triggers = [

            t for t in self.triggers

            if t.get("name") != str(trigger_id)

        ]

        self.save()



    def stop(self):
        self.running = False

    def duplicate(self, trigger_id):

        trigger = self.get_id(trigger_id)

        if not trigger:
            return None

        existing_names = [
            t["name"]
            for t in self.triggers
        ]

        new_trigger = copy.deepcopy(trigger)

        new_trigger.pop("id", None)

        new_trigger["name"] = duplicate_name(
            trigger["name"],
            existing_names
        )

        self.triggers.append(new_trigger)

        self.save()

        return new_trigger

    def validate_name(self, name, exclude_name=None):
        name = str(name or "").strip()
        if not name:
            raise ValueError("Trigger name is required.")
        if any(
            str(trigger.get("name", "")).casefold() == name.casefold()
            and str(trigger.get("name", "")).casefold() != str(exclude_name or "").casefold()
            for trigger in self.triggers
        ):
            raise ValueError(f'A trigger named "{name}" already exists.')
        return name


    def midi_note_name(self, note):
        note_names = [
            "C", "C#", "D", "D#", "E", "F",
            "F#", "G", "G#", "A", "A#", "B"
        ]

        try:
            note = int(note)
        except (TypeError, ValueError):
            return "Unknown"

        if not 0 <= note <= 127:
            return "Unknown"

        name = note_names[note % 12]
        octave = (note // 12) - 2

        return f"{name}{octave}"
