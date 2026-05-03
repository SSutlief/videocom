# VideoCom — 2-Button Video Call Kiosk for Elderly Family Members

A Raspberry Pi-based video calling kiosk designed for elderly or sight-impaired users. The user presses one of two physical buttons to call a family member. When idle, the screen displays the time in giant letters.

## How It Works

1. **Idle state**: A large clock fills the screen (readable from across the room)
2. **Mom presses Button 1**: Sends a push notification to Person 1's phone with a link to join a Jitsi video call. The Pi immediately joins the call room.
3. **Mom presses Button 2**: Same, but notifies Person 2.
4. **Either party hangs up**: The Pi returns to the clock display.
5. **Family calls Mom**: They join the Jitsi room URL directly. The Pi detects the incoming call and displays a ringing screen. Mom presses any button to answer.

## Hardware Required

| Item | Approx. Cost | Notes |
|------|-------------|-------|
| Raspberry Pi 5 (1GB) | $40 | 2GB works too; 1GB is the minimum |
| USB-C power supply | $12 | Official Pi 5 PSU recommended |
| MicroSD card (16GB+) | $8 | |
| HDMI display/monitor | varies | Any TV or monitor with HDMI input |
| USB webcam | $20-40 | Most USB cameras include a microphone |
| 2-key USB macro keyboard | $15 | e.g., Ecarke 2-Key Gaming Keyboard |
| Speakers or headphones | $10+ | Plug into monitor's headphone jack (HDMI carries audio) |
| Micro-HDMI to HDMI cable | $8 | |

**Total: ~$100-130** (excluding the display)

## Software Requirements

- Raspberry Pi OS (Bookworm, 64-bit Desktop)
- A [Pushover](https://pushover.net/) account ($5 one-time per receiving device) — used to send call notifications to phones
- A Google account (for Jitsi authentication)
- Family members need: Pushover app + Jitsi Meet app (both free) on their phones

## Setup Guide

### 1. Flash Raspberry Pi OS

Use the [Raspberry Pi Imager](https://www.raspberrypi.com/software/) to flash **Raspberry Pi OS (64-bit, Desktop)** to your SD card. During setup:
- Set a username and password
- Enable SSH
- Configure WiFi

### 2. Set Up SSH from Your Computer

From your Mac/PC (replace `USERNAME` and `HOSTNAME` with your Pi's):

```bash
# Generate SSH key (if you don't have one)
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519 -N ""

# Copy key to Pi (requires Pi's password once)
ssh-copy-id USERNAME@HOSTNAME.local

# (Optional) Enable passwordless sudo on Pi
ssh -t USERNAME@HOSTNAME.local "sudo bash -c 'echo \"USERNAME ALL=(ALL) NOPASSWD: ALL\" > /etc/sudoers.d/USERNAME'"
```

### 3. Deploy the Project

```bash
# Copy files to Pi
scp -r videocom/ USERNAME@HOSTNAME.local:~/videocom/

# SSH in and run setup
ssh USERNAME@HOSTNAME.local
cd ~/videocom
chmod +x setup_pi.sh
./setup_pi.sh
```

### 4. Configure Pushover

1. Create a Pushover account at [pushover.net](https://pushover.net/)
2. Create an Application (e.g., "Mom's Video Call") — note the **API Token**
3. Note each family member's **User Key** from their Pushover dashboard
4. Edit `~/videocom/config.json` on the Pi:

```json
{
  "jitsi_room": "YourUniqueRoomName",
  "jitsi_domain": "meet.jit.si",
  "pushover_app_token": "your_app_token_here",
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
# SSH into the Pi
ssh USERNAME@HOSTNAME.local

# Kill the kiosk browser
pkill chromium

# Launch Chromium in normal mode
export WAYLAND_DISPLAY=wayland-0 XDG_RUNTIME_DIR=/run/user/$(id -u)
nohup chromium --ozone-platform=wayland --password-store=basic \
    https://meet.jit.si/YourUniqueRoomName > /dev/null 2>&1 &
```

On the Pi's screen:
1. Click "Join meeting" (or navigate to the room URL)
2. When prompted, sign in with Google
3. Once in the room, you're done — the login persists

Reboot to return to kiosk mode:
```bash
sudo reboot
```

### 7. Connect Audio

The Pi 5 has no headphone jack. Audio routes over HDMI to your display:
- If your monitor has built-in speakers, it will work automatically
- If not, plug powered speakers or headphones into the monitor's headphone jack

### 8. Reboot and Test

```bash
sudo reboot
```

After boot (~15 seconds), the clock should appear. Press a button to test calling.

## Architecture

```
┌─────────────────────────────────────────────┐
│  Raspberry Pi                                │
│                                              │
│  ┌──────────────┐    ┌──────────────────┐   │
│  │ Flask Server │◄──►│ Chromium (Kiosk) │   │
│  │  (port 5000) │    │                  │   │
│  └──────┬───────┘    │  ┌────────────┐  │   │
│         │            │  │ Clock View │  │   │
│         │            │  │ Jitsi View │  │   │
│         │            │  └────────────┘  │   │
│         │            └──────────────────┘   │
│         │                                    │
└─────────┼────────────────────────────────────┘
          │
          ▼ (Pushover API)
    ┌─────────────┐
    │  Phone App  │ ◄── Receives notification
    │  (Jitsi +   │     with link to join call
    │  Pushover)  │
    └─────────────┘
```

- **Flask backend** (`server.py`): Handles Pushover notifications and incoming-call signaling
- **Frontend** (`static/app.js`): Clock display, Jitsi iframe embed, keyboard event handling
- **systemd service**: Auto-starts Flask on boot
- **labwc autostart**: Launches Chromium in kiosk mode

## Maintenance

### If the Google session expires

The Pi will show "Login required" instead of joining calls. Re-do step 6 above (one-time login with keyboard/mouse).

### Updating the software

From your Mac/PC:
```bash
scp -r videocom/ USERNAME@HOSTNAME.local:~/videocom/
ssh USERNAME@HOSTNAME.local "sudo systemctl restart videocom && pkill chromium"
```
Chromium will auto-relaunch via the labwc autostart.

### Checking logs

```bash
ssh USERNAME@HOSTNAME.local "sudo journalctl -u videocom -f"
```

## Display Resolution

The setup script configures 1280x720 (720p) to conserve memory on the 1GB Pi. If you have a 2GB+ Pi, you can increase this by editing `~/.config/labwc/autostart`:

```bash
wlr-randr --output HDMI-A-2 --mode 1920x1080 &
```

## Incoming Calls (Family Calling Mom)

The Pi exposes a local API endpoint for incoming call signaling. To call Mom, family members can:

1. **Simply join the Jitsi room** — the Pi polls for participants and shows a ringing screen
2. **Hit the Pi's API** (if on the same network):
   ```bash
   curl -X POST http://PI_IP:5000/api/call-mom \
     -H "Content-Type: application/json" \
     -d '{"caller": "Alice", "token": "your_call_token"}'
   ```

## Troubleshooting

| Problem | Solution |
|---------|----------|
| Clock not showing after boot | Check: `sudo systemctl status videocom` and `ps aux \| grep chromium` |
| "Login required" on call | Re-authenticate with Google (step 6) |
| No audio | Check volume: `wpctl set-volume @DEFAULT_SINK@ 1.0` |
| No microphone | Check: `wpctl set-volume @DEFAULT_SOURCE@ 0.85` |
| Pi freezes during call | Reduce resolution, close other apps, or upgrade to 2GB Pi |
| Button not working | Verify keyboard sends F1/F2: `sudo evtest` |

## License

MIT
