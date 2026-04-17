#!/bin/bash
# Discord Voice Channel Join Script
# Usage: bash join-voice.sh <channel_id>
# Requires: xdotool, Discord desktop app running

# Configuration
DISPLAY=${DISPLAY:-:99}
CHANNEL_ID=${1:-}

if [ -z "$CHANNEL_ID" ]; then
    echo "Usage: join-voice.sh <channel_id>"
    exit 1
fi

# Find Discord window
DISCORD_WIN=$(xdotool search --name Discord 2>/dev/null | head -1)

if [ -z "$DISCORD_WIN" ]; then
    echo "Discord window not found. Please ensure Discord is running."
    exit 1
fi

echo "Found Discord window: $DISCORD_WIN"

# Focus Discord window
xdotool windowactivate --sync $DISCORD_WIN

# Navigate to voice channels
# Typical Discord UI: Left sidebar > Voice Channels section
# Coordinates are approximate - adjust based on your Discord theme/size

# Step 1: Click on voice channels area (left sidebar)
xdotool mousemove 100 350 click 1
sleep 0.5

# Step 2: Search for channel or scroll to find it
xdotool type "$CHANNEL_ID"
sleep 1

# Alternative: Use Discord URL to jump directly
# discord://discord.com/channels/$GUILD_ID/$CHANNEL_ID
xdg-open "discord://discord.com/channels/$CHANNEL_ID" 2>/dev/null || true

echo "Attempted to join voice channel: $CHANNEL_ID"
echo "If not connected, please join manually in Discord."