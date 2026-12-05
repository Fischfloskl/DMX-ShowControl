"""Project folders and active-project selection for DMX-ShowControl."""

import json
import os
import re
import shutil
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path


class ProjectManager:
    MANIFEST_NAME = "manifest.json"
    STATE_NAME = ".active_project.json"
    MANIFEST_TYPE = "dmx-showcontrol-project"
    MANIFEST_VERSION = 1

    def __init__(self, root=None):
        self.root = Path(root or Path(__file__).resolve().parent).resolve()
        self.projects_root = self.root / "projects"
        self.state_file = self.root / self.STATE_NAME
        self._lock = threading.RLock()
        self.active_id = None
        self.bootstrap()

    @staticmethod
    def _now():
        return datetime.now(timezone.utc).replace(microsecond=0).isoformat()

    def _write_json(self, path, value):
        path.parent.mkdir(parents=True, exist_ok=True)
        temporary = path.with_suffix(path.suffix + ".tmp")
        temporary.write_text(
            json.dumps(value, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
        os.replace(temporary, path)

    def _project_directory(self, project_id):
        project_id = str(project_id or "").strip()
        if not re.fullmatch(r"[a-f0-9]{32}", project_id):
            raise ValueError("Invalid project identifier.")
        directory = (self.projects_root / project_id).resolve()
        if directory.parent != self.projects_root.resolve():
            raise ValueError("Invalid project directory.")
        return directory

    def _read_manifest(self, project_id):
        path = self._project_directory(project_id) / self.MANIFEST_NAME
        try:
            manifest = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as error:
            raise ValueError(f"Could not read project manifest: {error}") from error
        if (
            not isinstance(manifest, dict)
            or manifest.get("type") != self.MANIFEST_TYPE
            or manifest.get("id") != project_id
            or not str(manifest.get("name", "")).strip()
        ):
            raise ValueError("Project manifest is invalid.")
        return manifest

    def _write_manifest(self, project_id, name, created_at=None, parent_id=None):
        manifest = {
            "type": self.MANIFEST_TYPE,
            "version": self.MANIFEST_VERSION,
            "id": project_id,
            "name": name,
            "created_at": created_at or self._now(),
            "updated_at": self._now(),
        }
        if parent_id:
            manifest["copied_from"] = parent_id
        self._write_json(
            self._project_directory(project_id) / self.MANIFEST_NAME,
            manifest,
        )
        return manifest

    def bootstrap(self):
        """Import the existing ./data folder once, without moving or deleting it."""
        with self._lock:
            self.projects_root.mkdir(parents=True, exist_ok=True)
            projects = self.list_projects()
            if not projects:
                project_id = uuid.uuid4().hex
                project_directory = self.projects_root / project_id
                project_data = project_directory / "data"
                project_data.mkdir(parents=True, exist_ok=True)

                legacy_data = self.root / "data"
                if legacy_data.is_dir():
                    shutil.copytree(
                        legacy_data,
                        project_data,
                        dirs_exist_ok=True,
                    )
                self._write_manifest(project_id, "Default Project")
                projects = [self._read_manifest(project_id)]

            selected_id = None
            try:
                state = json.loads(self.state_file.read_text(encoding="utf-8"))
                candidate = str(state.get("active_project_id", ""))
                if any(project.get("id") == candidate for project in projects):
                    selected_id = candidate
            except (OSError, json.JSONDecodeError, AttributeError):
                pass

            if selected_id is None:
                selected_id = projects[0]["id"]
            self.activate(selected_id)

    @property
    def active_directory(self):
        if not self.active_id:
            raise RuntimeError("No active project is selected.")
        return self._project_directory(self.active_id)

    @property
    def data_directory(self):
        return self.active_directory / "data"

    @property
    def active_manifest(self):
        return self._read_manifest(self.active_id)

    def list_projects(self):
        result = []
        if not self.projects_root.exists():
            return result
        for directory in self.projects_root.iterdir():
            if not directory.is_dir() or directory.is_symlink():
                continue
            try:
                result.append(self._read_manifest(directory.name))
            except ValueError:
                continue
        return sorted(result, key=lambda item: item.get("name", "").casefold())

    def activate(self, project_id):
        with self._lock:
            manifest = self._read_manifest(str(project_id))
            project_directory = self._project_directory(manifest["id"])
            (project_directory / "data").mkdir(parents=True, exist_ok=True)
            manifest = self._write_manifest(
                manifest["id"],
                manifest["name"],
                created_at=manifest.get("created_at"),
                parent_id=manifest.get("copied_from"),
            )
            self.active_id = manifest["id"]
            self._write_json(
                self.state_file,
                {"active_project_id": self.active_id},
            )
            return manifest

    def data_path(self, *parts):
        path = self.data_directory.joinpath(*map(str, parts)).resolve()
        if self.data_directory.resolve() not in path.parents and path != self.data_directory.resolve():
            raise ValueError("Project data path escapes its data directory.")
        return path

    def create_project(self, name, copy_active=True):
        name = str(name or "").strip()
        if not name:
            raise ValueError("Project name is required.")
        if len(name) > 100 or any(ord(character) < 32 for character in name):
            raise ValueError("Project name must be 1 to 100 printable characters.")
        if any(project["name"].casefold() == name.casefold() for project in self.list_projects()):
            raise ValueError(f'A project named "{name}" already exists.')

        project_id = uuid.uuid4().hex
        project_directory = self.projects_root / project_id
        project_data = project_directory / "data"
        project_data.mkdir(parents=True, exist_ok=False)

        parent_id = self.active_id if copy_active else None
        try:
            if copy_active:
                source = self.data_directory
                if source.exists():
                    shutil.copytree(source, project_data, dirs_exist_ok=True)
            else:
                global_settings = self.root / "data" / "settings.json"
                if global_settings.is_file():
                    shutil.copy2(global_settings, project_data / "settings.json")

            self._write_manifest(project_id, name, parent_id=parent_id)
        except Exception:
            shutil.rmtree(project_directory, ignore_errors=True)
            raise
        return self._read_manifest(project_id)

    def delete_project(self, project_id):
        """Delete a non-active project while keeping one project available."""
        with self._lock:
            manifest = self._read_manifest(str(project_id))
            if manifest["id"] == self.active_id:
                raise ValueError("Activate another project before deleting this one.")

            projects = self.list_projects()
            if len(projects) <= 1:
                raise ValueError("At least one project must remain.")

            project_directory = self._project_directory(manifest["id"])
            if project_directory.is_symlink() or not project_directory.is_dir():
                raise ValueError("Project directory is not a regular directory.")

            shutil.rmtree(project_directory)
            return manifest


project_manager = ProjectManager()
