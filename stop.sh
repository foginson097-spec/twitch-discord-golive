#!/bin/bash
# Stop the stream cleanly

pkill -f 'electron.*twitch-discord' 2>/dev/null
pkill -f 'streamlink' 2>/dev/null
pkill -f 'ffmpeg.*twitch' 2>/dev/null
rm -f /tmp/twitch-discord-*.fifo 2>/dev/null

echo "[$(date)] Stream stopped"
