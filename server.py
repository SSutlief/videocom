import json
import time
import secrets
import subprocess
import threading
import os
from pathlib import Path
from flask import Flask, render_template, jsonify, request, abort
import requests as http_requests

app = Flask(__name__)

CONFIG_PATH = Path(__file__).parent / "config.json"

# In-memory call signal (for incoming calls from Steven/Robin)
incoming_call = {"active": False, "caller": None, "timestamp": 0}


def load_config():
    with open(CONFIG_PATH) as f:
        return json.load(f)


@app.route("/")
def index():
    config = load_config()
    return render_template("index.html", config=config)


@app.route("/api/notify", methods=["POST"])
def notify():
    config = load_config()
    data = request.get_json()
    contact_id = data.get("contact")

    if contact_id not in config["contacts"]:
        return jsonify({"error": "Unknown contact"}), 400

    contact = config["contacts"][contact_id]
    room_url = f"https://{config['jitsi_domain']}/{config['jitsi_room']}"

    try:
        resp = http_requests.post(
            "https://api.pushover.net/1/messages.json",
            data={
                "token": config["pushover_app_token"],
                "user": contact["pushover_user_key"],
                "message": f"Mom is calling! Join: {room_url}",
                "title": "Mom Wants to Talk",
                "url": room_url,
                "url_title": "Join Video Call",
                "priority": 1,
                "sound": "incoming",
            },
            timeout=10,
        )
        resp.raise_for_status()
        return jsonify({"status": "sent", "contact": contact["label"]})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/call-mom", methods=["POST"])
def call_mom():
    """Endpoint for Steven/Robin to signal they want to call Mom.
    They hit this URL (via a shortcut on their phone) before joining the Jitsi room.
    The Pi will show a ringing screen."""
    config = load_config()
    data = request.get_json() or {}
    caller = data.get("caller", "Someone")
    token = data.get("token", "")

    if config.get("call_token") and token != config.get("call_token"):
        abort(403)

    if caller not in config.get("allowed_callers", []):
        abort(403)

    incoming_call["active"] = True
    incoming_call["caller"] = caller
    incoming_call["timestamp"] = time.time()

    return jsonify({"status": "ringing", "caller": caller})


@app.route("/api/incoming")
def check_incoming():
    """Polled by the frontend to check for incoming calls."""
    # Expire calls after 60 seconds
    if incoming_call["active"] and (time.time() - incoming_call["timestamp"]) > 60:
        incoming_call["active"] = False
        incoming_call["caller"] = None

    return jsonify({
        "active": incoming_call["active"],
        "caller": incoming_call["caller"],
    })


@app.route("/api/incoming/clear", methods=["POST"])
def clear_incoming():
    """Called when mom answers or the ring times out."""
    incoming_call["active"] = False
    incoming_call["caller"] = None
    return jsonify({"status": "cleared"})


@app.route("/api/auto-join", methods=["POST"])
def auto_join():
    """Simulates Enter to click Join Meeting. Chrome extension handles Log-in."""
    def press_enter():
        env = os.environ.copy()
        env["WAYLAND_DISPLAY"] = "wayland-0"
        env["XDG_RUNTIME_DIR"] = f"/run/user/{os.getuid()}"
        time.sleep(12)
        subprocess.run(["wtype", "-k", "Return"], env=env)

    threading.Thread(target=press_enter, daemon=True).start()
    return jsonify({"status": "scheduled"})


@app.route("/api/config")
def get_config():
    config = load_config()
    return jsonify({
        "jitsi_room": config["jitsi_room"],
        "jitsi_domain": config["jitsi_domain"],
        "contacts": {
            k: {"button_key": v["button_key"], "label": v["label"]}
            for k, v in config["contacts"].items()
        },
        "allowed_callers": config["allowed_callers"],
        "display_name": config["display_name"],
        "ring_duration_seconds": config["ring_duration_seconds"],
    })


if __name__ == "__main__":
    import sys
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 5000
    app.run(host="0.0.0.0", port=port, debug=False)
