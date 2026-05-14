# VideoCom — 2-Button Video Call Kiosk for Elderly Family Members

A Raspberry Pi-based video calling kiosk designed for elderly or sight-impaired users. The user presses one of two physical buttons to call a family member. When idle, the screen displays the time in giant letters.

## How It Works

1. **Idle state**: A giant clock fills the screen (readable from across the room)
2. **Mom presses Button 1 (F1)**: Sends a push notification to Person 1's phone, then auto-joins a Jitsi video call
3. **Mom presses Button 2 (F2)**: Same, but notifies Person 2
4. **Either party hangs up**: The Pi detects it's alone and returns to the clock
5. **Family calls Mom**: They trigger the Pi's API from their phone (via iOS/Android Shortcut), the Pi plays a ringing sound, and Mom presses any button to answer

## Hardware Required

| Item | Approx. Cost | Notes |
|------|-------------|-------|
| Raspberry Pi 5 (1GB+) | $40 | 2GB works too; 1GB is the minimum |
| USB-C power supply | $12 | Official Pi 5 PSU recommended |
| MicroSD card (16GB+) | $8 | |
| HDMI display/monitor | varies | Any TV or monitor with HDMI input |
| USB webcam | $20-40 | Most USB cameras include a microphone |
| 2-key USB macro keyboard | $15 | e.g., Ecarke 2-Key Gaming Keyboard |
| Speakers | $10+ | Plug into monitor's headphone jack (HDMI carries audio) |
| Micro-HDMI to HDMI cable | $8 | |

**Total: ~$100-130** (excluding the display)

## Software Requirements

- Raspberry Pi OS (Bookworm, 64-bit Desktop) with labwc/Wayland compositor
- A [Pushover](https://pushover.net/) account ($5 one-time per receiving device)
- A Google account (for Jitsi authentication)
- [Tailscale](https://tailscale.com/) (free) for remote incoming calls
- Family members need: Pushover app + Jitsi Meet app (both free) on their phones

## Setup Guide

### 1. Flash Raspberry Pi OS

Use the [Raspberry Pi Imager](https://www.raspberrypi.com/software/) to flash **Raspberry Pi OS (64-bit, Desktop)** to your SD card. During setup:
- Set a username and password
- Enable SSH
- Configure WiFi

### 2. Set Up SSH from Your Computer

```bash
# Generate SSH key (if you don't have one)
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519 -N ""

# Copy key to Pi (requires Pi's password once)
ssh-copy-id USERNAME@HOSTNAME.local

# (Optional) Enable passwordless sudo on Pi
ssh -t USERNAME@HOSTNAME.local \
  "sudo bash -c 'echo \"USERNAME ALL=(ALL) NOPASSWD: ALL\" > /etc/sudoers.d/USERNAME'"
```

### 3. Deploy and Run Setup

```bash
scp -r videocom/ USERNAME@HOSTNAME.local:~/videocom/
ssh USERNAME@HOSTNAME.local "cd ~/videocom && chmod +x setup_pi.sh && ./setup_pi.sh"
```

### 4. Configure Pushover

1. Create a Pushover account at [pushover.net](https://pushover.net/)
2. Create an Application (e.g., "Mom Video Call") — note the **API Token**
3. Note each family member's **User Key** from their Pushover dashboard
4. Edit `~/videocom/config.json` on the Pi:

```json
{
  "jitsi_room": "YourUniqueRoomName2026",
  "jitsi_domain": "meet.jit.si",
  "pushover_app_token": "your_app_token_here",
  "call_token": "a_random_secret_string",
  "contacts": {
    "person1": {
      "pushover_user_key": "their_user_key",
      "button_key": "F1",
      "label": "Alice"
    },
    "person2": {
      "pushover_user_key": "their_user_key",
      "button_key": "F2",
      "label": "Bob"
    }
  },
  "allowed_callers": ["Alice", "Bob"],
  "display_name": "Mom",
  "ring_duration_seconds": 30
}
```

### 5. Program the 2-Key Keyboard

Using the keyboard's configuration software (usually Windows-only):
- Set **left key** to send `F1`
- Set **right key** to send `F2`

### 6. Authenticate with Jitsi (One-Time)

meet.jit.si requires a Google login to create meeting rooms. This must be done once with a keyboard and mouse plugged into the Pi:

```bash
ssh USERNAME@HOSTNAME.local

# Kill the kiosk browser
pkill chromium

# Launch Chromium in normal mode
export WAYLAND_DISPLAY=wayland-0 XDG_RUNTIME_DIR=/run/user/$(id -u)
chromium --ozone-platform=wayland --password-store=basic \
    https://meet.jit.si/YourRoomName &
```

On the Pi's screen: click "Join meeting", sign in with Google when prompted. Once in the room, the login persists. Reboot to return to kiosk mode: `sudo reboot`

### 7. Set Up Tailscale (Remote Incoming Calls)

Tailscale lets family members call Mom from anywhere, not just the local network.

**On the Pi:**
```bash
sudo tailscale up
# Visit the printed URL to authenticate with your Tailscale account
tailscale ip  # Note this IP (e.g., 100.x.x.x)
```

**On family members' phones:**
1. Install the Tailscale app and sign in with the same account
2. The Pi is now reachable at its Tailscale IP from anywhere

### 8. Set Up Phone Shortcuts (Calling Mom)

Create an iOS Shortcut (or Android equivalent) with two actions:

1. **Get Contents of URL**
   - URL: `http://TAILSCALE_IP:5000/api/call-mom`
   - Method: POST
   - Body (JSON): `{"caller": "YourName", "token": "your_call_token"}`

2. **Open URL**: `https://meet.jit.si/YourRoomName`

Add this shortcut to your home screen. Tap it to ring Mom's kiosk and join the call.

### 9. Reboot and Test

```bash
sudo reboot
```

After boot (~15 seconds), the clock should appear. Press a button to test calling.

## Architecture

```
┌──────────────────────────────────────────────┐
│  Raspberry Pi                                │
│                                              │
│  ┌──────────────┐    ┌───────────────────┐   │
│  │ Flask Server  │◄──►│ Chromium (Kiosk)  │  │
│  │  (port 5000)  │    │                   │  │
│  └──────┬────────┘    │  Clock ◄──► Jitsi │  │
│         │             │  Chrome Extension  │  │
│         │             └───────────────────┘   │
│         │                                     │
└─────────┼─────────────────────────────────────┘
          │
          ├──► Pushover API ──► Phone notification
          │
          ◄── Tailscale ◄── Phone shortcut (incoming call)
```

**Key components:**
- **Flask backend** (`server.py`): Pushover notifications, incoming call signaling, wtype auto-join
- **Frontend** (`static/app.js`): Clock display, incoming call polling with audible ring, keyboard handling
- **Chrome extension** (`chrome-extension/`): Runs in Jitsi's page context (world: MAIN) to auto-click buttons, hide toolbar, detect when alone via `APP.conference._room`, and handle F1/F2 hangup
- **Direct navigation**: Chromium navigates directly to meet.jit.si (not iframe) so Google auth cookies work
- **wtype**: Wayland key injection to auto-press Enter on Jitsi's pre-join screen

## Maintenance

### If the Google session expires
Re-do step 6 above (one-time login with keyboard/mouse on the Pi).

### Updating the software
```bash
scp -r videocom/ USERNAME@HOSTNAME.local:~/videocom/
ssh USERNAME@HOSTNAME.local "sudo systemctl restart videocom && pkill chromium"
```
Chromium auto-relaunches via labwc autostart.

### Checking logs
```bash
ssh USERNAME@HOSTNAME.local "sudo journalctl -u videocom -f"
```

### Adjusting volume
```bash
ssh USERNAME@HOSTNAME.local "wpctl set-volume @DEFAULT_SINK@ 1.5"
```

## Troubleshooting

| Problem | Solution |
|---------|----------|
| Clock not showing after boot | Check: `sudo systemctl status videocom` and `ps aux \| grep chromium` |
| "Login required" on call | Re-authenticate with Google (step 6) |
| No audio | Check volume: `wpctl set-volume @DEFAULT_SINK@ 1.5` |
| No microphone | Check: `wpctl set-volume @DEFAULT_SOURCE@ 0.85` |
| Pi freezes during call | Reduce resolution or use 2GB+ Pi |
| Button not working | Verify keyboard sends F1/F2: `sudo evtest` |
| 8x8 marketing page appears | Make sure `--disable-popup-blocking` is NOT in start_kiosk.sh |

## License

MIT
