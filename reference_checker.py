from device_manager import devices


class ReferenceChecker:
    """Find broken or incomplete object references in the show data."""

    def __init__(
        self,
        scene_manager,
        sequence_manager,
        trigger_manager,
        fade_manager,
        strobe_manager,
        audio_sequence_manager=None,
    ):
        self.scene_manager = scene_manager
        self.sequence_manager = sequence_manager
        self.trigger_manager = trigger_manager
        self.fade_manager = fade_manager
        self.strobe_manager = strobe_manager
        self.audio_sequence_manager = audio_sequence_manager

    def check(self):
        """Return all detected issues in a format used by the UI."""
        problems = []
        problems.extend(self.check_scenes())
        problems.extend(self.check_sequences())
        problems.extend(self.check_audio_sequences())
        problems.extend(self.check_triggers())
        return problems

    @staticmethod
    def _problem(problem_type, title, message, target=None):
        problem = {
            "type": problem_type,
            "title": title,
            "message": message,
        }
        if target is not None:
            problem["target"] = str(target)
        return problem

    @staticmethod
    def _name(item, fallback):
        if isinstance(item, dict):
            return str(item.get("name") or fallback)
        return str(fallback)

    @staticmethod
    def _exists(manager, method_name, target):
        if manager is None:
            return False
        method = getattr(manager, method_name, None)
        if not callable(method):
            return False
        try:
            return method(target) is not None
        except Exception:
            return False

    def _target_problem(self, problem_type, title, target, label, manager, method):
        if target is None or str(target).strip() == "":
            return self._problem(
                problem_type,
                title,
                f"{label} reference is missing.",
            )
        if not self._exists(manager, method, target):
            return self._problem(
                problem_type,
                title,
                f'{label} "{target}" no longer exists.',
                target,
            )
        return None

    def check_scenes(self):
        problems = []
        for scene in getattr(self.scene_manager, "scenes", []) or []:
            if not isinstance(scene, dict):
                continue

            scene_name = self._name(scene, "Unnamed scene")
            scene_devices = scene.get("devices", {})
            if not isinstance(scene_devices, dict):
                problems.append(self._problem(
                    "scene_devices",
                    f'Scene "{scene_name}"',
                    "Device assignments must be a mapping of device names to settings.",
                ))
                continue

            for device_id in scene_devices:
                try:
                    device = devices.get_id(device_id)
                except (TypeError, ValueError, KeyError):
                    device = None
                if device is None:
                    problems.append(self._problem(
                        "scene_device",
                        f'Scene "{scene_name}"',
                        f'Device "{device_id}" no longer exists.',
                        device_id,
                    ))
        return problems

    def _check_action_references(self, owner_type, owner_name, action, supported):
        if not isinstance(action, dict):
            return [self._problem(
                f"{owner_type}_action",
                owner_name,
                "Action data is invalid.",
            )]

        action_type = action.get("action") or action.get("type")
        target = action.get("target")
        title = owner_name

        if action_type not in supported:
            return [self._problem(
                f"{owner_type}_action",
                title,
                f'Unsupported action type "{action_type or "unknown"}".',
            )]

        label, manager, method = supported[action_type]
        problem = self._target_problem(
            f"{owner_type}_{action_type}",
            title,
            target,
            label,
            manager,
            method,
        )
        return [problem] if problem else []

    def check_sequences(self):
        problems = []
        references = {
            "scene": ("Scene", self.scene_manager, "get"),
            "fade": ("Fade", self.fade_manager, "get"),
            "strobe": ("Strobe", self.strobe_manager, "get_id"),
        }

        for sequence in getattr(self.sequence_manager, "sequences", []) or []:
            if not isinstance(sequence, dict):
                continue
            title = f'Sequence "{self._name(sequence, "Unnamed sequence")}"'
            steps = sequence.get("steps", [])
            if not isinstance(steps, list):
                problems.append(self._problem(
                    "sequence_steps", title, "Sequence steps must be a list."
                ))
                continue
            for step in steps:
                problems.extend(self._check_action_references(
                    "sequence", title, step, references
                ))
        return problems

    def check_audio_sequences(self):
        manager = self.audio_sequence_manager
        if manager is None:
            return []

        problems = []
        references = {
            "scene": ("Scene", self.scene_manager, "get"),
            "fade": ("Fade", self.fade_manager, "get"),
            "strobe": ("Strobe", self.strobe_manager, "get_id"),
        }

        try:
            sequences = manager.list_sequences()
        except Exception as exc:
            return [self._problem(
                "audio_sequence_file",
                "Audio sequences",
                f"Could not list audio sequences: {exc}",
            )]

        for item in sequences:
            if not isinstance(item, dict):
                continue
            name = self._name(item, "Unnamed audio sequence")
            title = f'Audio sequence "{name}"'
            if item.get("error"):
                problems.append(self._problem(
                    "audio_sequence_file",
                    title,
                    "The audio sequence file is invalid or unreadable.",
                ))
                continue
            try:
                sequence = manager.load_sequence(item.get("id", name))
            except Exception:
                problems.append(self._problem(
                    "audio_sequence_file",
                    title,
                    "Could not load the audio sequence.",
                ))
                continue

            if not isinstance(sequence, dict):
                problems.append(self._problem(
                    "audio_sequence_file",
                    title,
                    "Audio sequence data must be an object.",
                ))
                continue

            actions = sequence.get("actions", [])
            if not isinstance(actions, list):
                problems.append(self._problem(
                    "audio_sequence_actions",
                    title,
                    "Audio sequence actions must be a list.",
                ))
                continue
            for action in actions:
                problems.extend(self._check_action_references(
                    "audio_sequence", title, action, references
                ))
        return problems

    def _audio_sequence_exists(self, target):
        manager = self.audio_sequence_manager
        if manager is None:
            return False
        try:
            manager.load_sequence(target)
            return True
        except Exception:
            return False

    def check_triggers(self):
        problems = []
        references = {
            "scene": ("Scene", self.scene_manager, "get"),
            "fade": ("Fade", self.fade_manager, "get"),
            "sequence": ("Sequence", self.sequence_manager, "get"),
            "strobe": ("Strobe", self.strobe_manager, "get_id"),
        }

        for trigger in getattr(self.trigger_manager, "triggers", []) or []:
            if not isinstance(trigger, dict):
                continue
            title = f'Trigger "{self._name(trigger, "Unnamed trigger")}"'
            actions = trigger.get("actions", [])
            if not isinstance(actions, list):
                problems.append(self._problem(
                    "trigger_actions", title, "Trigger actions must be a list."
                ))
                continue

            for action in actions:
                if not isinstance(action, dict):
                    problems.append(self._problem(
                        "trigger_action", title, "Action data is invalid."
                    ))
                    continue

                action_type = action.get("type")
                target = action.get("target")

                if action_type in ("keyboard", "audio_stop"):
                    continue

                if action_type == "dmx_clear":
                    operation = action.get("operation", "stop_all")
                    if operation not in ("stop_all", "clear_dmx"):
                        problems.append(self._problem(
                            "trigger_dmx_clear",
                            title,
                            f'Unknown DMX action "{operation}".',
                        ))
                    continue

                if action_type == "audio_sequence":
                    operation = action.get("operation", "start")
                    if operation not in ("start", "stop"):
                        problems.append(self._problem(
                            "trigger_audio_sequence",
                            title,
                            f'Unknown audio sequence operation "{operation}".',
                        ))
                        continue
                    if target is None or str(target).strip() == "":
                        problems.append(self._problem(
                            "trigger_audio_sequence",
                            title,
                            "Audio sequence reference is missing.",
                        ))
                    elif not self._audio_sequence_exists(target):
                        problems.append(self._problem(
                            "trigger_audio_sequence",
                            title,
                            f'Audio sequence "{target}" no longer exists.',
                            target,
                        ))
                    continue

                if action_type in ("audio_start",):
                    if target is None or str(target).strip() == "":
                        problems.append(self._problem(
                            "trigger_audio_sequence",
                            title,
                            "Audio sequence reference is missing.",
                        ))
                    elif not self._audio_sequence_exists(target):
                        problems.append(self._problem(
                            "trigger_audio_sequence",
                            title,
                            f'Audio sequence "{target}" no longer exists.',
                            target,
                        ))
                    continue

                if action_type not in references:
                    problems.append(self._problem(
                        "trigger_action",
                        title,
                        f'Unsupported action type "{action_type or "unknown"}".',
                    ))
                    continue

                label, manager, method = references[action_type]
                problem = self._target_problem(
                    f"trigger_{action_type}",
                    title,
                    target,
                    label,
                    manager,
                    method,
                )
                if problem:
                    problems.append(problem)
        return problems
