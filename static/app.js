let config = null;
let state = "clock"; // clock, ringing
let pollInterval = null;
let ringAudioCtx = null;
let ringInterval = null;

const screens = {
    clock: document.getElementById("clock-screen"),
    ringing: document.getElementById("ringing-screen"),
};

function showScreen(name) {
    Object.values(screens).forEach((s) => s.classList.remove("active"));
    if (screens[name]) screens[name].classList.add("active");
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
    } catch (e) {}
}

function showRinging(caller) {
    stopPolling();
    document.getElementById("ringing-text").textContent =
        caller ? `${caller} is calling!` : "Incoming Call!";
    showScreen("ringing");
    startRinging();

    setTimeout(() => {
        if (state === "ringing") {
            stopRinging();
            clearIncoming();
            showScreen("clock");
            startPolling();
        }
    }, (config.ring_duration_seconds || 30) * 1000);
}

function startRinging() {
    stopRinging();
    ringAudioCtx = new (window.AudioContext || window.webkitAudioContext)();

    function playRingBurst() {
        const now = ringAudioCtx.currentTime;
        const osc1 = ringAudioCtx.createOscillator();
        const osc2 = ringAudioCtx.createOscillator();
        const gain = ringAudioCtx.createGain();
        osc1.frequency.value = 440;
        osc2.frequency.value = 480;
        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(ringAudioCtx.destination);
        gain.gain.setValueAtTime(0.3, now);
        gain.gain.setValueAtTime(0.3, now + 0.4);
        gain.gain.setValueAtTime(0, now + 0.4);
        gain.gain.setValueAtTime(0.3, now + 0.6);
        gain.gain.setValueAtTime(0, now + 1.0);
        osc1.start(now);
        osc2.start(now);
        osc1.stop(now + 1.0);
        osc2.stop(now + 1.0);
    }

    playRingBurst();
    ringInterval = setInterval(playRingBurst, 2000);
}

function stopRinging() {
    if (ringInterval) {
        clearInterval(ringInterval);
        ringInterval = null;
    }
    if (ringAudioCtx) {
        ringAudioCtx.close();
        ringAudioCtx = null;
    }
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

    // Send notification
    try {
        await fetch("/api/notify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ contact: contact.id }),
        });
    } catch (e) {
        console.error("Notification failed:", e);
    }

    // Schedule Enter keypress to auto-click "Join Meeting" after page loads
    try {
        await fetch("/api/auto-join", { method: "POST" });
    } catch (e) {}

    // Navigate directly to Jitsi (first-party, cookies work)
    const jitsiUrl =
        `https://${config.jitsi_domain}/${config.jitsi_room}` +
        `#config.prejoinPageEnabled=false` +
        `&config.filmstrip.disabled=true` +
        `&config.toolbarButtons=[]` +
        `&config.hideConferenceSubject=true` +
        `&config.hideConferenceTimer=true` +
        `&config.disableInviteFunctions=true` +
        `&config.notifications=[]` +
        `&config.disableThirdPartyRequests=true` +
        `&userInfo.displayName="${encodeURIComponent(config.display_name)}"`;
    window.location.href = jitsiUrl;
}

async function answerIncoming() {
    stopRinging();
    clearIncoming();
    try {
        await fetch("/api/auto-join", { method: "POST" });
    } catch (e) {}
    const jitsiUrl =
        `https://${config.jitsi_domain}/${config.jitsi_room}` +
        `#config.prejoinPageEnabled=false` +
        `&config.filmstrip.disabled=true` +
        `&config.toolbarButtons=[]` +
        `&config.hideConferenceSubject=true` +
        `&config.hideConferenceTimer=true` +
        `&config.disableInviteFunctions=true` +
        `&config.notifications=[]` +
        `&config.disableThirdPartyRequests=true` +
        `&userInfo.displayName="${encodeURIComponent(config.display_name)}"`;
    window.location.href = jitsiUrl;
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
        case "ringing":
            answerIncoming();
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
