import threading
import time
import keyboard

class TriggerEngine:


    def __init__(
        self,
        trigger_manager,
        scene_manager,
        sequence_manager,
        dmx_manager,
        fade_manager,
        fade_engine,
        settings,
        show_controller,
        strobe_manager,
        socketio
    ):

        self.trigger_manager = trigger_manager
        self.scene_manager = scene_manager
        self.sequence_manager = sequence_manager
        self.dmx_manager = dmx_manager
        self.settings = settings
        self.fade_manager = fade_manager
        self.fade_engine = fade_engine
        self.show_controller = show_controller
        self.strobe_manager = strobe_manager
        self.socket = socketio

        self.running = False
        self.thread = None

        self.timing_running = False
        self.timing_start = 0
        self.timing_elapsed = 0
        self.last_trigger_time = None

        self.active_keys = set()



    def start(self):

        if self.running:
            return


        self.running = True

        print("TriggerEngine gestartet")


        self.thread = threading.Thread(
            target=self._loop,
            daemon=True
        )


        self.thread.start()



    def stop(self):

        self.running = False



    def _loop(self):

        while self.running:

            try:
                self.update()

            except Exception as e:
                print("!!! FEHLER IM TRIGGER-THREAD !!!")
                print(type(e).__name__, e)

            time.sleep(0.02)



    def update(self):

        # Keine Trigger im Edit Mode
        if self.settings.get("mode") != "show":

            self.active_keys.clear()

            self.timing_running = False
            self.timing_start = 0
            return


        for trigger in self.trigger_manager.triggers:


            if not trigger.get(
                "enabled",
                True
            ):
                continue



            if trigger.get(
                "type"
            ) != "keyboard":

                continue



            keys = trigger.get(
                "keys",
                []
            )


            if not keys:
                continue



            pressed = all(
                keyboard.is_pressed(key)
                for key in keys
            )


            trigger_id = trigger.get(
                "id"
            )



            # Taste gerade gedrückt

            if pressed:


                if trigger_id not in self.active_keys:


                    self.active_keys.add(
                        trigger_id
                    )


                    self.execute(
                        trigger
                    )



            # Taste losgelassen

            else:


                self.active_keys.discard(
                    trigger_id
                )

        # -------------------
        # Timing Trigger
        # -------------------

        if self.settings.get("mode") != "show":
            self.active_keys.discard("timing")

        else:

            record_key = self.settings.get_timing_global_playkey()

            if record_key:

                pressed = keyboard.is_pressed(
                    record_key
                )

                if pressed:

                    if "timing" not in self.active_keys:

                        self.active_keys.add(
                            "timing"
                        )

                        self.execute_timing()

                else:

                    self.active_keys.discard(
                        "timing"
                    )




    def set_audio_sequence_callbacks(self, start_callback, stop_callback):
        self.audio_sequence_start = start_callback
        self.audio_sequence_stop = stop_callback



        
    def execute(self, trigger):

        self.update_timing()

        print("Trigger:", trigger.get("name"))

        for action in trigger.get("actions", []):

            action_type = action.get("type")
            target = action.get("target")

            # -------------------
            # Scene
            # -------------------

            if action_type == "scene":

                scene = self.scene_manager.get(target)

                if not scene:
                    print(f"Scene not found: {target}")
                    continue

                print("Scene:", scene["name"])

                self.show_controller.stop_all(reset_dmx=False)
                self.show_controller.reset()

                self.dmx_manager.apply_scene(scene)

            # -------------------
            # Fade
            # -------------------

            elif action_type == "fade":

                fade = self.fade_manager.get(target)

                if not fade:
                    print(f"Fade not found: {target}")
                    continue

                self.show_controller.stop_all(reset_dmx=False)
                self.show_controller.reset()

                started = self.fade_engine.play(fade)

                print("Fade:", fade["name"])

                if not started:
                    print("Fade could not be started.")

            # -------------------
            # Strobe
            # -------------------

            elif action_type == "strobe":

                strobe = self.strobe_manager.get_id(target)

                if not strobe:
                    print(f"Strobe not found: {target}")
                    continue

                print("Strobe:", strobe["name"])

                self.show_controller.stop_all(reset_dmx=False)
                self.show_controller.reset()

                self.strobe_manager.start(strobe)

            # -------------------
            # Sequence
            # -------------------

            elif action_type == "sequence":

                sequence = self.sequence_manager.get(target)

                if not sequence:
                    print(f"Sequence not found: {target}")
                    continue

                print("Sequence:", sequence["name"])

                self.show_controller.stop_all(reset_dmx=False)
                self.show_controller.reset()

                self.sequence_manager.start(sequence)

            # -------------------
            # Audio Sequence
            # -------------------

            elif action_type == "audio_sequence":

                operation = action.get("operation", "start")

                if operation == "start":

                    audio_target = str(target or "").strip()

                    if not audio_target:
                        print("Audio sequence: No target specified.")
                        continue

                    callback = getattr(
                        self,
                        "audio_sequence_start",
                        None
                    )

                    if callback:
                        callback(audio_target)
                    else:
                        print("Audio sequence controller not connected.")

                elif operation == "stop":

                    callback = getattr(
                        self,
                        "audio_sequence_stop",
                        None
                    )

                    if callback:
                        callback(str(target or "").strip() or None)
                    else:
                        print("Audio sequence controller not connected.")

            # -------------------
            # DMX Clear / Stop
            # -------------------

            elif action_type == "dmx_clear":

                operation = action.get("operation", "stop_all")

                if operation == "clear_dmx":
                    result = self.dmx_manager.clear()
                    if result is False:
                        print("DMX clear failed: controller is not connected.")

                elif operation == "stop_all":
                    self.show_controller.stop_all(reset_dmx=False)
                    try:
                        callback = getattr(
                            self,
                            "audio_sequence_stop",
                            None
                        )
                        if callback:
                            callback()
                        else:
                            print("Audio sequence controller not connected.")
                    finally:
                        self.show_controller.reset()

                else:
                    print(f"Unknown DMX clear operation: {operation}")

            # -------------------
            # Keyboard
            # -------------------

            elif action_type == "keyboard":

                keys = action.get("keys", [])

                if keys:
                    self.simulate_keyboard(keys)

            # -------------------
            # Legacy Audio Start
            # -------------------

            elif action_type == "audio_start":

                audio_target = str(target or "").strip()

                if not audio_target:
                    print("Audio start: No target specified.")
                    continue

                callback = getattr(
                    self,
                    "audio_sequence_start",
                    None
                )

                if callback:
                    try:
                        print("Starting audio sequence:", audio_target)
                        callback(audio_target)
                    except Exception as exc:
                        print(f"Audio sequence start failed: {exc}")
                else:
                    print("Audio sequence controller not connected.")

            # -------------------
            # Legacy Audio Stop
            # -------------------

            elif action_type == "audio_stop":

                callback = getattr(
                    self,
                    "audio_sequence_stop",
                    None
                )

                if callback:
                    try:
                        print("Stopping audio sequence.")
                        callback()
                    except Exception as exc:
                        print(f"Audio sequence stop failed: {exc}")
                else:
                    print("Audio sequence controller not connected.")

            else:
                print(f"Unknown trigger action: {action_type}")



    def reset_timing(self):

        self.timing_running = False

        self.timing_start = 0

        self.timing_elapsed = 0

        self.last_trigger_time = None

        #self.socket.emit("timing_reset")
        print("Timing RESET")



    def update_timing(self):

        now = time.perf_counter()

        # Erster Trigger:
        # Nur Startpunkt setzen.
        if self.last_trigger_time is None:

            self.last_trigger_time = now

            print("Timing START")

            return


        # Zeit seit dem letzten Trigger
        self.timing_elapsed = (
            now - self.last_trigger_time
        )

        # Neuer Startpunkt für den nächsten Abstand
        self.last_trigger_time = now


        print(
            f"Timing: "
            f"{self.timing_elapsed:.3f} s"
        )



    def simulate_keyboard(self, keys):
        JS_TO_PYTHON_KEYS = {

            "MediaPlayPause": "play/pause media",
            "MediaTrackNext": "next track",
            "MediaTrackPrevious": "previous track",
            "MediaStop": "stop media",
            "AudioVolumeUp": "volume up",
            "AudioVolumeDown": "volume down",
            "AudioVolumeMute": "volume mute",

            "Control": "ctrl",
            "Shift": "shift",
            "Alt": "alt",
            "Meta": "windows",

            "Enter": "enter",
            "Escape": "esc",
            "ArrowUp": "up",
            "ArrowDown": "down",
            "ArrowLeft": "left",
            "ArrowRight": "right",
            "Backspace": "backspace",
            "Tab": "tab",
            "Space": "space",

            "mediaplaypause": "play/pause media",
            "mediatracknext": "next track",
            "mediatrackprevious": "previous track",
            "mediastop": "stop media",
            "audiovolumeup": "volume up",
            "audiovolumedown": "volume down",
            "audiovolumemute": "volume mute",

            "control": "ctrl",
            "shift": "shift",
            "alt": "alt",
            "meta": "windows",

            "enter": "enter",
            "escape": "esc",
            "arrowup": "up",
            "arrowdown": "down",
            "arrowleft": "left",
            "arrowright": "right",
            "backspace": "backspace",
            "tab": "tab",
            "space": "space"
        }

        translated_keys = []

        for key in keys:

            translated_key = JS_TO_PYTHON_KEYS.get(
                key,
                key.lower()
            )

            translated_keys.append(
                translated_key
            )

        if not translated_keys:
            return

        combination_string = "+".join(
            translated_keys
        )

        print(
            "Keyboard Simulation Combo:",
            combination_string
        )

        try:

            keyboard.press_and_release(
                combination_string
            )

        except Exception as e:

            print(
                f"Fehler bei Keyboard-Simulation: {e}"
            )

    
    def handle_midi_message(self, message):
        """Verarbeitet eingehende MIDI-Nachrichten und löst Trigger aus."""

        # MIDI-Trigger nur im Show-Modus ausführen
        if self.settings.get("mode") != "show":
            return

        # Für Version 1 nur Note-On berücksichtigen
        if message.type != "note_on":
            return

        # Note-On mit Velocity 0 gilt als Note-Off
        if message.velocity <= 0:
            return

        note = int(message.note)
        channel = int(message.channel)

        for trigger in list(self.trigger_manager.triggers):

            if not trigger.get("enabled", True):
                continue

            if trigger.get("type") != "midi":
                continue

            try:
                trigger_note = int(trigger.get("input", -1))
            except (TypeError, ValueError):
                continue

            # MIDI-Notennummer muss übereinstimmen
            if trigger_note != note:
                continue

            # Optionaler Kanalfilter:
            # Fehlt "channel", werden alle MIDI-Kanäle akzeptiert.
            trigger_channel = trigger.get("channel")

            if trigger_channel is not None:
                try:
                    if int(trigger_channel) != channel:
                        continue
                except (TypeError, ValueError):
                    continue

            print(
                f"[MIDI] Trigger '{trigger.get('name')}' "
                f"ausgelöst: Note {note}, Kanal {channel + 1}"
            )

            self.execute(trigger)
