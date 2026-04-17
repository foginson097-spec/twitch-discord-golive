#!/bin/bash
# Discord Go Live Automation Script
# Opens Go Live dialog and attempts to select Twitch browser window
# Note: WebRTC stream selection may require manual intervention

# Configuration
DISPLAY=${DISPLAY:-:99}

# Find Discord window
DISCORD_WIN=$(xdotool search --name Discord 2>/dev/null | head -1)

if [ -z "$DISCORD_WIN" ]; then
    echo "Discord window not found."
    exit 1
fi

echo "Found Discord window: $DISCORD_WIN"

# Focus Discord
xdotool windowactivate --sync $DISCORD_WIN
sleep 0.5

# Find and click the Go Live / Stream button
# Location: Near voice controls at bottom of Discord window
# Button looks like a camera/broadcast icon

# Step 1: Click on voice connection area (bottom left)
xdotool mousemove 80 650
xdotool click 1
sleep 1

# Step 2: Look for stream/Go Live button in the voice control bar
# If button exists at typical location, click it
xdotool mousemove 150 620
xdotool click 1
sleep 2

# Step 3: If Go Live dialog opened, look for window selection
# Typically there's a dropdown showing available windows/screens

# Try to find and select Chromium/Twitch window
TWITCH_WIN=$(xdotool search --name Twitch 2>/dev/null | head -1)

if [ -n "$TWITCH_WIN" ]; then
    echo "Found Twitch window: $TWITCH_WIN"
    # Try to select it in the Go Live dialog
    # This is approximate - UI varies by Discord version
    xdotool mousemove 300 400
    xdotool click 1
    sleep 1
fi

echo "Go Live automation attempted."
echo "If stream did not start, please select the window manually in Discord."