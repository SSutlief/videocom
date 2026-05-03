let config = null;
let jitsiApi = null;
let state = "clock"; // clock, calling, incall, ringing
let pollInterval = null;

const screens = {
    clock: document.getElementById("clock-screen"),
    calling: document.getElementById("calling-screen"),
    incall: document.getElementById("call-screen"),
    ringing: document.getElementById("ringing-screen"),
};

function showScreen(name) {
    Object.values(screens).forEach((s) => s.classList.remove("active"));
    screens[name].classList.add("active");
    state = name;
}

// --- Clock ---

function updateClock() {
    const now = new Date();
    let hours = now.getHours();
    const minutes = now.getMinutes().toString().padStart(2, "0");
    const ampm = hours >= 12 ? "PM" : "AM";
    hours = hours % 12 || 12;

    document.getElementById("clock").textContent = `${hours}:${minutes}`;
    document.getElementById("date").textContent =
        now.toLocaleDateString("en-US", {
            weekday: "long",
            month: "long",
            day: "numeric",
        }) + `  ${ampm}`;
}

setInterval(updateClock, 1000);
updateClock();

// --- Jitsi ---

function startCall() {
    if (jitsiApi) {
        jitsiApi.dispose();
        jitsiApi = null;
    }

    const container = document.getElementById("jitsi-container");
    container.innerHTML = "";

    jitsiApi = new JitsiMeetExternalAPI(config.jitsi_domain, {
        roomName: config.jitsi_room,
        parentNode: container,
        width: "100%",
        height: "100%",
        userInfo: {
            displayName: config.display_name,
        },
        configOverwrite: {
            startWithAudioMuted: false,
            startWithVideoMuted: false,
            prejoinPageEnabled: false,
            prejoinConfig: { enabled: false },
            disableDeepLinking: true,
            toolbarButtons: [],
            hideConferenceSubject: true,
            hideConferenceTimer: true,
            disableInviteFunctions: true,
            notifications: [],
            disableThirdPartyRequests: true,
            resolution: 480,
            constraints: {
                video: {
                    height: { ideal: 480, max: 480 },
                    width: { ideal: 640, max: 640 },
                },
            },
        },
        interfaceConfigOverwrite: {
            TOOLBAR_BUTTONS: [],
            SHOW_JITSI_WATERMARK: false,
            FILM_STRIP_MAX_HEIGHT: 0,
            DISABLE_JOIN_LEAVE_NOTIFICATIONS: true,
            MOBILE_APP_PROMO: false,
        },
    });

    jitsiApi.addEventListener("videoConferenceJoined", () => {
        showScreen("incall");
        stopPolling();
    });

    jitsiApi.addEventListener("authRequired", () => {
        document.getElementById("calling-text").textContent = "Login required - needs setup";
    });

    jitsiApi.addEventListener("errorOccurred", (e) => {
        document.getElementById("calling-text").textContent = "Error: " + JSON.stringify(e);
    });

    jitsiApi.addEventListener("videoConferenceLeft", () => {
        endCall();
    });

    jitsiApi.addEventListener("participantLeft", () => {
        setTimeout(() => {
            if (jitsiApi) {
                const participants = jitsiApi.getNumberOfParticipants();
                if (participants <= 1) {
                    endCall();
                }
            }
        }, 2000);
    });
}

function endCall() {
    if (jitsiApi) {
        try {
            jitsiApi.dispose();
        } catch (e) {}
        jitsiApi = null;
    }
    document.getElementById("jitsi-container").innerHTML = "";
    showScreen("clock");
    startPolling();
}

// --- Incoming Call Polling ---

function startPolling() {
    stopPolling();
    pollInterval = setInterval(checkIncoming, 3000);
}

function stopPolling() {
    if (pollInterval) {
        clearInterval(pollInterval);
        pollInterval = null;
    }
}

async function checkIncoming() {
    if (state !== "clock") return;

    try {
        const resp = await fetch("/api/incoming");
        const data = await resp.json();
        if (data.active) {
            showRinging(data.caller);
        }
    } catch (e) {
        // Network hiccup, ignore
    }
}

function showRinging(caller) {
    stopPolling();
    document.getElementById("ringing-text").textContent =
        caller ? `${caller} is calling!` : "Incoming Call!";
    showScreen("ringing");

    setTimeout(() => {
        if (state === "ringing") {
            clearIncoming();
            showScreen("clock");
            startPolling();
        }
    }, (config.ring_duration_seconds || 30) * 1000);
}

async function clearIncoming() {
    try {
        await fetch("/api/incoming/clear", { method: "POST" });
    } catch (e) {}
}

// --- Button Handling ---

function findContactByKey(key) {
    for (const [id, contact] of Object.entries(config.contacts)) {
        if (contact.button_key === key) {
            return { id, ...contact };
        }
    }
    return null;
}

async function initiateCall(contact) {
    stopPolling();
    document.getElementById("calling-who").textContent = contact.label;
    showScreen("incall");

    try {
        await fetch("/api/notify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ contact: contact.id }),
        });
    } catch (e) {
        console.error("Notification failed:", e);
    }

    startCall();
}

document.addEventListener("keydown", (e) => {
    e.preventDefault();

    switch (state) {
        case "clock": {
            const contact = findContactByKey(e.key);
            if (contact) {
                initiateCall(contact);
            }
            break;
        }
        case "calling":
            endCall();
            break;
        case "incall":
            endCall();
            break;
        case "ringing":
            clearIncoming();
            startCall();
            break;
    }
});

// --- Init ---

async function init() {
    try {
        const resp = await fetch("/api/config");
        config = await resp.json();
    } catch (e) {
        console.error("Failed to load config:", e);
        document.getElementById("hint").textContent = "Error loading config";
        return;
    }
    showScreen("clock");
    startPolling();
}

init();
