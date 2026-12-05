"""Name-based reference migration and maintenance for show data."""

import json
import os
from pathlib import Path


REFERENCE_ACTIONS = {
    "scene": "scenes",
    "fade": "fades",
    "strobe": "strobes",
    "sequence": "sequences",
    "audio_sequence": "audio_sequences",
    "audio_start": "audio_sequences",
}


def _matches(value, old_name):
    return str(value) == str(old_name)


def rewrite_references(value, kind, old_name, new_name=None, deleting=False):
    """Rewrite typed targets and structural references in a JSON value."""
    changed = False

    if isinstance(value, list):
        rewritten = []
        for item in value:
            item_kind = None
            if isinstance(item, dict):
                action_type = item.get("action") or item.get("type")
                item_kind = REFERENCE_ACTIONS.get(action_type)
                if kind == "devices" and "device" in item:
                    item_kind = "devices"
            if deleting and item_kind == kind and isinstance(item, dict):
                target = item.get("target") if "target" in item else item.get("device")
                if _matches(target, old_name):
                    changed = True
                    continue
            item, item_changed = rewrite_references(
                item, kind, old_name, new_name, deleting
            )
            changed |= item_changed
            rewritten.append(item)
        return rewritten, changed

    if not isinstance(value, dict):
        return value, False

    # A fade whose endpoint scene is removed can no longer be a scene fade.
    if kind == "scenes" and deleting and any(
        _matches(value.get(field), old_name)
        for field in ("start_scene", "end_scene")
        if field in value
    ):
        value["type"] = "custom"
        value.pop("start_scene", None)
        value.pop("end_scene", None)
        changed = True

    if "target" in value:
        action_type = value.get("action") or value.get("type")
        if REFERENCE_ACTIONS.get(action_type) == kind and _matches(value["target"], old_name):
            if deleting:
                # Parent lists remove the whole action/step/state.
                value.pop("target", None)
            else:
                value["target"] = new_name
            changed = True

    if kind == "scenes":
        for field in ("start_scene", "end_scene"):
            if field in value and _matches(value[field], old_name):
                if deleting:
                    value.pop(field, None)
                else:
                    value[field] = new_name
                changed = True

    if kind == "devices":
        device_map = value.get("devices")
        if isinstance(device_map, dict) and old_name in device_map:
            if deleting:
                del device_map[old_name]
            else:
                device_map[new_name] = device_map.pop(old_name)
            changed = True
        if "device" in value and _matches(value["device"], old_name):
            if deleting:
                value.pop("device", None)
            else:
                value["device"] = new_name
            changed = True
        if "device_id" in value and _matches(value["device_id"], old_name):
            if deleting:
                value.pop("device_id", None)
            else:
                value["device_id"] = new_name
            changed = True

    for key, item in list(value.items()):
        if key in {"device", "device_id"} and kind == "devices":
            continue
        rewritten, item_changed = rewrite_references(
            item, kind, old_name, new_name, deleting
        )
        if rewritten is not item:
            value[key] = rewritten
        changed |= item_changed

    return value, changed


def rewrite_data_files(data_directory, kind, old_name, new_name=None, deleting=False):
    """Apply a reference change to every JSON file beneath the data directory."""
    root = Path(data_directory).resolve()
    if not root.is_dir():
        return []

    changed_files = []
    for path in root.rglob("*.json"):
        if not path.is_file() or path.is_symlink():
            continue
        try:
            with path.open("r", encoding="utf-8") as file:
                content = json.load(file)
            content, changed = rewrite_references(
                content, kind, old_name, new_name, deleting
            )
            if changed:
                temporary = path.with_suffix(path.suffix + ".tmp")
                with temporary.open("w", encoding="utf-8") as file:
                    json.dump(content, file, indent=4, ensure_ascii=False)
                os.replace(temporary, path)
                changed_files.append(path)
        except (OSError, json.JSONDecodeError, TypeError, ValueError):
            continue
    return changed_files


def migrate_identifiers(managers, data_directory="data", audio_sequence_manager=None):
    """Convert legacy numeric entity references to names and remove entity IDs."""
    names_by_kind = {}
    for kind, manager, attribute in managers:
        records = getattr(manager, attribute, []) or []
        names_by_kind[kind] = {
            str(record.get("id")): record.get("name")
            for record in records
            if isinstance(record, dict) and record.get("id") is not None and record.get("name")
        }
    if audio_sequence_manager is not None:
        names_by_kind["audio_sequences"] = dict(
            getattr(audio_sequence_manager, "legacy_id_to_name", {})
        )

    changed_files = []
    for kind, mapping in names_by_kind.items():
        for old_id, name in mapping.items():
            changed_files.extend(rewrite_data_files(
                data_directory, kind, old_id, name
            ))

    for kind, mapping in names_by_kind.items():
        for _, manager, attribute in managers:
            records = getattr(manager, attribute, []) or []
            for old_id, name in mapping.items():
                rewritten, _ = rewrite_references(records, kind, old_id, name)
                if rewritten is not records:
                    setattr(manager, attribute, rewritten)
                    records = rewritten

    # Migrate scene device maps and fade device entries whose references are IDs.
    device_names = names_by_kind.get("devices", {})
    scene_manager = next((m for k, m, _ in managers if k == "scenes"), None)
    if scene_manager:
        for scene in scene_manager.scenes:
            assignments = scene.get("devices", {})
            if isinstance(assignments, dict):
                scene["devices"] = {
                    device_names.get(str(device_id), str(device_id)): channels
                    for device_id, channels in assignments.items()
                }

    fade_manager = next((m for k, m, _ in managers if k == "fades"), None)
    if fade_manager:
        scene_names = names_by_kind.get("scenes", {})
        for fade in fade_manager.fades:
            for item in fade.get("devices", []):
                if isinstance(item, dict) and "device" in item:
                    item["device"] = device_names.get(str(item["device"]), item["device"])
            for field in ("start_scene", "end_scene"):
                if field in fade:
                    fade[field] = scene_names.get(str(fade[field]), fade[field])

    strobe_manager = next((m for k, m, _ in managers if k == "strobes"), None)
    if strobe_manager:
        for strobe in strobe_manager.strobes:
            for state in strobe.get("states", []):
                kind = REFERENCE_ACTIONS.get(state.get("type"))
                mapping = names_by_kind.get(kind, {})
                if "target" in state:
                    state["target"] = mapping.get(str(state["target"]), state["target"])

    sequence_manager = next((m for k, m, _ in managers if k == "sequences"), None)
    if sequence_manager:
        for sequence in sequence_manager.sequences:
            for step in sequence.get("steps", []):
                kind = REFERENCE_ACTIONS.get(step.get("action"))
                if kind and "target" in step:
                    step["target"] = names_by_kind.get(kind, {}).get(
                        str(step["target"]), step["target"]
                    )

    for _, manager, attribute in managers:
        records = getattr(manager, attribute, []) or []
        for record in records:
            if isinstance(record, dict):
                record.pop("id", None)
        if hasattr(manager, "save"):
            manager.save()

    # Update visualizer fixture bindings, which also referred to devices by ID.
    visualizer_file = Path(data_directory) / "3d-data.json"
    if visualizer_file.is_file():
        try:
            content = json.loads(visualizer_file.read_text(encoding="utf-8"))
            def bind_devices(value):
                if isinstance(value, dict):
                    if "device_id" in value:
                        value["device_id"] = device_names.get(str(value["device_id"]), value["device_id"])
                    for item in value.values():
                        bind_devices(item)
                elif isinstance(value, list):
                    for item in value:
                        bind_devices(item)
            bind_devices(content)
            visualizer_file.write_text(json.dumps(content, indent=4, ensure_ascii=False), encoding="utf-8")
        except (OSError, json.JSONDecodeError):
            pass

    return names_by_kind, changed_files
