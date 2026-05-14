// Runs in page's main world on meet.jit.si
// Can access Jitsi's APP global directly

const CLOCK_URL = "http://localhost:5000";
const TARGET_TEXTS = ["join meeting", "join", "log in", "log-in", "login"];

// --- Hide toolbar ---
const style = document.createElement("style");
style.textContent = `
    .new-toolbox, [class*="Toolbox"] { display: none !important; }
`;
(document.head || document.documentElement).appendChild(style);

// --- Auto-click Join/Login buttons ---

function findAndClickButton() {
    const buttons = document.querySelectorAll("button, [role='button'], a");
    for (const el of buttons) {
        const text = (el.textContent || el.innerText || "").trim().toLowerCase();
        for (const target of TARGET_TEXTS) {
            if (text === target) {
                el.click();
                return target;
            }
        }
    }
    return null;
}

let clickAttempts = 0;
const clickInterval = setInterval(() => {
    findAndClickButton();
    clickAttempts++;
    if (clickAttempts > 22) clearInterval(clickInterval);
}, 2000);

const observer = new MutationObserver(() => findAndClickButton());
if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
}
setTimeout(() => { observer.disconnect(); clearInterval(clickInterval); }, 45000);

// --- F1/F2 to hang up ---

window.addEventListener("keydown", (e) => {
    if (e.key === "F1" || e.key === "F2") {
        e.preventDefault();
        e.stopImmediatePropagation();
        window.location.href = CLOCK_URL;
    }
}, true);

// --- Auto-return when alone (using Jitsi's APP global) ---

let aloneTimer = null;
let wasInCall = false;

setInterval(() => {
    try {
        const room = APP.conference._room;
        if (!room) return;
        const count = room.getParticipants().length;

        if (count > 0) {
            wasInCall = true;
            if (aloneTimer) {
                clearTimeout(aloneTimer);
                aloneTimer = null;
            }
        } else if (wasInCall && count === 0) {
            if (!aloneTimer) {
                aloneTimer = setTimeout(() => {
                    window.location.href = CLOCK_URL;
                }, 15000);
            }
        }
    } catch (e) {}
}, 3000);

// Safety: max 2 hour call
setTimeout(() => { window.location.href = CLOCK_URL; }, 2 * 60 * 60 * 1000);
