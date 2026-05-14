#!/bin/bash
sleep 5

# Set volume to 150% (persists across reboots via this script)
wpctl set-volume @DEFAULT_SINK@ 1.5

unclutter -idle 0 &

chromium     --kiosk     --noerrdialogs     --disable-infobars     --disable-session-crashed-bubble     --disable-translate     --no-first-run     --start-fullscreen     --use-fake-ui-for-media-stream     --autoplay-policy=no-user-gesture-required     --enable-features=WebRTC     --ozone-platform=wayland     --password-store=basic     --load-extension=/home/sutlief/videocom/chrome-extension     --disable-features=ThirdPartyCookiePhaseout     --disable-notifications     http://localhost:5000
