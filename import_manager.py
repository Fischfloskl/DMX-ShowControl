import json
import copy
import shutil
import stat
import tempfile
import zipfile
from io import BytesIO
from pathlib import Path, PurePosixPath
from reference_utils import migrate_identifiers
from project_manager import project_manager


class ImportManager:


    def __init__(
        self,
        scene_manager,
        fade_manager,
        strobe_manager,
        sequence_manager,
        audio_sequence_manager,
        trigger_manager,
        devices,
        settings_manager=None,
    ):

        self.scene_manager = scene_manager
        self.fade_manager = fade_manager
        self.sequence_manager = sequence_manager
        self.trigger_manager = trigger_manager
        self.devices = devices
        self.strobe_manager = strobe_manager
        self.audio_sequence_manager = audio_sequence_manager
        self.settings_manager = settings_manager


    def get_free_id(
        self,
        items,
        wanted
    ):

        used = [

            item["id"]
            for item in items

        ]


        if wanted not in used:

            return wanted


        new_id = 1


        while new_id in used:

            new_id += 1


        return new_id

    @staticmethod
    def get_free_name(items, wanted):
        base = str(wanted or "Imported item").strip() or "Imported item"
        used = {str(item.get("name", "")).casefold() for item in items}
        candidate = base
        index = 2
        while candidate.casefold() in used:
            candidate = f"{base} - Imported {index}"
            index += 1
        return candidate



    def import_file(
        self,
        file,
        before_replace=None,
    ):
        raw_data = file.read()
        if len(raw_data) > 100 * 1024 * 1024:
            raise ValueError("The selected import file exceeds the 100 MB limit.")
        if zipfile.is_zipfile(BytesIO(raw_data)):
            self._import_backup_zip(raw_data, before_replace)
            return {"format": "backup_zip"}
        if str(getattr(file, "filename", "")).lower().endswith(".zip"):
            raise ValueError("The selected ZIP file is damaged or invalid.")

        try:
            content = json.loads(raw_data.decode("utf-8-sig"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise ValueError("The selected file is not a valid DMX export.") from exc


        if not isinstance(content, dict) or content.get("type") != "DMX-ShowControl":
            raise ValueError("The selected file is not a valid DMX export.")



        data = content.get(
            "data",
            {}
        )


        mappings = {

            "devices": {},
            "scenes": {},
            "fades": {},
            "strobes": {},
            "sequences": {},
            "audio_sequences": {},
            "triggers": {}

        }



        #
        # Geräte
        #

        for device in data.get(
            "devices",
            []
        ):


            new = copy.deepcopy(
                device
            )


            old_id = str(new.get("id", new.get("name", "")))
            old_name = str(new.get("name", "Imported device"))
            new["name"] = self.get_free_name(self.devices.devices, old_name)
            new.pop("id", None)
            mappings["devices"][old_id] = new["name"]
            mappings["devices"][old_name] = new["name"]


            self.devices.devices.append(
                new
            )



        self.devices.save()



        #
        # Szenen
        #

        for scene in data.get(
            "scenes",
            []
        ):


            new = copy.deepcopy(
                scene
            )


            old_id = str(new.get("id", new.get("name", "")))
            old_name = str(new.get("name", "Imported scene"))
            new["name"] = self.get_free_name(self.scene_manager.scenes, old_name)
            new.pop("id", None)
            mappings["scenes"][old_id] = new["name"]
            mappings["scenes"][old_name] = new["name"]

            # Geräte IDs in Szene anpassen

            if "devices" in new:

                fixed_devices = {}


                for old_device, values in new["devices"].items():

                    new_device = mappings["devices"].get(
                        str(old_device), str(old_device)
                    )



                    fixed_devices[new_device] = values



                new["devices"] = fixed_devices

            self.scene_manager.scenes.append(
                new
            )



        self.scene_manager.save()



        #
        # Fades
        #

        for fade in data.get(
            "fades",
            []
        ):


            new = copy.deepcopy(
                fade
            )


            old_id = str(new.get("id", new.get("name", "")))
            old_name = str(new.get("name", "Imported fade"))
            new["name"] = self.get_free_name(self.fade_manager.fades, old_name)
            new.pop("id", None)
            mappings["fades"][old_id] = new["name"]
            mappings["fades"][old_name] = new["name"]

            # Geräte IDs in Fade anpassen

            for fade_device in new.get(
                "devices",
                []
            ):

                old_device = fade_device.get(
                    "device"
                )


                fade_device["device"] = mappings["devices"].get(
                    str(old_device), str(old_device)
                )

            for field in ("start_scene", "end_scene"):
                if field in new:
                    new[field] = mappings["scenes"].get(
                        str(new[field]), new[field]
                    )

            self.fade_manager.fades.append(
                new
            )



        self.fade_manager.save()

        #
        # Strobes
        #

        for strobe in data.get("strobes", []):

            new = copy.deepcopy(strobe)

            old_id = str(new.get("id", new.get("name", "")))
            old_name = str(new.get("name", "Imported strobe"))
            new["name"] = self.get_free_name(self.strobe_manager.strobes, old_name)
            new.pop("id", None)
            mappings["strobes"][old_id] = new["name"]
            mappings["strobes"][old_name] = new["name"]

            # Update references inside strobe states.
            for state in new.get("states", []):

                state_type = state.get("type")
                target = state.get("target")

                if state_type == "scene":
                    state["target"] = mappings["scenes"].get(str(target), target)

                elif state_type == "fade":
                    state["target"] = mappings["fades"].get(str(target), target)

            self.strobe_manager.strobes.append(new)

            self.strobe_manager.save()


        #
        # Sequenzen
        #

        for sequence in data.get(
            "sequences",
            []
        ):


            new = copy.deepcopy(
                sequence
            )


            old_id = str(new.get("id", new.get("name", "")))
            old_name = str(new.get("name", "Imported sequence"))
            new["name"] = self.get_free_name(self.sequence_manager.sequences, old_name)
            new.pop("id", None)
            mappings["sequences"][old_id] = new["name"]
            mappings["sequences"][old_name] = new["name"]



            for step in new.get(
                "steps",
                []
            ):


                if step.get(
                    "action"
                ) == "scene":


                    old = step.get(
                        "target"
                    )


                    step["target"] = mappings["scenes"].get(str(old), old)



                if step.get(
                    "action"
                ) == "fade":


                    old = step.get(
                        "target"
                    )


                    step["target"] = mappings["fades"].get(str(old), old)

                if step.get("action") == "strobe":

                    old = step.get("target")

                    step["target"] = mappings["strobes"].get(str(old), old)

            self.sequence_manager.sequences.append(
                new
            )



        self.sequence_manager.save()



        #
        # Audio Sequences
        #

        audio_data = data.get("audio_sequences", {})

        # Compatibility with an older export containing only a list.
        if isinstance(audio_data, list):
            imported_audio_sequences = audio_data
            imported_audio_settings = None
        else:
            imported_audio_sequences = audio_data.get("sequences", [])
            imported_audio_settings = audio_data.get("global_settings")

        # Import global settings but preserve the local audio device.
        if isinstance(imported_audio_settings, dict):

            current_settings = (
                self.audio_sequence_manager.get_global_settings()
            )

            current_settings.update(imported_audio_settings)

            self.audio_sequence_manager.save_global_settings(
                current_settings
            )

        existing_names = {
            item["name"].casefold()
            for item in self.audio_sequence_manager.list_sequences()
        }

        for sequence in imported_audio_sequences:

            new = copy.deepcopy(sequence)

            old_id = str(new.get("id", new.get("name", ""))).strip()

            base_name = str(
                new.get("name", "Audio Sequence")
            ).strip() or "Audio Sequence"

            new_name = base_name
            counter = 2

            while new_name.casefold() in existing_names:
                new_name = f"{base_name} - Imported {counter}"
                counter += 1

            new.pop("id", None)
            new["name"] = new_name

            for action in new.get("actions", []):
                action_type = action.get("type")
                reference_kind = {
                    "scene": "scenes",
                    "fade": "fades",
                    "strobe": "strobes",
                }.get(action_type)
                if reference_kind and "target" in action:
                    action["target"] = mappings[reference_kind].get(
                        str(action["target"]), action["target"]
                    )

            created = self.audio_sequence_manager.create_sequence(
                new_name,
                new
            )

            mappings["audio_sequences"][old_id] = created["name"]
            mappings["audio_sequences"][base_name] = created["name"]

            existing_names.add(new_name.casefold())




        #
        # Trigger
        #

        triggers = data.get(
            "triggers",
            []
        )


        # falls Export verschachtelt ist
        if isinstance(triggers, dict):

            triggers = triggers.get(
                "triggers",
                []
            )


        for trigger in triggers:


            new = copy.deepcopy(
                trigger
            )


            old_id = str(new.get("id", new.get("name", "")))
            old_name = str(new.get("name", "Imported trigger"))
            new["name"] = self.get_free_name(self.trigger_manager.triggers, old_name)
            new.pop("id", None)
            mappings["triggers"][old_id] = new["name"]
            mappings["triggers"][old_name] = new["name"]



            for action in new.get(
                "actions",
                []
            ):


                if action.get(
                    "type"
                ) == "scene":


                    old = action.get(
                        "target"
                    )


                    action["target"] = mappings["scenes"].get(str(old), old)



                elif action.get(
                    "type"
                ) == "sequence":


                    old = action.get(
                        "target"
                    )


                    action["target"] = mappings["sequences"].get(str(old), old)



                elif action.get(
                    "type"
                ) == "fade":


                    old = action.get(
                        "target"
                    )


                    action["target"] = mappings["fades"].get(str(old), old)

                elif action.get("type") == "strobe":

                    old = action.get("target")

                    action["target"] = mappings["strobes"].get(str(old), old)


                elif action.get("type") == "audio_start":

                    old = str(action.get("target", "")).strip()

                    if old in mappings["audio_sequences"]:
                        action["target"] = mappings["audio_sequences"][old]

                elif action.get("type") == "audio_sequence":
                    old = str(action.get("target", "")).strip()
                    if old in mappings["audio_sequences"]:
                        action["target"] = mappings["audio_sequences"][old]



            self.trigger_manager.triggers.append(
                new
            )



        self.trigger_manager.save()



        return mappings

    def _import_backup_zip(self, raw_data, before_replace=None):
        required_files = {
            "settings.json",
            "devices.json",
            "fades.json",
            "strobes.json",
            "sequences.json",
            "triggers.json",
            "audio_settings.json",
            "music_sync.json",
        }
        contents = {}
        total_size = 0

        try:
            with zipfile.ZipFile(BytesIO(raw_data), "r") as archive:
                entries = archive.infolist()
                if len(entries) > 1000:
                    raise ValueError("The backup contains too many files.")

                for entry in entries:
                    if entry.is_dir():
                        continue
                    if entry.flag_bits & 0x1:
                        raise ValueError("Encrypted ZIP files are not supported.")
                    if stat.S_ISLNK(entry.external_attr >> 16):
                        raise ValueError("The backup contains a symbolic link.")
                    if "\\" in entry.filename:
                        raise ValueError("The backup contains an invalid file path.")

                    zip_path = PurePosixPath(entry.filename)
                    if zip_path.is_absolute() or ".." in zip_path.parts:
                        raise ValueError("The backup contains an unsafe file path.")
                    if len(zip_path.parts) < 2 or zip_path.parts[0] != "data":
                        raise ValueError("Backup files must be stored under the data/ folder.")

                    relative_path = PurePosixPath(*zip_path.parts[1:])
                    if relative_path.suffix.lower() in (".broken", ".tmp"):
                        continue
                    if relative_path.suffix.lower() != ".json":
                        raise ValueError("The backup contains a non-JSON data file.")
                    if relative_path.parts[0] == "audio_sequences":
                        if len(relative_path.parts) != 2:
                            raise ValueError("Audio sequence files must be directly inside data/audio_sequences/.")
                    elif len(relative_path.parts) != 1:
                        raise ValueError("The backup contains an unsupported data folder.")

                    key = relative_path.as_posix()
                    if key.casefold() in {existing.casefold() for existing in contents}:
                        raise ValueError(f'The backup contains duplicate file "{key}".')

                    total_size += entry.file_size
                    if entry.file_size > 25 * 1024 * 1024 or total_size > 200 * 1024 * 1024:
                        raise ValueError("The backup is larger than the supported size limit.")

                    raw_json = archive.read(entry)
                    try:
                        parsed = json.loads(raw_json.decode("utf-8-sig"))
                    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
                        raise ValueError(f'"{key}" is not valid JSON.') from exc
                    if raw_json.startswith(b"\xef\xbb\xbf"):
                        raw_json = raw_json[3:]
                    contents[key] = (raw_json, parsed)
        except zipfile.BadZipFile as exc:
            raise ValueError("The selected ZIP file is damaged or invalid.") from exc

        missing = sorted(required_files - set(contents))
        if missing:
            raise ValueError(
                "This ZIP is not a complete DMXShowControl backup. Missing: "
                + ", ".join(missing)
            )

        self._validate_backup_json(contents)
        if before_replace:
            before_replace()
        self._replace_data_from_backup(contents)
        self._reload_managers()

    def _validate_backup_json(self, contents):
        wrappers = {
            "devices.json": "devices",
            "fades.json": "fades",
            "strobes.json": "strobes",
            "sequences.json": "sequences",
            "triggers.json": "triggers",
        }
        for filename, expected_type in wrappers.items():
            document = contents[filename][1]
            if (
                not isinstance(document, dict)
                or document.get("type") != expected_type
                or not isinstance(document.get("data"), list)
                or any(not isinstance(item, dict) for item in document.get("data", []))
            ):
                raise ValueError(f'"{filename}" does not have a valid {expected_type} format.')

        settings_document = contents["settings.json"][1]
        if (
            not isinstance(settings_document, dict)
            or settings_document.get("type") != "settings"
            or not isinstance(settings_document.get("data"), dict)
        ):
            raise ValueError('"settings.json" does not contain valid application settings.')
        if self.settings_manager:
            self.settings_manager.validate(settings_document["data"])

        if "scenes.json" in contents:
            scenes = contents["scenes.json"][1]
            if (
                not isinstance(scenes, (list, dict))
                or (isinstance(scenes, list) and any(not isinstance(item, dict) for item in scenes))
                or (isinstance(scenes, dict) and "name" not in scenes)
            ):
                raise ValueError('"scenes.json" must contain a scene list or a scene object.')

        for filename in ("audio_settings.json", "music_sync.json"):
            if not isinstance(contents[filename][1], dict):
                raise ValueError(f'"{filename}" must contain a JSON object.')

        if "3d-data.json" in contents and not isinstance(contents["3d-data.json"][1], dict):
            raise ValueError('"3d-data.json" must contain a JSON object.')

        music_sync = contents["music_sync.json"][1]
        if "actions" in music_sync and (
            not isinstance(music_sync["actions"], list)
            or any(not isinstance(action, dict) for action in music_sync["actions"])
        ):
            raise ValueError('"music_sync.json" contains invalid actions.')

        if "3d-data.json" in contents:
            project = contents["3d-data.json"][1]
            for key in ("fixtures", "trusses"):
                if key in project and not isinstance(project[key], list):
                    raise ValueError(f'"3d-data.json" field "{key}" must be a list.')

        audio_settings = dict(self.audio_sequence_manager.DEFAULT_GLOBAL_SETTINGS)
        audio_settings.update(contents["audio_settings.json"][1])
        self.audio_sequence_manager._validate_settings(audio_settings)

        for path, (_, document) in contents.items():
            if not path.startswith("audio_sequences/"):
                continue
            if (
                not isinstance(document, dict)
                or not isinstance(document.get("name"), str)
                or not document.get("name", "").strip()
                or ("overrides" in document and not isinstance(document["overrides"], dict))
                or ("actions" in document and not isinstance(document["actions"], list))
                or any(
                    not isinstance(action, dict)
                    for action in document.get("actions", [])
                )
            ):
                raise ValueError(f'"{path}" is not a valid audio sequence file.')

            sequence_settings = dict(self.audio_sequence_manager.DEFAULT_GLOBAL_SETTINGS)
            sequence_settings.update(document.get("overrides", {}))
            self.audio_sequence_manager._validate_settings(sequence_settings)

    def _replace_data_from_backup(self, contents):
        application_root = project_manager.active_directory
        data_path = project_manager.data_directory
        if data_path.is_symlink() or getattr(data_path, "is_junction", lambda: False)():
            raise ValueError("Refusing to replace a redirected data directory.")
        data_path.mkdir(parents=True, exist_ok=True)
        data_directory = data_path.resolve()
        if data_directory.parent != application_root:
            raise ValueError("Refusing to replace data outside the application directory.")

        with tempfile.TemporaryDirectory(prefix="dmx-backup-import-", dir=application_root) as temporary:
            temporary_root = Path(temporary)
            staged_data = temporary_root / "staged-data"
            staged_data.mkdir()
            for relative_path, (raw_json, _) in contents.items():
                destination = staged_data.joinpath(*PurePosixPath(relative_path).parts)
                destination.parent.mkdir(parents=True, exist_ok=True)
                destination.write_bytes(raw_json)

            if "3d-data.json" not in contents:
                (staged_data / "3d-data.json").write_text(
                    json.dumps({
                        "universeSize": 30,
                        "globalBeamLength": 5,
                        "globalBeamsVisible": True,
                        "fixtures": [],
                        "trusses": [],
                    }, indent=4),
                    encoding="utf-8",
                )
            if "scenes.json" not in contents:
                (staged_data / "scenes.json").write_text("[]", encoding="utf-8")

            previous_data = temporary_root / "previous-data"
            if data_directory.exists():
                shutil.copytree(data_directory, previous_data, symlinks=True)

            try:
                self._clear_directory_contents(data_directory)
                shutil.copytree(staged_data, data_directory, dirs_exist_ok=True)
            except Exception:
                self._clear_directory_contents(data_directory)
                if previous_data.exists():
                    shutil.copytree(previous_data, data_directory, dirs_exist_ok=True)
                raise

    @staticmethod
    def _clear_directory_contents(directory):
        for item in directory.iterdir():
            if item.is_symlink() or getattr(item, "is_junction", lambda: False)():
                item.unlink()
                continue
            resolved = item.resolve()
            if resolved.parent != directory:
                raise ValueError("Refusing to modify data outside the data directory.")
            if item.is_dir():
                shutil.rmtree(resolved)
            else:
                item.unlink()

    def _reload_managers(self):
        self.devices.load()
        self.scene_manager.load()
        self.fade_manager.load()
        self.strobe_manager.load()
        self.sequence_manager.load()
        self.trigger_manager.load()

        if self.settings_manager:
            self.settings_manager.load()
        self.audio_sequence_manager.global_settings = (
            self.audio_sequence_manager._load_global_settings()
        )
        self.audio_sequence_manager._migrate_legacy_sequences()
        self.audio_sequence_manager.active_sequence = None
        self.audio_sequence_manager.running = False
        self.audio_sequence_manager.error = None
        migrate_identifiers([
            ("devices", self.devices, "devices"),
            ("scenes", self.scene_manager, "scenes"),
            ("fades", self.fade_manager, "fades"),
            ("strobes", self.strobe_manager, "strobes"),
            ("sequences", self.sequence_manager, "sequences"),
            ("triggers", self.trigger_manager, "triggers"),
        ],
           audio_sequence_manager=self.audio_sequence_manager,
           data_directory=str(project_manager.data_directory))
