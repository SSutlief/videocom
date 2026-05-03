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

# Update system
echo "[1/7] Updating system packages..."
sudo apt-get update -qq
sudo apt-get install -y -qq unclutter python3-venv

# Create Python virtual environment
echo "[2/7] Setting up Python environment..."
cd "$PROJECT_DIR"
python3 -m venv venv
source venv/bin/activate
pip install --no-cache-dir -q -r requirements.txt

# Copy config if not exists
if [ ! -f "$PROJECT_DIR/config.json" ]; then
    echo "[!] No config.json found. Copying example..."
    cp "$PROJECT_DIR/config.example.json" "$PROJECT_DIR/config.json"
    echo "[!] IMPORTANT: Edit $PROJECT_DIR/config.json with your Pushover keys!"
fi

# Install systemd service
echo "[3/7] Installing systemd service..."
sed "s|{{USER}}|$PI_USER|g; s|{{HOME}}|$PI_HOME|g" \
    "$PROJECT_DIR/systemd/videocom.service.template" | \
    sudo tee /etc/systemd/system/videocom.service > /dev/null
sudo systemctl daemon-reload
sudo systemctl enable videocom.service
sudo systemctl start videocom.service

# Set screen resolution to 720p for memory savings
echo "[4/7] Configuring display (720p)..."
mkdir -p "$PI_HOME/.config/labwc"
cat > "$PI_HOME/.config/labwc/autostart" << EOF
wlr-randr --output HDMI-A-2 --mode 1280x720 &
sleep 2
$PROJECT_DIR/start_kiosk.sh &
EOF

# Create kiosk launcher
echo "[5/7] Creating kiosk launcher..."
cat > "$PROJECT_DIR/start_kiosk.sh" << EOF
#!/bin/bash
sleep 5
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
    http://localhost:5000
EOF
chmod +x "$PROJECT_DIR/start_kiosk.sh"

# Disable keyring prompts
echo "[6/7] Disabling keyring prompts..."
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

# Set audio levels
echo "[7/7] Configuring audio..."
wpctl set-volume @DEFAULT_SINK@ 1.0 2>/dev/null || true
wpctl set-volume @DEFAULT_SOURCE@ 0.85 2>/dev/null || true

echo ""
echo "=== Setup Complete ==="
echo ""
echo "Next steps:"
echo "  1. Edit $PROJECT_DIR/config.json with your Pushover API keys"
echo "  2. Authenticate with Jitsi (one-time, requires keyboard/mouse):"
echo "     - Reboot the Pi"
echo "     - Temporarily stop kiosk: pkill chromium"
echo "     - Launch normal browser: see README for instructions"
echo "     - Log in with Google at meet.jit.si"
echo "     - Reboot again to return to kiosk mode"
echo "  3. Plug in your 2-key keyboard (programmed to F1 and F2)"
echo "  4. Reboot: sudo reboot"
echo ""
echo "The system will auto-start on boot."
