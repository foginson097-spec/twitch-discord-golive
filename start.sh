#!/bin/bash
# Usage: ./start.sh <twitch_channel> <discord_voice_channel_id> [guild_id]
# Example: ./start.sh ninja 1234567890123456789 987654321098765432

TWITCH_CHANNEL="${1}"
VOICE_CHANNEL_ID="${2}"
GUILD_ID="${3}"
MODE="${4:-audio}"

if [ -z "$TWITCH_CHANNEL" ] || [ -z "$VOICE_CHANNEL_ID" ]; then
    echo "Usage: $0 <twitch_channel> <discord_voice_channel_id> [guild_id] [mode]"
    echo "Example: $0 ninja 1234567890123456789 987654321098765432 audio"
    exit 1
fi

export TWITCH_CHANNEL
export VOICE_CHANNEL_ID
export GUILD_ID
export MODE
export DISCORD_BOT_TOKEN="${DISCORD_BOT_TOKEN}"
export TWITCH_CLIENT_ID="${TWITCH_CLIENT_ID}"
export TWITCH_CLIENT_SECRET="${TWITCH_CLIENT_SECRET}"

cd "$(dirname "$0")"

# Kill any existing instance
./stop.sh 2>/dev/null
sleep 1

# Start in background
echo "[$(date)] Starting stream: twitch.tv/$TWITCH_CHANNEL -> voice $VOICE_CHANNEL_ID (mode: $MODE)"
npm start -- --mode="$MODE" --twitch-channel="$TWITCH_CHANNEL" --voice-channel-id="$VOICE_CHANNEL_ID" --guild-id="$GUILD_ID" &

# Wait for startup
sleep 3
echo "Stream started in background. PID: $!"
