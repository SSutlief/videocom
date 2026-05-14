#!/bin/bash
# Raspberry Pi 5 setup script for VideoCall Kiosk
# Run this on the Pi after copying the project files over
#
# Prerequisites:
#   - Raspberry Pi 5 (1GB+ RAM) with Raspberry Pi OS (Bookworm)
#   - SSH access configured
#   - USB camera plugged in
#   - HDMI display connected
#   - 2-key USB macro keyboard programmed to send F1 and F2

set -e

echo "=== VideoCall Kiosk Setup ==="
echo ""

PI_USER=$(whoami)
PI_HOME=$(eval echo ~$PI_USER)
PROJECT_DIR="$PI_HOME/videocom"

echo "[1/8] Updating system packages..."
sudo apt-get update -qq
sudo apt-get install -y -qq unclutter wtype python3-venv

echo "[2/8] Setting up Python environment..."
cd "$PROJECT_DIR"
python3 -m venv venv
source venv/bin/activate
pip install --no-cache-dir -q -r requirements.txt

if [ ! -f "$PROJECT_DIR/config.json" ]; then
    echo "[!] No config.json found. Copying example..."
    cp "$PROJECT_DIR/config.example.json" "$PROJECT_DIR/config.json"
    echo "[!] IMPORTANT: Edit $PROJECT_DIR/config.json with your Pushover keys!"
fi

echo "[3/8] Installing systemd service..."
cat > /tmp/videocom.service << EOF
[Unit]
Description=VideoCall Kiosk Backend
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$PI_USER
WorkingDirectory=$PROJECT_DIR
ExecStart=$PROJECT_DIR/venv/bin/python server.py
Restart=always
RestartSec=5
Environment=FLASK_ENV=production

[Install]
WantedBy=multi-user.target
EOF
sudo mv /tmp/videocom.service /etc/systemd/system/videocom.service
sudo systemctl daemon-reload
sudo systemctl enable videocom.service
sudo systemctl start videocom.service

echo "[4/8] Configuring display (720p)..."
mkdir -p "$PI_HOME/.config/labwc"
cat > "$PI_HOME/.config/labwc/autostart" << EOF
wlr-randr --output HDMI-A-2 --mode 1280x720 &
sleep 2
$PROJECT_DIR/start_kiosk.sh &
EOF

echo "[5/8] Creating kiosk launcher..."
cat > "$PROJECT_DIR/start_kiosk.sh" << EOF
#!/bin/bash
sleep 5
wpctl set-volume @DEFAULT_SINK@ 1.5
unclutter -idle 0 &
chromium \\
    --kiosk \\
    --noerrdialogs \\
    --disable-infobars \\
    --disable-session-crashed-bubble \\
    --disable-translate \\
    --no-first-run \\
    --start-fullscreen \\
    --use-fake-ui-for-media-stream \\
    --autoplay-policy=no-user-gesture-required \\
    --enable-features=WebRTC \\
    --ozone-platform=wayland \\
    --password-store=basic \\
    --load-extension=$PROJECT_DIR/chrome-extension \\
    --disable-features=ThirdPartyCookiePhaseout \\
    --disable-notifications \\
    http://localhost:5000
EOF
chmod +x "$PROJECT_DIR/start_kiosk.sh"

echo "[6/8] Disabling keyring prompts..."
mkdir -p "$PI_HOME/.config/autostart"
cat > "$PI_HOME/.config/autostart/gnome-keyring-ssh.desktop" << 'EOF'
[Desktop Entry]
Type=Application
Name=GNOME Keyring: SSH Agent
Hidden=true
EOF
cat > "$PI_HOME/.config/autostart/gnome-keyring-secrets.desktop" << 'EOF'
[Desktop Entry]
Type=Application
Name=GNOME Keyring: Secret Service
Hidden=true
EOF

echo "[7/8] Configuring audio..."
wpctl set-volume @DEFAULT_SINK@ 1.5 2>/dev/null || true
wpctl set-volume @DEFAULT_SOURCE@ 0.85 2>/dev/null || true

echo "[8/8] Installing Tailscale (for remote incoming calls)..."
if ! command -v tailscale &>/dev/null; then
    curl -fsSL https://tailscale.com/install.sh | sh
    echo "[!] Run 'sudo tailscale up' and visit the auth URL to connect."
else
    echo "Tailscale already installed."
fi

echo ""
echo "=== Setup Complete ==="
echo ""
echo "Next steps:"
echo "  1. Edit $PROJECT_DIR/config.json with your Pushover API keys"
echo "  2. Authenticate with Jitsi (one-time, requires keyboard/mouse):"
echo "     - Reboot the Pi, then: pkill chromium"
echo "     - Launch normal browser (see README)"
echo "     - Log in with Google at meet.jit.si"
echo "     - Reboot again to return to kiosk mode"
echo "  3. Activate Tailscale: sudo tailscale up"
echo "     Visit the printed URL to authenticate."
echo "  4. Program your 2-key keyboard to send F1 and F2"
echo "  5. Reboot: sudo reboot"
echo ""
echo "The system will auto-start on boot."
