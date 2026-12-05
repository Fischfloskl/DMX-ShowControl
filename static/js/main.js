import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';

console.log("Three.js Version:", THREE.REVISION);


// ============================================================
// GRUNDSETUP
// ============================================================

const sceneContainer =
    document.getElementById("scene");

const addTrussButton = document.getElementById("addTruss");

const scene =
    new THREE.Scene();

scene.background =
    new THREE.Color(0x101010);

let projectChanged = false;


const DMX_SEND_INTERVAL = 1000 / 60;

let lastSentDMXState = {};
let lastDMXSendTime = 0;
let liveDMXSendTimer = null;

function startLiveDMXSending() {
    if (liveDMXSendTimer !== null) return;

    liveDMXSendTimer = setInterval(() => {
        if (dmxMode !== "live" || !socket.connected) return;

        const currentDMXValues = buildVisualizerDMXState();
        sendVisualizerDMX(currentDMXValues);

    }, DMX_SEND_INTERVAL);
}

function stopLiveDMXSending() {
    if (liveDMXSendTimer === null) return;

    clearInterval(liveDMXSendTimer);
    liveDMXSendTimer = null;
}


// --------------------------------------------------
// Socket.IO / Live DMX
// --------------------------------------------------

const socket = io();

let liveDMXState = {};

socket.on("connect", () => {
    console.log("Visualizer: Socket.IO connected");
    if (dmxMode === "live") {
        lastSentDMXState = {};
    }
});

socket.on("disconnect", () => {
    console.log("Visualizer: Socket.IO disconnected");
});

let liveDMXUpdatePending = false;

socket.on("dmx_state", (state) => {

    // Always keep the newest DMX state
    liveDMXState = state || {};

    if (dmxMode !== "live" || liveDMXUpdatePending) {
        return;
    }

    liveDMXUpdatePending = true;

    requestAnimationFrame(() => {

        liveDMXUpdatePending = false;

        if (dmxMode === "live") {
            applyLiveDMXToFixtures();
        }

    });

});

// ============================================================
// KAMERA
// ============================================================

const camera =
    new THREE.PerspectiveCamera(

        50,

        sceneContainer.clientWidth /
        sceneContainer.clientHeight,

        0.1,

        1000
    );

camera.position.set(
    11,
    8.5,
    15
);


// ============================================================
// WARNUNG BEIM SCHLIESSEN
// ============================================================

window.addEventListener(
    "beforeunload",
    event => {

        if (!projectChanged) {
            return;
        }

        event.preventDefault();

        event.returnValue = "";

    }
);


// ============================================================
// MOBILE / TABLET WARNUNG
// ============================================================

const isMobile =
    /Android|iPhone|iPad|iPod|Windows Phone/i.test(navigator.userAgent) ||
    window.innerWidth < 1200;

if (isMobile) {

    const warning =
        document.getElementById("desktopWarning");

    if (warning) {
        warning.style.display = "flex";
    }
}


// ============================================================
// RENDERER
// ============================================================

const renderer =
    new THREE.WebGLRenderer({

        antialias: true

    });

renderer.setPixelRatio(
    window.devicePixelRatio
);

renderer.setSize(

    sceneContainer.clientWidth,

    sceneContainer.clientHeight

);

renderer.shadowMap.enabled = true;

sceneContainer.appendChild(
    renderer.domElement
);


// ============================================================
// ORBIT CONTROLS
// ============================================================

const controls =
    new OrbitControls(
        camera,
        renderer.domElement
    );

controls.target.set(
    0,
    3,
    0
);

controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = Math.PI * 0.495;
controls.minDistance = 2;
controls.maxDistance = 80;


// ============================================================
// TRANSFORM CONTROLS
// ============================================================

const transformControls =
    new TransformControls(
        camera,
        renderer.domElement
    );

transformControls.setMode("translate");
transformControls.setSpace("world");
transformControls.setSize(0.9);

// Positions-Snap: 10 cm
const POSITION_SNAP = 0.1;

// Rotations-Snap: 45 Grad
const ROTATION_SNAP =
    THREE.MathUtils.degToRad(5);

transformControls.setTranslationSnap(
    POSITION_SNAP
);

transformControls.setRotationSnap(
    ROTATION_SNAP
);

scene.add(
    transformControls.getHelper()
);


// ============================================================
// TRANSFORM / ORBIT ZUSAMMENARBEIT
// ============================================================

transformControls.addEventListener(
    "dragging-changed",
    event => {

        controls.enabled =
            !event.value;


        if (event.value) {

            beginUndoAction();

        } else {

            endUndoAction();

        }

    }
);


// ============================================================
// GRUNDBELEUCHTUNG
// ============================================================

const ambientLight =
    new THREE.AmbientLight(
        0xffffff,
        0
    );

scene.add(
    ambientLight
);


const roomLight =
    new THREE.DirectionalLight(
        0xffffff,
        0.3
    );

roomLight.position.set(
    5,
    10,
    5
);

roomLight.castShadow = true;

scene.add(
    roomLight
);


// ============================================================
// UNIVERSUM
// ============================================================

let universeSize = 30;


// ============================================================
// BODEN
// ============================================================

const floorMaterial =
    new THREE.MeshStandardMaterial({

        color: 0x292929,

        roughness: 0.8

    });


const floor =
    new THREE.Mesh(

        new THREE.PlaneGeometry(
            universeSize,
            universeSize
        ),

        floorMaterial

    );

floor.rotation.x =
    -Math.PI / 2;

floor.receiveShadow = true;

scene.add(
    floor
);


// ============================================================
// RASTER
// ============================================================

let grid =
    new THREE.GridHelper(

        universeSize,

        universeSize,

        0x555555,

        0x333333

    );

grid.position.y =
    0.01;

scene.add(
    grid
);


// ============================================================
// UNIVERSUM GRÖSSE ÄNDERN
// ============================================================

function updateUniverseSize(
    size
) {

    universeSize =
        size;


    // ----------------------------------------
    // Boden
    // ----------------------------------------

    floor.geometry.dispose();

    floor.geometry =
        new THREE.PlaneGeometry(
            universeSize,
            universeSize
        );


    // ----------------------------------------
    // Raster
    // ----------------------------------------

    scene.remove(
        grid
    );

    grid.geometry.dispose();

    if (Array.isArray(grid.material)) {

        grid.material.forEach(
            material => material.dispose()
        );

    } else {

        grid.material.dispose();

    }


    grid =
        new THREE.GridHelper(

            universeSize,

            Math.round(universeSize),

            0x555555,

            0x333333

        );

    grid.position.y =
        0.01;

    scene.add(
        grid
    );
}


// ============================================================
// ACHSEN
// ============================================================

const axes =
    new THREE.AxesHelper(2);

scene.add(
    axes
);


// ============================================================
// FIXTURE STORAGE
// ============================================================

let fixtures = [];

let selectedFixture = null;

let fixtureCounter = 0;

let copiedSettings = null;

// Zusätzliche Bühnenobjekte
let stageObjects = [];

let selectedStageObject = null;

let stageObjectCounter = 0;

let trusses = [];

let trussCounter = 0;

let selectedTruss = null;

let selectedHelper = null;

// ============================================================
// UNDO / REDO
// ============================================================

let undoStack = [];

let redoStack = [];

const MAX_UNDO_STEPS = 50;

let historyActionOpen = false;


// ============================================================
// POSITIONS-INPUTS
// ============================================================

const xInput =
    document.getElementById("xInput");

const yInput =
    document.getElementById("yInput");

const zInput =
    document.getElementById("zInput");


// ============================================================
// GLOBAL BEAM
// ============================================================

let globalBeamLength = 5;

let globalBeamsVisible = true;


function getDeviceDefinition(deviceId) {

    return availableDevices.find(

        device => String(device.name) === String(deviceId)

    ) || null;
}

function getVisualizerChannelFunctions(device) {
    const configured = device?.visualizer?.channel_functions;
    if (Array.isArray(configured) && configured.length) return configured;

    const names = device?.channel_names;
    if (Array.isArray(names) && names.length) {
        return names.map((name, index) => {
            const label = String(name || "").trim().toLowerCase();
            if (/\bpan\b/.test(label)) return "pan";
            if (/\btilt\b/.test(label)) return "tilt";
            const color = label.match(/\b([rgbw])\b/);
            if (color) return `${color[1]}${/beam|spot/.test(label) ? 2 : 1}`;
            return device?.channel_functions?.[index] || "Fader";
        });
    }
    return device?.channel_functions || [];
}

function getColorRGB(color) {
    const hex = String(color || "#000000").replace("#", "");

    if (!/^[0-9a-fA-F]{6}$/.test(hex)) {
        return { r: 0, g: 0, b: 0 };
    }

    return {
        r: parseInt(hex.substring(0, 2), 16),
        g: parseInt(hex.substring(2, 4), 16),
        b: parseInt(hex.substring(4, 6), 16)
    };
}


function angleToDMX(angle, settings) {
    const min = Number(settings?.start_angle ?? 0);
    let max = Number(settings?.end_angle ?? 450);
    if (!Number.isFinite(max) || max === min) max = 450;

    let value = (Number(angle) - min) / (max - min || 1) * 255;

    value = Math.max(0, Math.min(255, value));

    if (settings?.invert === true) {
        value = 255 - value;
    }

    return Math.round(value);
}

function buildVisualizerDMXState() {
    const values = {};

    fixtures.forEach(fixture => {
        if (!Array.isArray(fixture.devices)) return;

        fixture.devices.forEach(assignment => {
            const definition = getDeviceDefinition(assignment.device_id);
            if (!definition) return;

            const startChannel = Number(definition.start_channel ?? 1);

            const functions = getVisualizerChannelFunctions(definition);

            functions.forEach((channelFunction, index) => {
                const functionName = String(channelFunction)
                    .trim()
                    .toLowerCase();

                const localChannel = index + 1;
                const globalChannel = startChannel + index;

                let value = assignment.channels?.[localChannel];

                // Pan
                if (functionName === "pan") {
                    value = angleToDMX(
                        fixture.pan,
                        definition.physical?.pan
                    );
                }

                // Tilt
                else if (functionName === "tilt") {
                    value = angleToDMX(
                        fixture.tilt,
                        definition.physical?.tilt
                    );
                }

                // Intensity / Dimmer
                else if (
                    functionName === "dimmer" ||
                    functionName === "intensity"
                ) {
                    value = assignment.channels?.[localChannel] ?? 0;
                }

                // RGB color channels
                else {
                    const match = functionName.match(/^([rgbw])(\d+)$/);

                    if (match) {
                        const colorChannel = match[1];
                        const zone = Number(match[2]);

                        const color = zone === 2
                            ? (fixture.colorBeam || fixture.color)
                            : (fixture.colorWash || fixture.color);

                        const rgb = getColorRGB(color);

                        if (colorChannel === "r") value = rgb.r;
                        if (colorChannel === "g") value = rgb.g;
                        if (colorChannel === "b") value = rgb.b;

                        if (colorChannel === "w") {
                            value = assignment.channels?.[localChannel] ?? 0;
                        }
                    }
                }

                if (value === undefined || value === null) return;

                value = Number(value);

                if (!Number.isFinite(value)) return;

                values[globalChannel] = Math.max(
                    0,
                    Math.min(255, Math.round(value))
                );
            });
        });
    });

    return values;
}

function sendVisualizerDMX(values) {
    if (dmxMode !== "live" || !socket.connected) return;

    const changed = {};

    for (const [channel, value] of Object.entries(values)) {
        const ch = Number(channel);
        const val = Number(value);

        if (!Number.isInteger(ch) || ch < 1 || ch > 512) continue;
        if (!Number.isFinite(val)) continue;

        const clamped = Math.max(0, Math.min(255, Math.round(val)));

        if (lastSentDMXState[ch] !== clamped) {
            changed[ch] = clamped;
        }
    }

    if (Object.keys(changed).length === 0) return;

    socket.emit("visualizer_dmx_update", changed);

    Object.assign(lastSentDMXState, changed);
}

function sendVisualizerDMXNow() {
    if (!socket.connected) {
        dmxModeStatus.textContent = "No connection to the DMX controller";
        return;
    }
    const values = buildVisualizerDMXState();
    if (Object.keys(values).length === 0) {
        dmxModeStatus.textContent = "No DMX channels are assigned";
        return;
    }
    // Bypass delta filtering so the controller receives a complete snapshot.
    socket.emit("visualizer_dmx_update", values);
    Object.assign(lastSentDMXState, values);
    dmxModeStatus.textContent = `DMX snapshot sent (${Object.keys(values).length} channels)`;
}


// ============================================================
// DMX MODE CONTROL
// ============================================================

let dmxMode = "manual";

const manualModeButton =
    document.getElementById("manualMode");

const liveModeButton =
    document.getElementById("liveMode");

const dmxModeStatus =
    document.getElementById("dmxModeStatus");

const manualControls = [
    "pan",
    "tilt",
    "color",
    "washColor",
    "beamColor",
    "intensity",
    "beamAngle",
    "washAngle",
    "twinBeamAngle"
];

function setDMXMode(mode) {
    dmxMode = mode;
    const isLive = mode === "live";

    manualModeButton.classList.toggle("active", !isLive);
    liveModeButton.classList.toggle("active", isLive);

    dmxModeStatus.textContent = isLive
        ? "Live DMX Control"
        : "Manual Control";

    if (isLive) {
        applyLiveDMXToFixtures();

        // Force a complete initial synchronization
        lastSentDMXState = {};

        startLiveDMXSending();
    } else {
        stopLiveDMXSending();
    }
}

// Button events

manualModeButton.addEventListener(
    "click",
    () => setDMXMode("manual")
);

liveModeButton.addEventListener(
    "click",
    () => setDMXMode("live")
);

document.getElementById("sendDmxNow")?.addEventListener("click", sendVisualizerDMXNow);


// Initial mode

setDMXMode("manual");
// ============================================================
// LIVE DMX -> FIXTURE MAPPING
// ============================================================

function getPhysicalAngle(device, axis, dmxValue) {

    const settings =
        device.physical?.[axis] || {};

    let value = dmxValue;

    if (settings.invert === true) {
        value = 255 - value;
    }

    const startAngle =
        Number(settings.start_angle ?? 0);

    let endAngle = Number(settings.end_angle ?? 0);
    if (!Number.isFinite(endAngle) || endAngle === startAngle) {
        endAngle = axis === "pan" ? 540 : 270;
    }

    return startAngle +
        (endAngle - startAngle) * (value / 255);
}


function applyLiveDMXToFixtures() {

    if (!Array.isArray(fixtures)) {
        return;
    }

    // Read one DMX channel safely
    function getDMXValue(channel) {

        const rawValue = liveDMXState[channel];

        if (rawValue === undefined) {
            return null;
        }

        const value = Number(rawValue);

        if (!Number.isFinite(value)) {
            return null;
        }

        return Math.max(0, Math.min(255, value));
    }


    // Convert RGBW channels into a CSS color.
    // White is added to all three RGB components.
    function getZoneColor(functions, startChannel, zone) {

        const components = {
            r: 0,
            g: 0,
            b: 0,
            w: 0
        };

        let hasData = false;

        functions.forEach((channelFunction, index) => {

            const functionName =
                String(channelFunction).trim().toUpperCase();

            const match = functionName.match(/^([RGBW])(\d+)$/);

            if (!match || Number(match[2]) !== zone) {
                return;
            }

            const channel = startChannel + index;
            const value = getDMXValue(channel);

            if (value === null) {
                return;
            }

            components[match[1].toLowerCase()] = value;
            hasData = true;
        });

        if (!hasData) {
            return null;
        }

        const r = Math.min(255, components.r + components.w);
        const g = Math.min(255, components.g + components.w);
        const b = Math.min(255, components.b + components.w);

        const toHex = value =>
            Math.round(value).toString(16).padStart(2, "0");

        return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
    }


    fixtures.forEach(fixture => {

        if (!Array.isArray(fixture.devices)) {
            return;
        }

        let changed = false;

        fixture.devices.forEach(assignment => {

            const definition =
                getDeviceDefinition(assignment.device_id);

            if (!definition) {
                return;
            }

            const functions = getVisualizerChannelFunctions(definition);

            // Always use the device's configured start address
            const startChannel =
                Number(definition.start_channel ?? 1);

            functions.forEach((channelFunction, index) => {

                const functionName =
                    String(channelFunction).trim().toLowerCase();

                if (
                    functionName !== "pan" &&
                    functionName !== "tilt"
                ) {
                    return;
                }

                const dmxChannel = startChannel + index;
                const value = getDMXValue(dmxChannel);

                if (value === null) {
                    return;
                }

                const angle = getPhysicalAngle(
                    definition,
                    functionName,
                    value
                );

                if (functionName === "pan" && fixture.pan !== angle) {
                    fixture.pan = angle;
                    changed = true;
                }

                if (functionName === "tilt" && fixture.tilt !== angle) {
                    fixture.tilt = angle;
                    changed = true;
                }
            });


            // TwinBeam color zones
            if (fixture.type === "twinbeam") {

                const washColor =
                    getZoneColor(functions, startChannel, 1);

                const beamColor =
                    getZoneColor(functions, startChannel, 2);

                if (
                    washColor !== null &&
                    fixture.colorWash !== washColor
                ) {
                    fixture.colorWash = washColor;
                    changed = true;
                }

                if (
                    beamColor !== null &&
                    fixture.colorBeam !== beamColor
                ) {
                    fixture.colorBeam = beamColor;
                    changed = true;
                }
            }

        });

        if (changed) {
            fixture.update();
        }

    });
}

// ============================================================
// DMX DEVICE HINZUFÜGEN
// ============================================================

document.getElementById(
    "addDevice"
).addEventListener(

    "click",

    () => {

        if (!selectedFixture) {

            alert(
                "Please select a fixture first."
            );

            return;

        }


        const select =
            document.getElementById(
                "deviceSelect"
            );


        const deviceName = String(select.value || "");


        if (!deviceName) {

            alert(
                "Please select a Device."
            );

            return;

        }


        const definition =
            getDeviceDefinition(
                deviceName
            );


        if (!definition) {

            return;

        }


        beginUndoAction();


        const channels = {};


        for (
            let i = 1;
            i <= definition.channels;
            i++
        ) {

            channels[i] =
                0;

        }


        selectedFixture.devices.push({

            device_id:
                definition.name,

            start_channel:
                definition.start_channel ?? 1,

            channels:
                channels

        });


        renderDeviceAssignments();

        markProjectChanged();

        endUndoAction();


        select.value = "";
    }

);



// ============================================================
// DMX DEVICES ANZEIGEN
// ============================================================


function renderDeviceAssignments() {

    const container = document.getElementById(
        "deviceAssignments"
    );

    container.innerHTML = "";

    if (!selectedFixture) {
        return;
    }

    // Functions that are controlled by the visualizer
    // or are not meant to have a manual fader.
    const excludedFunctions = [
        "disabled",
        "pan",
        "tilt",
        "dimmer",
        "beamangle",
        "beam_angle",
        "beam angle"
    ];

    // RGB / RGBW zones, e.g. R1, G1, B1, W1, R2...
    const isRGBZone = functionName => {
        return /^[rgbw]\d+$/.test(functionName);
    };

    selectedFixture.devices.forEach(
        (assignment, deviceIndex) => {

            const definition = getDeviceDefinition(
                assignment.device_id
            );

            if (!definition) {
                return;
            }

            // Ensure channel storage exists
            if (
                !assignment.channels ||
                typeof assignment.channels !== "object"
            ) {
                assignment.channels = {};
            }

            const wrapper = document.createElement("div");
            wrapper.className = "device-assignment";


            // ----------------------------------------
            // HEADER
            // ----------------------------------------

            const header = document.createElement("div");
            header.className = "device-header";

            const title = document.createElement("strong");
            title.textContent = definition.name;

            const removeButton = document.createElement("button");
            removeButton.textContent = "×";
            removeButton.title = "Remove device";

            removeButton.addEventListener("click", () => {

                beginUndoAction();

                selectedFixture.devices.splice(
                    deviceIndex,
                    1
                );

                renderDeviceAssignments();

                markProjectChanged();

                endUndoAction();

            });

            header.appendChild(title);
            header.appendChild(removeButton);

            wrapper.appendChild(header);


            // ----------------------------------------
            // CHANNEL FUNCTIONS
            // ----------------------------------------

            const channelFunctions =
                definition.visualizer?.channel_functions ||
                definition.channel_functions ||
                [];

            const channelsContainer = document.createElement("div");
            channelsContainer.className = "device-channels";

            let visibleChannels = 0;

            for (
                let index = 0;
                index < definition.channels;
                index++
            ) {

                const functionName = String(
                    channelFunctions[index] ?? "Disabled"
                ).trim().toLowerCase();

                // Skip functions controlled elsewhere
                if (
                    excludedFunctions.includes(functionName) ||
                    isRGBZone(functionName)
                ) {
                    continue;
                }

                const channel = index + 1;

                if (
                    assignment.channels[channel] === undefined
                ) {
                    assignment.channels[channel] = 0;
                }

                visibleChannels++;


                // ----------------------------------------
                // FADER ROW
                // ----------------------------------------

                const row = document.createElement("div");
                row.className = "device-channel";

                row.style.display = "flex";
                row.style.flexDirection = "column";
                row.style.alignItems = "stretch";
                row.style.gap = "3px";
                row.style.marginBottom = "10px";


                // Label
                const labelRow = document.createElement("div");

                labelRow.style.display = "flex";
                labelRow.style.justifyContent = "space-between";
                labelRow.style.alignItems = "center";


                const name = document.createElement("span");
                name.className = "device-channel-name";

                name.textContent =
                    definition.channel_names?.[index] ||
                    functionName ||
                    `Channel ${channel}`;


                const value = document.createElement("span");
                value.className = "device-channel-number";

                value.textContent =
                    assignment.channels[channel];


                labelRow.appendChild(name);
                labelRow.appendChild(value);


                // Slider
                const slider = document.createElement("input");

                slider.type = "range";
                slider.min = "0";
                slider.max = "255";
                slider.step = "1";

                slider.value =
                    assignment.channels[channel];

                slider.style.width = "100%";


                slider.addEventListener("focus", () => {
                    beginUndoAction();
                });

                slider.addEventListener("blur", () => {
                    endUndoAction();
                });

                slider.addEventListener("input", () => {

                    const newValue = Number(slider.value);

                    assignment.channels[channel] = newValue;

                    value.textContent = newValue;

                    markProjectChanged();

                });


                row.appendChild(labelRow);
                row.appendChild(slider);

                channelsContainer.appendChild(row);

            }


            // ----------------------------------------
            // EMPTY STATE
            // ----------------------------------------

            if (visibleChannels === 0) {

                const emptyMessage = document.createElement("div");

                emptyMessage.textContent =
                    "No additional channels available.";

                emptyMessage.style.fontSize = "12px";
                emptyMessage.style.color = "#777";
                emptyMessage.style.padding = "5px 0";

                channelsContainer.appendChild(emptyMessage);

            }


            wrapper.appendChild(channelsContainer);

            container.appendChild(wrapper);

        }
    );
}



// ============================================================
// MOVING HEAD KLASSE
// ============================================================


class MovingHead {

    constructor(id, position = new THREE.Vector3(), type = "moving_head") {
        this.id = id;
        this.type = type;
        this.devices = [];
        this.size = { w: type === "led_bar" ? 1.2 : 0.4, h: 0.5, d: 0.4 };

        this.pan = 0;
        this.tilt = 0;
        this.color = type === "static_lamp" ? "#ffd9a0" : "#ffffff";

        // Independent TwinBeam colors
        this.colorWash = "#ffffff";
        this.colorBeam = "#ffffff";
        this.intensity = 5;
        this.angle = type === "led_bar" ? 40 : (type === "static_lamp" ? 26 : 20);
        this.beamAngleWash = 25;
        this.beamAngleBeam = 10;

        this.group = new THREE.Group();
        this.group.position.copy(position);
        this.group.userData.elementId = this.id;
        scene.add(this.group);

        const bodyMat = new THREE.MeshStandardMaterial({
            color: 0x2c313a, metalness: 0.78, roughness: 0.36
        });
        const darkMat = new THREE.MeshStandardMaterial({
            color: 0x12161b, metalness: 0.45, roughness: 0.62
        });
        this.lensMaterial = new THREE.MeshStandardMaterial({
            color: new THREE.Color(this.color),
            emissive: new THREE.Color(this.color),
            emissiveIntensity: 2,
            roughness: 0.4,
            metalness: 0
        });

        this.panGroup = new THREE.Group();
        this.tiltGroup = new THREE.Group();

        let lensY = -0.3;

        if (type === "moving_head" || type === "twinbeam") {
            const plate = new THREE.Mesh(
                new THREE.CylinderGeometry(0.17, 0.19, 0.11, 22), darkMat
            );
            plate.position.y = -0.055;
            this.group.add(plate);

            this.panGroup.position.y = -0.11;
            this.group.add(this.panGroup);

            for (const sx of [-1, 1]) {
                const arm = new THREE.Mesh(
                    new THREE.BoxGeometry(0.05, 0.3, 0.13), bodyMat
                );
                arm.position.set(sx * 0.155, -0.14, 0);
                this.panGroup.add(arm);
            }

            this.tiltGroup.position.set(0, -0.28, 0);
            this.panGroup.add(this.tiltGroup);

            const head = new THREE.Mesh(
                new THREE.CylinderGeometry(0.105, 0.125, 0.28, 22), bodyMat
            );
            head.position.y = 0;
            this.tiltGroup.add(head);

            const ring = new THREE.Mesh(
                new THREE.TorusGeometry(0.108, 0.012, 8, 22), darkMat
            );
            ring.rotation.x = Math.PI / 2;
            ring.position.y = -0.108;//-0.278
            this.tiltGroup.add(ring);

            lensY = -0.082;//-0.282

        } else if (type === "static_lamp") {
            const bracket = new THREE.Mesh(
                new THREE.BoxGeometry(0.18, 0.075, 0.1), darkMat
            );
            bracket.position.y = -0.038;
            this.group.add(bracket);

            this.panGroup.position.y = -0.075;
            this.group.add(this.panGroup);
            this.panGroup.add(this.tiltGroup);

            const can = new THREE.Mesh(
                new THREE.CylinderGeometry(0.125, 0.148, 0.3, 22), bodyMat
            );
            can.position.y = -0.16;
            this.tiltGroup.add(can);

            const shade = new THREE.Mesh(
                new THREE.CylinderGeometry(0.152, 0.16, 0.045, 22), darkMat
            );
            shade.position.y = -0.3;
            this.tiltGroup.add(shade);

            lensY = -0.325;

        } else if (type === "led_bar") {
            const w = this.size.w;
            this.beamWidthFactor = 2.4;

            const bar = new THREE.Mesh(
                new THREE.BoxGeometry(w, 0.1, 0.13), bodyMat
            );
            bar.position.y = -0.05;
            this.group.add(bar);

            this.panGroup.position.y = -0.1;
            this.group.add(this.panGroup);
            this.panGroup.add(this.tiltGroup);

            const strip = new THREE.Mesh(
                new THREE.BoxGeometry(w * 0.94, 0.028, 0.085), this.lensMaterial
            );
            strip.position.y = -0.008;
            this.tiltGroup.add(strip);

            lensY = -0.026;

        } else {
            throw new Error(`Unsupported fixture type: ${type}`);
        }

        this.lens = new THREE.Mesh(
            new THREE.CircleGeometry(type === "led_bar" ? 0.05 : 0.1, 26),
            this.lensMaterial
        );
        this.lens.rotation.x = Math.PI / 2;
        this.lens.position.y = lensY;
        this.lens.visible = type !== "led_bar";
        this.tiltGroup.add(this.lens);

        this.beamOriginY = lensY;
        this.beam = this.createBeam();
        this.tiltGroup.add(this.beam);

        this.light = new THREE.SpotLight(
            0xffffff,
            this.intensity,
            globalBeamLength,
            THREE.MathUtils.degToRad(this.angle) / 2,
            0.45,
            0
        );
        this.light.castShadow = true;
        this.light.position.set(0, lensY, 0);
        this.tiltGroup.add(this.light);

        this.lightTarget = new THREE.Object3D();
        this.lightTarget.position.set(0, lensY - globalBeamLength, 0);
        this.tiltGroup.add(this.lightTarget);
        this.light.target = this.lightTarget;

        // --------------------------------------------------
        // TWIN BEAM - TWO OPPOSING EMITTERS
        // --------------------------------------------------

        this.twinEmitters = [];

        if (this.type === "twinbeam") {

            this.beam.visible = false;
            this.light.visible = false;
            this.lens.visible = false;

            this.twinEmitters.push(
                this.createTwinEmitter(
                    "wash",
                    0,
                    -0.14,
                    this.beamAngleWash,
                    false
                )
            );

            this.twinEmitters.push(
                this.createTwinEmitter(
                    "beam",
                    0,
                    -0.14,
                    this.beamAngleBeam,
                    true
                )
            );
        }

        this.beamLengthCache = globalBeamLength;
        this.beamAngleCache = this.angle;
        this.update();
    }
    createTwinEmitter(name, x, y, angle, flipped) {

        const emitterGroup = new THREE.Group();

        emitterGroup.position.set(x, y, 0);

        if (flipped) {
            emitterGroup.rotation.z = Math.PI;
        }

        const initialColor = name === "wash"
            ? this.colorWash
            : this.colorBeam;

        const lensMaterial = new THREE.MeshStandardMaterial({
            color: new THREE.Color(initialColor),
            emissive: new THREE.Color(initialColor),
            emissiveIntensity: 2,
            roughness: 0.4,
            metalness: 0
        });

        const lens = new THREE.Mesh(
            new THREE.CircleGeometry(0.09, 26),
            lensMaterial
        );

        lens.rotation.x = Math.PI / 2;
        emitterGroup.add(lens);

        const beam = this.createBeam(angle, 0);

        beam.material.uniforms.uColor.value.set(initialColor);

        emitterGroup.add(beam);

        const light = new THREE.SpotLight(
            new THREE.Color(initialColor),
            this.intensity,
            globalBeamLength,
            THREE.MathUtils.degToRad(angle) / 2,
            0.45,
            0
        );

        light.position.set(0, 0, 0);
        emitterGroup.add(light);

        const target = new THREE.Object3D();

        target.position.set(0, -globalBeamLength, 0);

        emitterGroup.add(target);
        light.target = target;

        this.tiltGroup.add(emitterGroup);

        return {
            name,
            group: emitterGroup,
            lensMaterial,
            beam,
            light,
            target,
            angle,
            beamLengthCache: globalBeamLength,
            beamAngleCache: angle
        };
    }

    updateTwinBeam() {

        this.tiltGroup.updateWorldMatrix(true, true);

        for (const emitter of this.twinEmitters) {

            const colorHex = emitter.name === "wash"
                ? this.colorWash
                : this.colorBeam;

            const color = new THREE.Color(colorHex);

            // Lens color
            emitter.lensMaterial.color.copy(color);
            emitter.lensMaterial.emissive.copy(color);

            emitter.lensMaterial.emissiveIntensity =
                0.8 + Math.max(0, this.intensity) * 0.6;

            // Beam color
            emitter.beam.material.uniforms.uColor.value.copy(color);

            emitter.beam.material.uniforms.uOpacity.value =
                Math.min(1.15, Math.max(0, this.intensity / 5));

            // Spotlight color
            emitter.light.color.copy(color);
            emitter.light.intensity = this.intensity;

            emitter.light.angle =
                THREE.MathUtils.degToRad(emitter.angle) / 2;

            const maxLength = Math.max(0.1, globalBeamLength);

            if (
                emitter.beamLengthCache !== globalBeamLength ||
                emitter.beamAngleCache !== emitter.angle
            ) {

                const oldGeometry = emitter.beam.geometry;

                const radius = Math.max(
                    0.05,
                    Math.tan(
                        THREE.MathUtils.degToRad(emitter.angle) / 2
                    ) * maxLength
                );

                const geometry = new THREE.CylinderGeometry(
                    0.035,
                    radius,
                    maxLength,
                    26,
                    1,
                    true
                );

                geometry.translate(0, -maxLength / 2, 0);

                emitter.beam.geometry = geometry;

                oldGeometry.dispose();

                emitter.beamLengthCache = globalBeamLength;
                emitter.beamAngleCache = emitter.angle;
            }

            emitter.group.updateWorldMatrix(true, false);

            const origin = new THREE.Vector3(0, 0, 0);
            emitter.group.localToWorld(origin);

            const direction = new THREE.Vector3(0, -1, 0)
                .transformDirection(emitter.group.matrixWorld);

            let beamLength = maxLength;

            if (direction.y < -0.0001) {

                const distanceToFloor = (0 - origin.y) / direction.y;

                if (distanceToFloor >= 0) {
                    beamLength = Math.min(maxLength, distanceToFloor);
                }
            }

            beamLength = Math.max(0, beamLength);

            const ratio = beamLength / maxLength;

            emitter.beam.scale.set(ratio, ratio, ratio);

            emitter.beam.visible =
                globalBeamsVisible &&
                beamLength > 0 &&
                this.intensity > 0;

            emitter.light.distance = beamLength;
            emitter.light.position.set(0, 0, 0);

            emitter.target.position.set(0, -beamLength, 0);

            emitter.light.visible = this.intensity > 0;
        }
    }

    createBeam(angle = this.angle, originY = this.beamOriginY) {
        const length = Math.max(0.1, globalBeamLength);
        const radius = Math.max(
            0.05,
            Math.tan(
                THREE.MathUtils.degToRad(
                    Math.min(160, angle || 20)
                ) / 2
            ) * length
        );
        const geometry = new THREE.CylinderGeometry(0.035, radius, length, 26, 1, true);
        geometry.translate(0, -length / 2, 0);

        const material = new THREE.ShaderMaterial({
            uniforms: {
                uColor: { value: new THREE.Color(this.color) },
                uOpacity: { value: 1 }
            },
            vertexShader: `
                varying float vY;
                void main() {
                    vY = uv.y;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: `
                uniform vec3 uColor;
                uniform float uOpacity;
                varying float vY;
                void main() {
                    float fade = pow(clamp(vY, 0.0, 1.0), 1.7);
                    vec3 col = uColor * (0.35 + 0.9 * vY);
                    gl_FragColor = vec4(col, fade * 0.5 * uOpacity);
                }
            `,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide
        });

        const beam = new THREE.Mesh(geometry, material);
        beam.position.set(0, originY, 0);
        beam.frustumCulled = false;
        beam.raycast = () => {};
        if (this.type === "led_bar") beam.scale.x = this.beamWidthFactor || 2.4;
        return beam;
    }

    update() {
        // Base44's local fixture coordinate system: beam points down local -Y.
        this.panGroup.rotation.y = THREE.MathUtils.degToRad(this.pan);
        this.tiltGroup.rotation.x = THREE.MathUtils.degToRad(this.tilt);
        if (this.type === "twinbeam") {
            this.updateTwinBeam();
            return;
        }

        const color = new THREE.Color(this.color);
        this.light.color.copy(color);
        this.lensMaterial.color.copy(color);
        this.lensMaterial.emissive.copy(color);
        this.lensMaterial.emissiveIntensity = 0.8 + Math.max(0, this.intensity) * 0.6;

        this.light.intensity = this.intensity;
        this.light.angle = THREE.MathUtils.degToRad(this.angle) / 2;

        if (this.beamAngleCache !== this.angle || this.beamLengthCache !== globalBeamLength) {
            const oldGeometry = this.beam.geometry;
            const length = Math.max(0.1, globalBeamLength);
            const radius = Math.max(
                0.05,
                Math.tan(THREE.MathUtils.degToRad(Math.min(160, this.angle || 20)) / 2) * length
            );
            const geometry = new THREE.CylinderGeometry(0.035, radius, length, 26, 1, true);
            geometry.translate(0, -length / 2, 0);
            this.beam.geometry = geometry;
            oldGeometry.dispose();
            this.beamAngleCache = this.angle;
            this.beamLengthCache = globalBeamLength;
        }

        // Keep the project's existing floor cutoff, now along Base44's -Y beam axis.
        const maxLength = Math.max(0.1, globalBeamLength);
        this.tiltGroup.updateWorldMatrix(true, false);

        const origin = new THREE.Vector3(0, this.beamOriginY, 0);
        this.tiltGroup.localToWorld(origin);

        const direction = new THREE.Vector3(0, -1, 0)
            .transformDirection(this.tiltGroup.matrixWorld);

        let beamLength = maxLength;
        if (direction.y < -0.0001) {
            const distanceToFloor = (0 - origin.y) / direction.y;
            if (distanceToFloor >= 0) beamLength = Math.min(maxLength, distanceToFloor);
        }
        beamLength = Math.max(0, beamLength);

        const ratio = beamLength / maxLength;
        this.beam.visible = globalBeamsVisible && beamLength > 0;
        this.beam.scale.set(
            (this.type === "led_bar" ? 2.4 : 1) * ratio,
            ratio,
            ratio
        );

        this.light.distance = beamLength;
        this.light.position.set(0, this.beamOriginY, 0);
        this.lightTarget.position.set(0, this.beamOriginY - beamLength, 0);

        this.beam.material.uniforms.uColor.value.copy(color);
        this.beam.material.uniforms.uOpacity.value = Math.min(1.15, Math.max(0, this.intensity / 5));
    }

    setSelected(selected) {
        // Selection is also shown with the Base44-style BoxHelper.
        this.base = this.group.children.find(child => child.isMesh) || null;
        if (this.base?.material?.emissive) {
            this.base.material.emissive.setHex(selected ? 0x222222 : 0x000000);
        }
    }

    remove() {
        if (selectedFixture === this) transformControls.detach();
        scene.remove(this.group);
        this.group.traverse(object => {
            if (object.geometry) object.geometry.dispose();
            if (object.material) {
                if (Array.isArray(object.material)) object.material.forEach(m => m.dispose());
                else object.material.dispose();
            }
        });
    }
}



function addTrussStrut(parent, start, end, radius, material) {
    const direction = new THREE.Vector3().subVectors(end, start);
    const length = direction.length() || 0.001;
    const geometry = new THREE.CylinderGeometry(radius, radius, length, 6, 1);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(start).add(end).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        direction.clone().normalize()
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
}

class Truss {
    constructor(position = new THREE.Vector3(), length = 2, id = null) {
        this.id = id || `TR${++trussCounter}`;
        const parsedId = parseInt(String(this.id).replace("TR", ""), 10);
        if (!Number.isNaN(parsedId)) trussCounter = Math.max(trussCounter, parsedId);
        this.length = Math.max(0.5, length);
        this.section = 0.32;
        this.color = "#3d444f";
        this.group = new THREE.Group();
        this.group.position.copy(position);
        this.group.userData.elementId = this.id;
        this.group.userData.objectType = "truss";
        this.material = new THREE.MeshStandardMaterial({
            color: this.color,
            metalness: 0.9,
            roughness: 0.3
        });
        this.barsGroup = new THREE.Group();
        this.group.add(this.barsGroup);
        this.rebuild();
        scene.add(this.group);
    }

    rebuild() {
        while (this.barsGroup.children.length) {
            const child = this.barsGroup.children[0];
            this.barsGroup.remove(child);
            if (child.geometry) child.geometry.dispose();
        }
        const L = Math.max(0.5, this.length);
        const s = Math.max(0.14, this.section);
        const h = s / 2;
        const r = Math.max(0.012, s * 0.055);

        for (const y of [-h, h]) {
            for (const z of [-h, h]) {
                addTrussStrut(
                    this.barsGroup,
                    new THREE.Vector3(-L / 2, y, z),
                    new THREE.Vector3(L / 2, y, z),
                    r,
                    this.material
                );
            }
        }

        const segments = Math.max(2, Math.round(L / 0.8));
        for (let i = 0; i < segments; i++) {
            const x0 = -L / 2 + (i * L) / segments;
            const x1 = x0 + L / segments;
            const flip = i % 2 === 0;

            for (const y of [-h, h]) {
                addTrussStrut(
                    this.barsGroup,
                    new THREE.Vector3(x0, y, flip ? -h : h),
                    new THREE.Vector3(x1, y, flip ? h : -h),
                    r * 0.78,
                    this.material
                );
            }
            for (const z of [-h, h]) {
                addTrussStrut(
                    this.barsGroup,
                    new THREE.Vector3(x0, flip ? -h : h, z),
                    new THREE.Vector3(x1, flip ? h : -h, z),
                    r * 0.78,
                    this.material
                );
            }
        }
    }

    setLength(length) {
        const next = Math.max(0.5, Math.round(length / 0.5) * 0.5);
        if (next === this.length) return;
        this.length = next;
        this.rebuild();
    }

    remove() {
        scene.remove(this.group);
        this.group.traverse(o => {
            if (o.geometry) o.geometry.dispose();
        });
        this.material.dispose();
    }
}

class StageElement {
    constructor(type, position = new THREE.Vector3(), size = {}, color = null, id = null) {
        this.id = id || `ST${++stageObjectCounter}`;
        const parsedId = parseInt(String(this.id).replace("ST", ""), 10);
        if (!Number.isNaN(parsedId)) stageObjectCounter = Math.max(stageObjectCounter, parsedId);
        this.type = type;
        this.width = size.w ?? (type === "wall" ? 20 : 22);
        this.height = size.h ?? (type === "wall" ? 8 : 0.1);
        this.depth = size.d ?? (type === "wall" ? 0.16 : 14);
        this.color = color || (type === "floor" ? "#1b2027" : "#2a3038");

        this.group = new THREE.Group();
        this.group.position.copy(position);
        this.group.userData.elementId = this.id;
        this.group.userData.objectType = type;

        const transparent = type !== "floor";
        const material = new THREE.MeshStandardMaterial({
            color: this.color,
            metalness: 0.05,
            roughness: 0.92,
            side: THREE.DoubleSide,
            transparent,
            opacity: type === "ceiling" ? 0.2 : type === "wall" ? 0.62 : 1
        });
        this.mesh = new THREE.Mesh(
            new THREE.BoxGeometry(this.width, this.height, this.depth),
            material
        );
        this.mesh.castShadow = type !== "ceiling";
        this.mesh.receiveShadow = true;
        this.group.add(this.mesh);
        scene.add(this.group);
    }

    remove() {
        scene.remove(this.group);
        this.mesh.geometry.dispose();
        this.mesh.material.dispose();
    }
}


// ============================================================
// HISTORY SNAPSHOT ERSTELLEN
// ============================================================

function createHistorySnapshot() {

    return {

        project:
            JSON.parse(
                JSON.stringify(
                    getProjectData()
                )
            ),

        selectedId: getSelectedObject()?.id ?? null,
        selectedType: selectedFixture
            ? "fixture"
            : selectedTruss
                ? "truss"
                : selectedStageObject
                    ? "stage"
                    : null

    };
}


// ============================================================
// NEUE UNDO-AKTION BEGINNEN
// ============================================================

function beginUndoAction() {

    if (historyActionOpen) {
        return;
    }


    undoStack.push(
        createHistorySnapshot()
    );


    if (
        undoStack.length >
        MAX_UNDO_STEPS
    ) {

        undoStack.shift();

    }


    // Neue Änderung beendet REDO-Historie

    redoStack = [];


    historyActionOpen =
        true;
}


// ============================================================
// AKTION BEENDEN
// ============================================================

function endUndoAction() {

    historyActionOpen =
        false;
}


// ============================================================
// POSITION INPUTS LEEREN
// ============================================================

function clearPositionInputs() {

    if (xInput) {
        xInput.value = "";
    }

    if (yInput) {
        yInput.value = "";
    }

    if (zInput) {
        zInput.value = "";
    }
}


// ============================================================
// PROJEKT-ZUSTAND WIEDERHERSTELLEN
// ============================================================

function restoreHistorySnapshot(
    snapshot
) {

    const state =
        snapshot.project;


    // ----------------------------------------
    // ALLE AKTUELLEN FIXTURES ENTFERNEN
    // ----------------------------------------

    transformControls.detach();

    selectedFixture = null;
    selectedTruss = null;
    selectedStageObject = null;
    clearSelectionHelper();

    trusses.forEach(item => item.remove());
    stageObjects.forEach(item => item.remove());
    trusses = [];
    stageObjects = [];
    trussCounter = 0;
    stageObjectCounter = 0;

    fixtures.forEach(
        fixture => {

            fixture.remove();

        }
    );


    fixtures = [];

    fixtureCounter = 0;


    // ----------------------------------------
    // UNIVERSUM
    // ----------------------------------------

    universeSize =
        state.universeSize;


    updateUniverseSize(
        universeSize
    );


    document.getElementById(
        "universeSize"
    ).value =
        universeSize;


    document.getElementById(
        "universeSizeValue"
    ).textContent =
        `${universeSize} m`;


    // ----------------------------------------
    // GLOBALER BEAM
    // ----------------------------------------

    globalBeamLength =
        state.globalBeamLength;


    document.getElementById(
        "globalBeamLength"
    ).value =
        globalBeamLength;


    document.getElementById(
        "globalBeamLengthValue"
    ).textContent =
        `${globalBeamLength} m`;


    // ----------------------------------------
    // BEAM SICHTBARKEIT
    // ----------------------------------------

    globalBeamsVisible =
        state.globalBeamsVisible;


    document.getElementById(
        "globalBeamToggle"
    ).textContent =
        globalBeamsVisible
            ? "Beam ON"
            : "Beam OFF";


    // ----------------------------------------
    // FIXTURES
    // ----------------------------------------

    state.fixtures.forEach(
        data => {

            const fixture =
                new MovingHead(

                    data.id,

                    new THREE.Vector3(

                        data.position?.x ?? 0,

                        data.position?.y ?? 0,

                        data.position?.z ?? 0

                    ),

                    data.type ?? "moving_head"

                );


            fixture.id =
                data.id;


            fixtureCounter =
                Math.max(
                    fixtureCounter,
                    fixture.id
                );


            // Rotation

            fixture.group.rotation.set(
                data.rotation?.x ?? 0,
                data.rotation?.y ?? 0,
                data.rotation?.z ?? 0
            );

            if (data.scale) {
                fixture.group.scale.set(
                    data.scale.x ?? 1,
                    data.scale.y ?? 1,
                    data.scale.z ?? 1
                );
            }

            // Pan / Tilt

            fixture.pan =
                data.pan ?? 0;

            fixture.tilt =
                data.tilt ?? 0;


            // Licht

            fixture.color =
                data.color ?? "#ffffff";

            fixture.colorWash =
                data.colorWash ?? data.color ?? "#ffffff";

            fixture.colorBeam =
                data.colorBeam ?? data.color ?? "#ffffff";

            fixture.intensity =
                data.intensity ?? 5;

            fixture.angle =
                data.angle ?? 20;

            fixture.beamAngleWash =
                data.beamAngleWash ?? 25;
                
            fixture.beamAngleBeam =
                data.beamAngleBeam ?? 10;


            fixture.devices =
                JSON.parse(
                    JSON.stringify(
                        data.devices ?? []
                    )
                );


            fixture.update();


            fixtures.push(
                fixture
            );

        }
    );


    // ----------------------------------------
    // TRUSSES
    // ----------------------------------------

    (state.trusses || []).forEach(data => {
        const length = data.length ?? 2;
        const p = data.position || {};
        const position = new THREE.Vector3(
            (p.x ?? 0) + (data.centered === true ? 0 : length / 2),
            p.y ?? 2,
            p.z ?? 0
        );

        const truss = new Truss(position, length, data.id || null);
        if (data.section) {
            truss.section = data.section;
            truss.rebuild();
        }
        if (data.color) {
            truss.color = data.color;
            truss.material.color.set(data.color);
        }
        truss.group.rotation.set(
            data.rotation?.x ?? 0,
            data.rotation?.y ?? 0,
            data.rotation?.z ?? 0
        );
        if (data.scale) {
            truss.group.scale.set(data.scale.x ?? 1, data.scale.y ?? 1, data.scale.z ?? 1);
        }
        trusses.push(truss);
    });

    // ----------------------------------------
    // STAGE OBJECTS
    // ----------------------------------------

    (state.stageObjects || []).forEach(data => {
        const object = new StageElement(
            data.type,
            new THREE.Vector3(
                data.position?.x ?? 0,
                data.position?.y ?? 0,
                data.position?.z ?? 0
            ),
            {
                w: data.width ?? 10,
                h: data.height ?? 0.1,
                d: data.depth ?? 10
            },
            data.color || null,
            data.id || null
        );
        object.group.rotation.set(
            data.rotation?.x ?? 0,
            data.rotation?.y ?? 0,
            data.rotation?.z ?? 0
        );
        if (data.scale) {
            object.group.scale.set(data.scale.x ?? 1, data.scale.y ?? 1, data.scale.z ?? 1);
        }
        stageObjects.push(object);
    });

    // ----------------------------------------
    // UI
    // ----------------------------------------

    updateFixtureList();

    renderDeviceAssignments();


    // ----------------------------------------
    // AUSWAHL WIEDERHERSTELLEN
    // ----------------------------------------

    if (snapshot.selectedType === "fixture") {
        const fixture = fixtures.find(item => item.id === snapshot.selectedId);
        if (fixture) selectFixture(fixture);
        else clearPositionInputs();
    } else if (snapshot.selectedType === "truss") {
        const truss = trusses.find(item => item.id === snapshot.selectedId);
        if (truss) selectTruss(truss);
        else clearPositionInputs();
    } else if (snapshot.selectedType === "stage") {
        const object = stageObjects.find(item => item.id === snapshot.selectedId);
        if (object) selectStageObject(object);
        else clearPositionInputs();
    } else {
        clearPositionInputs();
    }


    updateControls();


    projectChanged =
        true;
}


// ============================================================
// UNDO
// ============================================================

function undo() {

    endUndoAction();


    if (
        undoStack.length === 0
    ) {

        console.log(
            "No undo steps available."
        );

        return;
    }


    // aktuellen Zustand für REDO speichern

    redoStack.push(
        createHistorySnapshot()
    );


    if (
        redoStack.length >
        MAX_UNDO_STEPS
    ) {

        redoStack.shift();

    }


    const snapshot =
        undoStack.pop();


    restoreHistorySnapshot(
        snapshot
    );


    console.log(
        `Undo: noch ${undoStack.length} Schritte`
    );
}


// ============================================================
// REDO
// ============================================================

function redo() {

    endUndoAction();


    if (
        redoStack.length === 0
    ) {

        console.log(
            "No redo steps available."
        );

        return;
    }


    undoStack.push(
        createHistorySnapshot()
    );


    if (
        undoStack.length >
        MAX_UNDO_STEPS
    ) {

        undoStack.shift();

    }


    const snapshot =
        redoStack.pop();


    restoreHistorySnapshot(
        snapshot
    );


    console.log(
        `Redo: noch ${redoStack.length} Schritte`
    );
}


// ============================================================
// FIXTURE HINZUFÜGEN
// ============================================================

function addFixture(
    position = new THREE.Vector3(),
    type = "moving_head"
) {

    beginUndoAction();


    fixtureCounter++;


    const fixture =
        new MovingHead(

            fixtureCounter,

            position,

            type

        );


    fixtures.push(
        fixture
    );


    selectFixture(
        fixture
    );


    updateFixtureList();

    markProjectChanged();

    endUndoAction();
}


// ============================================================
// SETTINGS KOPIEREN
// ============================================================

document.getElementById(
    "copySettings"
).addEventListener(

    "click",

    () => {

        if (!selectedFixture) {

            alert(
                "Please select a fixture first."
            );

            return;
        }


        copiedSettings = {

            pan:
                selectedFixture.pan,

            tilt:
                selectedFixture.tilt,

            color:
                selectedFixture.color,

            colorWash:
                selectedFixture.colorWash,

            colorBeam:
                selectedFixture.colorBeam,

            intensity:
                selectedFixture.intensity,

            angle:
                selectedFixture.angle,

            beamAngleWash:
                selectedFixture.beamAngleWash,
            
            beamAngleBeam:
                selectedFixture.beamAngleBeam

        };


        alert(
            "Settings copied."
        );

    }

);


// ============================================================
// SETTINGS EINFÜGEN
// ============================================================

document.getElementById(
    "pasteSettings"
).addEventListener(

    "click",

    () => {

        if (!selectedFixture) {

            alert(
                "Please select a fixture first."
            );

            return;
        }


        if (!copiedSettings) {

            alert(
                "No settings copied yet."
            );

            return;
        }


        beginUndoAction();


        selectedFixture.pan =
            copiedSettings.pan;

        selectedFixture.tilt =
            copiedSettings.tilt;

        selectedFixture.color =
            copiedSettings.color;

        selectedFixture.colorWash =
            copiedSettings.colorWash ?? copiedSettings.color ?? "#ffffff";

        selectedFixture.colorBeam =
            copiedSettings.colorBeam ?? copiedSettings.color ?? "#ffffff";

        selectedFixture.intensity =
            copiedSettings.intensity;

        selectedFixture.angle =
            copiedSettings.angle;

        if (selectedFixture.type === "twinbeam") {
            selectedFixture.beamAngleWash =
                copiedSettings.beamAngleWash ?? 25;

            selectedFixture.beamAngleBeam =
                copiedSettings.beamAngleBeam ?? 10;

            selectedFixture.twinEmitters.find(
                item => item.name === "wash"
            ).angle = selectedFixture.beamAngleWash;

            selectedFixture.twinEmitters.find(
                item => item.name === "beam"
            ).angle = selectedFixture.beamAngleBeam;
        }


        selectedFixture.update();

        updateControls();

        markProjectChanged();

        endUndoAction();


        alert(
            "Settings pasted."
        );

    }

);


// ============================================================
// FIXTURE LÖSCHEN
// ============================================================


function clearSelectionHelper() {
    if (!selectedHelper) return;
    scene.remove(selectedHelper);
    selectedHelper.geometry.dispose();
    selectedHelper.material.dispose();
    selectedHelper = null;
}

function attachSelectedObject(object) {
    clearSelectionHelper();

    if (!object || !object.group) {
        transformControls.detach();
        return;
    }

    const helper = new THREE.BoxHelper(object.group, 0xd8f74f);
    helper.material.depthTest = false;
    helper.material.transparent = true;
    helper.material.opacity = 0.9;
    helper.renderOrder = 8;
    scene.add(helper);
    selectedHelper = helper;
    transformControls.attach(object.group);
}

function deleteSelectedFixture() {
    const object = getSelectedObject();
    if (!object) return;

    beginUndoAction();

    if (selectedFixture) {
        const fixture = selectedFixture;
        fixture.setSelected(false);
        fixture.remove();
        fixtures = fixtures.filter(item => item !== fixture);
    } else if (selectedTruss) {
        const truss = selectedTruss;
        truss.remove();
        trusses = trusses.filter(item => item !== truss);
    } else if (selectedStageObject) {
        const stageObject = selectedStageObject;
        stageObject.remove();
        stageObjects = stageObjects.filter(item => item !== stageObject);
    }

    selectedFixture = null;
    selectedTruss = null;
    selectedStageObject = null;
    clearSelectionHelper();
    transformControls.detach();

    updateFixtureList();
    clearPositionInputs();
    updateControls();
    renderDeviceAssignments();
    markProjectChanged();
    endUndoAction();
}

function selectFixture(fixture) {
    if (selectedFixture && selectedFixture !== fixture) selectedFixture.setSelected(false);

    selectedTruss = null;
    selectedStageObject = null;
    selectedFixture = fixture;

    if (fixture) fixture.setSelected(true);
    attachSelectedObject(fixture);

    updateFixtureList();
    updateControls();
    renderDeviceAssignments();
}

function selectTruss(truss) {
    if (selectedFixture) selectedFixture.setSelected(false);

    selectedFixture = null;
    selectedStageObject = null;
    selectedTruss = truss;

    attachSelectedObject(truss);
    updateFixtureList();
    updateControls();
    renderDeviceAssignments();
}

function selectStageObject(object) {
    if (selectedFixture) selectedFixture.setSelected(false);

    selectedFixture = null;
    selectedTruss = null;
    selectedStageObject = object;

    attachSelectedObject(object);
    updateFixtureList();
    updateControls();
    renderDeviceAssignments();
}

function deselectFixture() {
    if (!getSelectedObject()) return;

    if (selectedFixture) selectedFixture.setSelected(false);

    selectedFixture = null;
    selectedTruss = null;
    selectedStageObject = null;

    clearSelectionHelper();
    transformControls.detach();
    updateFixtureList();
    clearPositionInputs();
    updateControls();
    renderDeviceAssignments();
}


// ============================================================
// FIXTURE-LISTE
// ============================================================

function updateFixtureList() {
    const list = document.getElementById("fixtureList");
    list.innerHTML = "";

    const fixtureLabels = {
        moving_head: "Moving Head",
        static_lamp: "Static Lamp",
        led_bar: "LED Bar"
    };

    fixtures.forEach(fixture => {
        const item = document.createElement("div");
        item.className = "fixture";
        if (selectedFixture === fixture) item.classList.add("selected");
        const assignedNames = (fixture.devices || []).map(item => item.device_id).filter(Boolean);
        item.textContent = assignedNames.length
            ? `${assignedNames.join(", ")} · ${fixtureLabels[fixture.type] || "Fixture"}`
            : `${fixtureLabels[fixture.type] || "Fixture"} ${fixture.id}`;
        item.addEventListener("click", () => selectFixture(fixture));
        list.appendChild(item);
    });

    trusses.forEach(truss => {
        const item = document.createElement("div");
        item.className = "fixture";
        if (selectedTruss === truss) item.classList.add("selected");
        item.textContent = `Truss ${truss.id}`;
        item.addEventListener("click", () => selectTruss(truss));
        list.appendChild(item);
    });

    stageObjects.forEach(object => {
        const item = document.createElement("div");
        item.className = "fixture";
        if (selectedStageObject === object) item.classList.add("selected");
        const label = object.type.charAt(0).toUpperCase() + object.type.slice(1);
        item.textContent = `${label} ${object.id}`;
        item.addEventListener("click", () => selectStageObject(object));
        list.appendChild(item);
    });
}


function getSelectedObject() {
    return selectedFixture || selectedTruss || selectedStageObject || null;
}

function updateFixturePosition() {
    const object = getSelectedObject();
    if (!object) return;

    const snapPosition = value => Math.round(value / 0.1) * 0.1;
    const x = parseFloat(xInput.value);
    const y = parseFloat(yInput.value);
    const z = parseFloat(zInput.value);

    if (!Number.isNaN(x)) object.group.position.x = snapPosition(x);
    if (!Number.isNaN(y)) object.group.position.y = snapPosition(y);
    if (!Number.isNaN(z)) object.group.position.z = snapPosition(z);

    updateControls();
    markProjectChanged();
}

// ============================================================
// UI AKTUALISIEREN
// ============================================================

function updateControls() {
    const object = getSelectedObject();

    if (!object) {
        clearPositionInputs();
        const shapePanel = document.getElementById("shapeControls");
        if (shapePanel) shapePanel.style.display = "none";
        document.getElementById("standardBeamAngleControl").style.display = "none";
        document.getElementById("twinBeamAngleControls").style.display = "none";
        return;
    }

    if (xInput) xInput.value = object.group.position.x.toFixed(2);
    if (yInput) yInput.value = object.group.position.y.toFixed(2);
    if (zInput) zInput.value = object.group.position.z.toFixed(2);

    const shapePanel = document.getElementById("shapeControls");
    const shapeWidth = document.getElementById("shapeWidth");
    const shapeHeight = document.getElementById("shapeHeight");
    const shapeDepth = document.getElementById("shapeDepth");
    const shapeDepthLabel = document.getElementById("shapeDepthLabel");
    const shapeColor = document.getElementById("shapeColor");

    if (selectedTruss) {
        shapePanel.style.display = "block";
        shapeWidth.value = selectedTruss.length;
        shapeHeight.value = selectedTruss.section;
        shapeDepthLabel.style.display = "none";
        shapeColor.value = selectedTruss.color;
    } else if (selectedStageObject) {
        shapePanel.style.display = "block";
        shapeWidth.value = selectedStageObject.width;
        shapeHeight.value = selectedStageObject.height;
        shapeDepth.value = selectedStageObject.depth;
        shapeDepthLabel.style.display = "block";
        shapeColor.value = selectedStageObject.color;
    } else {
        shapePanel.style.display = "none";
    }

    if (!selectedFixture) return;

    const fixture = selectedFixture;
    const isTwinbeam = fixture.type === "twinbeam";

    document.getElementById("standardBeamAngleControl").style.display =
        isTwinbeam ? "none" : "block";

    document.getElementById("twinBeamAngleControls").style.display =
        isTwinbeam ? "block" : "none";

    document.getElementById("standardColorControl").style.display =
        isTwinbeam ? "none" : "block";

    document.getElementById("twinBeamColorControls").style.display =
        isTwinbeam ? "block" : "none";

    document.getElementById("washAngle").value =
        fixture.beamAngleWash;

    document.getElementById("washAngleValue").textContent =
        `${fixture.beamAngleWash}°`;

    document.getElementById("twinBeamAngle").value =
        fixture.beamAngleBeam;

    document.getElementById("twinBeamAngleValue").textContent =
        `${fixture.beamAngleBeam}°`;

    document.getElementById("pan").value = fixture.pan;
    document.getElementById("panValue").textContent = `${fixture.pan}°`;

    document.getElementById("tilt").value = fixture.tilt;
    document.getElementById("tiltValue").textContent = `${fixture.tilt}°`;

    document.getElementById("color").value = fixture.color;
    document.getElementById("washColor").value = fixture.colorWash;
    document.getElementById("beamColor").value = fixture.colorBeam;
    document.getElementById("intensity").value = fixture.intensity;
    document.getElementById("intensityValue").textContent = fixture.intensity;
    document.getElementById("beamAngle").value = fixture.angle;
    document.getElementById("angleValue").textContent = `${fixture.angle}°`;
}


// ============================================================
// BASE44 SHAPE INSPECTOR
// ============================================================

function updateSelectedShape() {
    const width = Math.max(0.1, parseFloat(document.getElementById("shapeWidth").value) || 0.1);
    const height = Math.max(0.05, parseFloat(document.getElementById("shapeHeight").value) || 0.05);
    const depth = Math.max(0.05, parseFloat(document.getElementById("shapeDepth").value) || 0.05);

    if (selectedTruss) {
        selectedTruss.setLength(width);
        selectedTruss.section = height;
        selectedTruss.rebuild();
        selectedTruss.color = document.getElementById("shapeColor").value;
        selectedTruss.material.color.set(selectedTruss.color);
    } else if (selectedStageObject) {
        const object = selectedStageObject;
        object.width = width;
        object.height = height;
        object.depth = depth;
        object.color = document.getElementById("shapeColor").value;

        object.mesh.geometry.dispose();
        object.mesh.geometry = new THREE.BoxGeometry(width, height, depth);
        object.mesh.material.color.set(object.color);
    }

    if (selectedHelper) selectedHelper.update();
    updateControls();
    markProjectChanged();
}

["shapeWidth", "shapeHeight", "shapeDepth", "shapeColor"].forEach(id => {
    const input = document.getElementById(id);
    input.addEventListener("focus", beginUndoAction);
    input.addEventListener("blur", endUndoAction);
    input.addEventListener("input", updateSelectedShape);
});


// ============================================================
// X / Y / Z INPUTS
// ============================================================

if (xInput) {

    xInput.addEventListener(
        "focus",
        () => {
            beginUndoAction();
        }
    );

    xInput.addEventListener(
        "blur",
        () => {
            endUndoAction();
        }
    );

    xInput.addEventListener(
        "input",
        updateFixturePosition
    );

}


if (yInput) {

    yInput.addEventListener(
        "focus",
        () => {
            beginUndoAction();
        }
    );

    yInput.addEventListener(
        "blur",
        () => {
            endUndoAction();
        }
    );

    yInput.addEventListener(
        "input",
        updateFixturePosition
    );

}


if (zInput) {

    zInput.addEventListener(
        "focus",
        () => {
            beginUndoAction();
        }
    );

    zInput.addEventListener(
        "blur",
        () => {
            endUndoAction();
        }
    );

    zInput.addEventListener(
        "input",
        updateFixturePosition
    );

}


// ============================================================
// PAN
// ============================================================

const panInput =
    document.getElementById("pan");

panInput.addEventListener(
    "pointerdown",
    () => {
        beginUndoAction();
    }
);

panInput.addEventListener(
    "pointerup",
    () => {
        endUndoAction();
    }
);

panInput.addEventListener(
    "change",
    () => {
        endUndoAction();
    }
);

panInput.addEventListener(

    "input",

    event => {

        if (!selectedFixture) {
            return;
        }


        selectedFixture.pan =
            parseFloat(
                event.target.value
            );


        selectedFixture.update();

        markProjectChanged();


        document.getElementById(
            "panValue"
        ).textContent =
            `${selectedFixture.pan}°`;

    }
);


// ============================================================
// TILT
// ============================================================

const tiltInput =
    document.getElementById("tilt");

tiltInput.addEventListener(
    "pointerdown",
    () => {
        beginUndoAction();
    }
);

tiltInput.addEventListener(
    "pointerup",
    () => {
        endUndoAction();
    }
);

tiltInput.addEventListener(
    "change",
    () => {
        endUndoAction();
    }
);

tiltInput.addEventListener(

    "input",

    event => {

        if (!selectedFixture) {
            return;
        }


        selectedFixture.tilt =
            parseFloat(
                event.target.value
            );


        selectedFixture.update();

        markProjectChanged();


        document.getElementById(
            "tiltValue"
        ).textContent =
            `${selectedFixture.tilt}°`;

    }
);

// ============================================================
// COLOR CONTROLS
// ============================================================

function setupColorInput(inputId, property) {

    const input = document.getElementById(inputId);

    input.addEventListener("focus", () => {
        beginUndoAction();
    });

    input.addEventListener("blur", () => {
        endUndoAction();
    });

    input.addEventListener("input", event => {

        if (!selectedFixture) {
            return;
        }

        selectedFixture[property] = event.target.value;

        selectedFixture.update();

        markProjectChanged();
    });
}


// Standard fixture color
setupColorInput("color", "color");

// TwinBeam colors
setupColorInput("washColor", "colorWash");
setupColorInput("beamColor", "colorBeam");

// ============================================================
// INTENSITÄT
// ============================================================

const intensityInput =
    document.getElementById("intensity");

intensityInput.addEventListener(
    "pointerdown",
    () => {
        beginUndoAction();
    }
);

intensityInput.addEventListener(
    "pointerup",
    () => {
        endUndoAction();
    }
);

intensityInput.addEventListener(
    "change",
    () => {
        endUndoAction();
    }
);

intensityInput.addEventListener(

    "input",

    event => {

        if (!selectedFixture) {
            return;
        }


        selectedFixture.intensity =
            parseFloat(
                event.target.value
            );


        selectedFixture.update();

        markProjectChanged();


        document.getElementById(
            "intensityValue"
        ).textContent =
            selectedFixture.intensity;

    }
);


// ============================================================
// BEAM ANGLE
// ============================================================

const beamAngleInput =
    document.getElementById("beamAngle");

beamAngleInput.addEventListener(
    "pointerdown",
    () => {
        beginUndoAction();
    }
);

beamAngleInput.addEventListener(
    "pointerup",
    () => {
        endUndoAction();
    }
);

beamAngleInput.addEventListener(
    "change",
    () => {
        endUndoAction();
    }
);

beamAngleInput.addEventListener(

    "input",

    event => {

        if (!selectedFixture) {
            return;
        }


        selectedFixture.angle =
            parseFloat(
                event.target.value
            );


        selectedFixture.update();

        markProjectChanged();


        document.getElementById(
            "angleValue"
        ).textContent =
            `${selectedFixture.angle}°`;

    }
);

// ============================================================
// TWINBEAM ANGLES
// ============================================================

function setupTwinBeamAngleControl(inputId, valueId, property) {
    const input = document.getElementById(inputId);
    const value = document.getElementById(valueId);

    input.addEventListener("pointerdown", beginUndoAction);
    input.addEventListener("pointerup", endUndoAction);
    input.addEventListener("change", endUndoAction);

    input.addEventListener("input", event => {
        if (!selectedFixture || selectedFixture.type !== "twinbeam") {
            return;
        }

        const angle = parseFloat(event.target.value);

        selectedFixture[property] = angle;

        const emitter = selectedFixture.twinEmitters.find(
            item => item.name === (property === "beamAngleWash" ? "wash" : "beam")
        );

        if (emitter) {
            emitter.angle = angle;
        }

        selectedFixture.update();

        value.textContent = `${angle}°`;

        markProjectChanged();
    });
}

setupTwinBeamAngleControl(
    "washAngle",
    "washAngleValue",
    "beamAngleWash"
);

setupTwinBeamAngleControl(
    "twinBeamAngle",
    "twinBeamAngleValue",
    "beamAngleBeam"
);

// ============================================================
// GLOBAL BEAM LÄNGE
// ============================================================

const globalBeamLengthInput =
    document.getElementById(
        "globalBeamLength"
    );

globalBeamLengthInput.addEventListener(
    "pointerdown",
    () => {
        beginUndoAction();
    }
);

globalBeamLengthInput.addEventListener(
    "pointerup",
    () => {
        endUndoAction();
    }
);

globalBeamLengthInput.addEventListener(
    "change",
    () => {
        endUndoAction();
    }
);

globalBeamLengthInput.addEventListener(

    "input",

    event => {

        globalBeamLength =
            parseFloat(
                event.target.value
            );


        markProjectChanged();


        document.getElementById(
            "globalBeamLengthValue"
        ).textContent =
            `${globalBeamLength} m`;


        fixtures.forEach(
            fixture => {

                fixture.update();

            }
        );

    }
);


// ============================================================
// GLOBAL BEAM SICHTBARKEIT
// ============================================================

document.getElementById(
    "globalBeamToggle"
).addEventListener(

    "click",

    () => {

        beginUndoAction();


        globalBeamsVisible =
            !globalBeamsVisible;


        markProjectChanged();


        document.getElementById(
            "globalBeamToggle"
        ).textContent =
            globalBeamsVisible
                ? "Beam ON"
                : "Beam OFF";


        fixtures.forEach(
            fixture => {

                fixture.update();

            }
        );


        endUndoAction();

    }
);


// ============================================================
// UNIVERSUM GRÖSSE
// ============================================================

const universeSizeInput =
    document.getElementById(
        "universeSize"
    );

universeSizeInput.addEventListener(
    "pointerdown",
    () => {
        beginUndoAction();
    }
);

universeSizeInput.addEventListener(
    "pointerup",
    () => {
        endUndoAction();
    }
);

universeSizeInput.addEventListener(
    "change",
    () => {
        endUndoAction();
    }
);

universeSizeInput.addEventListener(

    "input",

    event => {

        const size =
            parseFloat(
                event.target.value
            );


        markProjectChanged();


        document.getElementById(
            "universeSizeValue"
        ).textContent =
            `${size} m`;


        updateUniverseSize(
            size
        );

    }
);


// ============================================================
// MOVING HEAD HINZUFÜGEN
// ============================================================
document.getElementById("addTwinBeam").addEventListener("click", () => {
    const offset = fixtures.length * 1.5;
    addFixture(new THREE.Vector3(offset, 6, 0), "twinbeam");
});

document.getElementById(
    "addFixture"
).addEventListener(

    "click",

    () => {

        const offset =
            fixtures.length * 1.5;


        addFixture(

            new THREE.Vector3(

                offset,
                6,
                0

            ),

            "moving_head"

        );

    }
);

document.getElementById("addStaticLamp").addEventListener("click", () => {
    const offset = fixtures.length * 1.5;
    addFixture(new THREE.Vector3(offset, 6, 0), "static_lamp");
});

document.getElementById("addLedBar").addEventListener("click", () => {
    const offset = fixtures.length * 1.5;
    addFixture(new THREE.Vector3(offset, 6, 0), "led_bar");
});


// ============================================================
// MOVING HEAD LÖSCHEN
// ============================================================

document.getElementById(
    "deleteFixture"
).addEventListener(

    "click",

    () => {

        deleteSelectedFixture();

    }
);

// ============================================================
// Traverse hinzufügen
// ============================================================


addTrussButton.addEventListener("click", () => {
    beginUndoAction();

    const truss = new Truss(
        new THREE.Vector3(0, 6, 0),
        10
    );

    trusses.push(truss);
    selectTruss(truss);

    markProjectChanged();
    endUndoAction();
});


// ============================================================
// ============================================================
// ============================================================
// BASE44 STRUCTURE ELEMENTS
// ============================================================

function addStageElement(type) {
    beginUndoAction();

    const defaults = {
        wall: {
            position: new THREE.Vector3(0, 4, -7),
            size: { w: 20, h: 8, d: 0.16 },
            color: "#2a3038"
        },
        floor: {
            position: new THREE.Vector3(0, 0.06, 0),
            size: { w: 22, h: 0.1, d: 14 },
            color: "#1b2027"
        },
        ceiling: {
            position: new THREE.Vector3(0, 8, 0),
            size: { w: 22, h: 0.1, d: 14 },
            color: "#1b2027"
        }
    };

    const config = defaults[type];
    if (!config) return;

    const object = new StageElement(
        type,
        config.position,
        config.size,
        config.color
    );

    stageObjects.push(object);
    selectStageObject(object);
    updateFixtureList();
    markProjectChanged();
    endUndoAction();
}

document.getElementById("addWall").addEventListener("click", () => addStageElement("wall"));
document.getElementById("addStageFloor").addEventListener("click", () => addStageElement("floor"));
document.getElementById("addCeiling").addEventListener("click", () => addStageElement("ceiling"));


// ============================================================
// CAMERA RESET
// ============================================================

function resetCamera() {
    camera.position.set(11, 8.5, 15);
    controls.target.set(0, 3, 0);
    controls.update();
}

document.getElementById("resetCamera").addEventListener("click", resetCamera);
document.getElementById("hintSave").addEventListener("click", event => {
    event.preventDefault();
    saveProject();
});


// VIEWPORT HINT BUTTONS
// ============================================================

document.getElementById("hintTranslate").addEventListener("click", event => {
    event.preventDefault();
    setTransformMode("translate");
});

document.getElementById("hintScale").addEventListener("click", event => {
    event.preventDefault();
    setTransformMode("scale");
});

document.getElementById("hintDeselect").addEventListener("click", event => {
    event.preventDefault();
    deselectFixture();
});

document.getElementById("hintRotate").addEventListener("click", event => {
    event.preventDefault();
    setTransformMode("rotate");
});


// TRANSFORM HOTKEYS (Base44 / Blender-style)
// ============================================================

function setTransformMode(mode) {
    const object = getSelectedObject();
    if (!object) return;

    transformControls.attach(object.group);
    transformControls.setSpace(mode === "scale" ? "local" : "world");
    transformControls.showX = true;
    transformControls.showY = true;
    transformControls.showZ = true;
    transformControls.setTranslationSnap(POSITION_SNAP);
    transformControls.setRotationSnap(ROTATION_SNAP);
    transformControls.setScaleSnap(0.1);
    transformControls.setMode(mode);
}

window.addEventListener("keydown", event => {
    const target = event.target;
    const tag = target?.tagName;

    if (
        !event.ctrlKey &&
        (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable)
    ) return;

    if (event.repeat) return;

    if (event.ctrlKey && event.key.toLowerCase() === "s") {
        event.preventDefault();
        saveProject();
        return;
    }

    if (event.ctrlKey && event.key.toLowerCase() === "z" && !event.shiftKey) {
        event.preventDefault();
        undo();
        return;
    }

    if (event.ctrlKey && (
        event.key.toLowerCase() === "y" ||
        (event.shiftKey && event.key.toLowerCase() === "z")
    )) {
        event.preventDefault();
        redo();
        return;
    }

    const key = event.key.toLowerCase();

    if (key === "g") {
        event.preventDefault();
        setTransformMode("translate");
    } else if (key === "r") {
        event.preventDefault();
        setTransformMode("rotate");
    } else if (key === "t") {
        event.preventDefault();
        setTransformMode("scale");
    } else if (key === "s" || key === "escape") {
        event.preventDefault();
        deselectFixture();
    } else if (event.key === "Delete" || event.key === "Backspace") {
        if (getSelectedObject()) {
            event.preventDefault();
            deleteSelectedFixture();
        }
    }
});


// ============================================================
// TRANSFORM CHANGES
// ============================================================

transformControls.addEventListener("objectChange", () => {
    if (!getSelectedObject()) return;

    updateControls();
    if (selectedHelper) selectedHelper.update();
    markProjectChanged();
});


// ============================================================
// BASE44-STYLE OBJECT PICKING
// ============================================================

const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const intersectionPoint = new THREE.Vector3();
let pointerDownPosition = null;

renderer.domElement.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    pointerDownPosition = { x: event.clientX, y: event.clientY };
});

renderer.domElement.addEventListener("pointerup", event => {
    if (!pointerDownPosition || event.button !== 0) return;

    const moved = Math.hypot(
        event.clientX - pointerDownPosition.x,
        event.clientY - pointerDownPosition.y
    );
    pointerDownPosition = null;

    // The TransformControls gizmo owns actual drag gestures.
    if (moved > 6 || transformControls.dragging) return;

    const rect = renderer.domElement.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);

    const roots = [
        ...fixtures.map(item => item.group),
        ...trusses.map(item => item.group),
        ...stageObjects.map(item => item.group)
    ];

    const hits = raycaster.intersectObjects(roots, true);
    let selectedRoot = null;

    for (const hit of hits) {
        let node = hit.object;
        while (node && !node.userData?.elementId) node = node.parent;
        if (node) {
            selectedRoot = node;
            break;
        }
    }

    if (selectedRoot) {
        const fixture = fixtures.find(item => item.group === selectedRoot);
        const truss = trusses.find(item => item.group === selectedRoot);
        const stageObject = stageObjects.find(item => item.group === selectedRoot);

        if (fixture) selectFixture(fixture);
        else if (truss) selectTruss(truss);
        else if (stageObject) selectStageObject(stageObject);
        return;
    }

    // Shift-click moves the currently selected element onto the floor plane.
    if (event.shiftKey && getSelectedObject()) {
        if (raycaster.ray.intersectPlane(groundPlane, intersectionPoint)) {
            beginUndoAction();
            const object = getSelectedObject();
            object.group.position.x = intersectionPoint.x;
            object.group.position.z = intersectionPoint.z;
            updateControls();
            markProjectChanged();
            endUndoAction();
        }
        return;
    }

    deselectFixture();
});


// PROJEKT ALS JSON ERSTELLEN
// ============================================================

function vectorData(vector) {
    return { x: vector.x, y: vector.y, z: vector.z };
}

function getProjectData() {
    return {
        universeSize,
        globalBeamLength,
        globalBeamsVisible,

        fixtures: fixtures.map(fixture => ({
            id: fixture.id,
            name: fixture.name || null,
            type: fixture.type,
            position: vectorData(fixture.group.position),
            rotation: {
                x: fixture.group.rotation.x,
                y: fixture.group.rotation.y,
                z: fixture.group.rotation.z
            },
            scale: vectorData(fixture.group.scale),
            pan: fixture.pan,
            tilt: fixture.tilt,
            color: fixture.color,
            colorWash: fixture.colorWash,
            colorBeam: fixture.colorBeam,
            intensity: fixture.intensity,
            angle: fixture.angle,
            beamAngleWash: fixture.beamAngleWash,
            beamAngleBeam: fixture.beamAngleBeam,
            devices: fixture.devices
        })),

        stageObjects: stageObjects.map(object => ({
            id: object.id,
            type: object.type,
            position: vectorData(object.group.position),
            rotation: {
                x: object.group.rotation.x,
                y: object.group.rotation.y,
                z: object.group.rotation.z
            },
            scale: vectorData(object.group.scale),
            width: object.width,
            height: object.height,
            depth: object.depth,
            color: object.color
        })),

        trusses: trusses.map(truss => ({
            id: truss.id,
            length: truss.length,
            section: truss.section,
            color: truss.color,
            centered: true,
            position: vectorData(truss.group.position),
            rotation: {
                x: truss.group.rotation.x,
                y: truss.group.rotation.y,
                z: truss.group.rotation.z
            },
            scale: vectorData(truss.group.scale)
        }))
    };
}


// ============================================================
// PROJEKT SPEICHERN
// ============================================================

document.getElementById(
    "saveProject"
).addEventListener(

    "click",

    () => {

        saveProject();

    }

);


// ============================================================
// PROJEKT SPEICHERN
// ============================================================

async function saveProject() {

    const project =
        getProjectData();


    const saveButton =
        document.getElementById(
            "saveProject"
        );


    try {

        const response =
            await fetch(

                "/api/project/save",

                {

                    method: "POST",

                    headers: {

                        "Content-Type":
                            "application/json"

                    },

                    body:
                        JSON.stringify(
                            project
                        )

                }

            );


        const result =
            await response.json();


        if (!result.success) {

            throw new Error(

                result.error ||
                "Unknown error"

            );

        }


        console.log(
            "Project saved."
        );


        projectChanged =
            false;


        saveButton.textContent =
            "✓";


        setTimeout(

            () => {

                saveButton.textContent =
                    "Save";

            },

            1500

        );


    } catch (error) {

        console.error(

            "Save failed:",
            error

        );


        alert(
            "Could not save project."
        );

    }

}


// ============================================================
// PROJEKT BEIM START LADEN
// ============================================================

function loadInitialProject() {

    if (!initialProject) return;

    let generatedDeviceFixtures = 0;

    if (!Array.isArray(initialProject.fixtures)) {
        initialProject.fixtures = [];
    }


    // ----------------------------------------
    // UNIVERSUM
    // ----------------------------------------

    if (
        initialProject.universeSize !== undefined
    ) {

        universeSize =
            initialProject.universeSize;


        updateUniverseSize(
            universeSize
        );


        document.getElementById(
            "universeSize"
        ).value =
            universeSize;


        document.getElementById(
            "universeSizeValue"
        ).textContent =
            `${universeSize} m`;

    }


    // ----------------------------------------
    // GLOBALER BEAM
    // ----------------------------------------

    if (
        initialProject.globalBeamLength !== undefined
    ) {

        globalBeamLength =
            initialProject.globalBeamLength;


        document.getElementById(
            "globalBeamLength"
        ).value =
            globalBeamLength;


        document.getElementById(
            "globalBeamLengthValue"
        ).textContent =
            `${globalBeamLength} m`;

    }


    // ----------------------------------------
    // GLOBALER BEAM SICHTBARKEIT
    // ----------------------------------------

    if (
        initialProject.globalBeamsVisible !== undefined
    ) {

        globalBeamsVisible =
            initialProject.globalBeamsVisible;


        document.getElementById(
            "globalBeamToggle"
        ).textContent =
            globalBeamsVisible
                ? "Beam ON"
                : "Beam OFF";

    }


    // ----------------------------------------
    // FIXTURES
    // ----------------------------------------

    initialProject.fixtures.forEach(

        data => {

            const fixture =
                new MovingHead(

                    data.id,

                    new THREE.Vector3(

                        data.position?.x ?? 0,

                        data.position?.y ?? 0,

                        data.position?.z ?? 0

                    ),

                    data.type ?? "moving_head"

                );


            fixture.id =
                data.id;
            fixture.name = data.name || null;


            fixtureCounter =
                Math.max(

                    fixtureCounter,

                    fixture.id

                );


            // ----------------------------------------
            // ROTATION
            // ----------------------------------------

            fixture.group.rotation.set(
                data.rotation?.x ?? 0,
                data.rotation?.y ?? 0,
                data.rotation?.z ?? 0
            );

            if (data.scale) {
                fixture.group.scale.set(
                    data.scale.x ?? 1,
                    data.scale.y ?? 1,
                    data.scale.z ?? 1
                );
            }


            // ----------------------------------------
            // PAN / TILT
            // ----------------------------------------

            fixture.pan =
                data.pan ?? 0;


            fixture.tilt =
                data.tilt ?? 0;


            // ----------------------------------------
            // LICHT
            // ----------------------------------------

            fixture.color =
                data.color ?? "#ffffff";

            fixture.colorWash =
                data.colorWash ?? data.color ?? "#ffffff";

            fixture.colorBeam =
                data.colorBeam ?? data.color ?? "#ffffff";


            fixture.intensity =
                data.intensity ?? 5;


            fixture.angle =
                data.angle ?? 20;

            fixture.beamAngleWash =
                data.beamAngleWash ?? 25;

            fixture.beamAngleBeam =
                data.beamAngleBeam ?? 10;

            fixture.devices =
                JSON.parse(
                    JSON.stringify(
                        data.devices ?? []
                    )
                );


            fixture.update();


            fixtures.push(
                fixture
            );

        }

    );

    // Ensure every configured device has a movable visualizer object. Existing
    // assignments remain attached to their saved fixtures; only missing devices
    // receive a new fixture, arranged in a compact stage grid.
    const assignedDeviceIds = new Set();
    fixtures.forEach(fixture => (fixture.devices || []).forEach(assignment => {
        if (assignment?.device_id != null) assignedDeviceIds.add(String(assignment.device_id));
    }));
    availableDevices.forEach((device, index) => {
        const deviceId = String(device.name);
        if (assignedDeviceIds.has(deviceId)) return;
        const columns = Math.max(1, Math.ceil(Math.sqrt(availableDevices.length)));
        const spacing = 1.5;
        const position = new THREE.Vector3(
            (index % columns - (columns - 1) / 2) * spacing,
            2.5,
            (Math.floor(index / columns) - (Math.ceil(availableDevices.length / columns) - 1) / 2) * spacing
        );
        const type = ["moving_head", "static_lamp", "led_bar", "twinbeam"].includes(device.visualizer?.model)
            ? device.visualizer.model : "moving_head";
        const fixture = new MovingHead(++fixtureCounter, position, type);
        fixture.devices = [{
            device_id: deviceId,
            start_channel: Number(device.start_channel ?? 1),
            channels: Object.fromEntries(Array.from({ length: Number(device.channels) || 0 }, (_, i) => [i + 1, 0]))
        }];
        fixture.name = deviceId;
        fixture.update();
        fixtures.push(fixture);
        generatedDeviceFixtures += 1;
    });
    
    // Traversen laden
    if (Array.isArray(initialProject.trusses)) {
        initialProject.trusses.forEach(data => {
            const position = data.position || { x: 0, y: 2, z: 0 };

            const length = data.length ?? 2;
            const truss = new Truss(
                new THREE.Vector3(
                    (position.x ?? 0) + (data.centered === true ? 0 : length / 2),
                    position.y ?? 2,
                    position.z ?? 0
                ),
                length,
                data.id || null
            );
            if (data.section) {
                truss.section = data.section;
                truss.rebuild();
            }
            if (data.color) {
                truss.color = data.color;
                truss.material.color.set(data.color);
            }

            if (data.id) {
                truss.id = data.id;

                const number = parseInt(data.id.replace("TR", ""), 10);
                if (!Number.isNaN(number)) {
                    trussCounter = Math.max(trussCounter, number);
                }
            }

            if (data.rotation) {
                truss.group.rotation.set(
                    data.rotation.x ?? 0,
                    data.rotation.y ?? 0,
                    data.rotation.z ?? 0
                );
            }
            if (data.scale) {
                truss.group.scale.set(
                    data.scale.x ?? 1,
                    data.scale.y ?? 1,
                    data.scale.z ?? 1
                );
            }

            trusses.push(truss);
        });
    }


    // Stage objects (walls, floors, ceilings)
    if (Array.isArray(initialProject.stageObjects)) {
        initialProject.stageObjects.forEach(data => {
            const object = new StageElement(
                data.type,
                new THREE.Vector3(
                    data.position?.x ?? 0,
                    data.position?.y ?? 0,
                    data.position?.z ?? 0
                ),
                {
                    w: data.width ?? 10,
                    h: data.height ?? 0.1,
                    d: data.depth ?? 10
                },
                data.color || null,
                data.id || null
            );

            object.group.rotation.set(
                data.rotation?.x ?? 0,
                data.rotation?.y ?? 0,
                data.rotation?.z ?? 0
            );
            if (data.scale) {
                object.group.scale.set(
                    data.scale.x ?? 1,
                    data.scale.y ?? 1,
                    data.scale.z ?? 1
                );
            }
            stageObjects.push(object);
        });
    }


    updateFixtureList();


    if (fixtures.length > 0) {

        selectFixture(
            fixtures[0]
        );

    }


    projectChanged = generatedDeviceFixtures > 0;
    if (projectChanged) markProjectChanged();
}


// ============================================================
// RESIZE
// ============================================================

window.addEventListener(

    "resize",

    () => {

        const width =
            sceneContainer.clientWidth;


        const height =
            sceneContainer.clientHeight;


        camera.aspect =
            width / height;


        camera.updateProjectionMatrix();


        renderer.setSize(

            width,

            height

        );

    }

);


// ============================================================
// PROJEKT GEÄNDERT
// ============================================================

function markProjectChanged() {

    projectChanged =
        true;


    const saveButton =
        document.getElementById(
            "saveProject"
        );


    if (saveButton) {

        saveButton.textContent =
            "*Save";

    }

}


// ============================================================
// RENDER LOOP
// ============================================================

function animate() {

    requestAnimationFrame(
        animate
    );


    controls.update();

    if (selectedHelper) selectedHelper.update();

    renderer.render(

        scene,

        camera

    );

}


animate();


// ============================================================
// START
// ============================================================

if (
    initialProject
) {

    loadInitialProject();

    if (fixtures.length === 0 && availableDevices.length === 0) {
        addFixture(new THREE.Vector3(0, 0, 0));
    }

} else {

    addFixture(

        new THREE.Vector3(

            0,
            0,
            0

        )

    );

}
