# Twitch-to-Discord GoLive Automation

An Electron application that automates streaming from Twitch to Discord, supporting both audio-only and video (Go Live) modes.

## Features

- **Audio Streaming**: Bot joins Discord voice channel and streams Twitch audio using discord.js + @discordjs/voice
- **Video Mode**: Opens Twitch in headless Chromium and automates Discord Go Live (with caveats)
- **Headless Operation**: Designed for Ubuntu server with Xvfb (no display)
- **CLI Arguments**: Full control via command-line arguments

## Architecture

```
twitch-discord-golive/
├── main.js              # Electron main process
├── index.html           # GUI interface
├── package.json         # Dependencies
├── src/
│   ├── twitch.js        # Puppeteer automation for Twitch
│   ├── discord-automation.js  # xdotool scripts for Discord
│   ├── capture.js       # FFmpeg window capture
│   └── audio-stream.js # Audio streaming bot
└── src/scripts/
    ├── join-voice.sh    # Voice channel automation
    └── go-live.sh       # Go Live button automation
```

## Installation (Ubuntu 22.04+)

### 1. System Dependencies

```bash
# Update and install base dependencies
sudo apt update
sudo apt upgrade -y

# Install Node.js 20.x
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

# Verify Node.js
node --version  # Should be v20.x.x
npm --version

# Install Chromium (required for headless browser)
sudo apt install -y chromium-browser

# Verify chromium
chromium --version

# Install Xvfb for headless operation
sudo apt install -y xvfb x11-utils

# Install FFmpeg
sudo apt install -y ffmpeg

# Verify ffmpeg
ffmpeg -version

# Install streamlink (for audio extraction)
sudo apt install -y streamlink

# Verify streamlink
streamlink --version

# Install xdotool (for Discord automation)
sudo apt install -y xdotool

# Verify xdotool
xdotool --version
```

### 2. Clone and Setup Project

```bash
# Navigate to your project directory
cd ~/twitch-discord-golive

# Install Node.js dependencies
npm install

# If npm install fails due to puppeteer, try:
npm install --ignore-scripts
npm install puppeteer-core@21.6.1 electron@28.1.0
```

### 3. Discord Bot Setup

1. Go to [Discord Developer Portal](https://discord.com/developers/applications)
2. Create a new Application
3. Under "Bot" settings:
   - Click "Add Bot"
   - Copy the **Token** (keep it secret!)
4. Under **OAuth2 > URL Generator**:
   - Check `bot` scope
   - Check permissions: `Connect`, `Speak`, `Stream`
5. Invite the bot to your server using the generated URL

### 4. Environment Variables

Create a `.env` file or set these environment variables:

```bash
# Required for Discord bot
export DISCORD_BOT_TOKEN="your-bot-token-here"

# Optional - can be passed via CLI instead
export DISCORD_GUILD_ID="123456789012345678"
export DISCORD_VOICE_CHANNEL_ID="123456789012345678"
export TWITCH_CHANNEL="channel_name"
```

### 5. Running the Application

#### With GUI (if you have a display):
```bash
cd ~/twitch-discord-golive
npm start -- --twitch-channel=saskvids --voice-channel-id=123456 --guild-id=789012
```

#### Headless (XVFB):
```bash
# Start virtual display
Xvfb :99 -screen 0 1920x1080x24 &
export DISPLAY=:99

# Run the app
cd ~/twitch-discord-golive
npm start -- --twitch-channel=saskvids --voice-channel-id=123456 --guild-id=789012
```

#### Audio-only mode (reliable, recommended):
```bash
Xvfb :99 -screen 0 1920x1080x24 &
export DISPLAY=:99

cd ~/twitch-discord-golive
npm start -- --mode=audio --twitch-channel=saskvids --voice-channel-id=123456 --guild-id=789012
```

#### Video mode (requires manual Go Live):
```bash
Xvfb :99 -screen 0 1920x1080x24 &
export DISPLAY=:99

cd ~/twitch-discord-golive
npm start -- --mode=video --twitch-channel=saskvids
```

### 6. CLI Arguments

| Argument | Description | Example |
|----------|-------------|---------|
| `--twitch-channel` | Twitch channel name | `--twitch-channel=saskvids` |
| `--voice-channel-id` | Discord voice channel ID | `--voice-channel-id=123456789` |
| `--guild-id` | Discord guild/server ID | `--guild-id=987654321` |
| `--mode` | Stream mode: `audio` or `video` | `--mode=audio` |

## IMPORTANT: Discord Go Live Limitations

### Why Full Video Automation is Not Possible

Discord's "Go Live" feature uses **WebRTC** for streaming, which requires:

1. **Actual GPU/hardware acceleration** - Not available in headless environments
2. **Direct browser window access** - Requires user gesture and permission
3. **No public API** - Discord doesn't expose Go Live functionality

### What Works

| Mode | Description | Automation Level |
|------|-------------|------------------|
| **Audio** | Bot streams Twitch audio to Discord voice | ✅ Fully automated |
| **Video** | Opens Twitch browser for manual Go Live | ⚠️ Browser opens, requires manual Go Live click |

### For Full Video Streaming

Options for video streaming:

1. **OBS Studio** (Recommended):
   - Add browser source with Twitch stream
   - Use OBS-DS (Discord Stream) plugin
   - Or use restream to multiple platforms

2. **Manual Go Live**:
   - App opens Twitch in Chromium at display :99
   - User manually clicks "Go Live" in Discord
   - Selects the Twitch browser window
   - Starts streaming

3. **Stage Channel** (undocumented):
   - Some users report using Stage channels with custom streaming
   - Requires reverse engineering Discord's API

## Troubleshooting

### "Chromium not found"
```bash
sudo apt install chromium-browser
# Or for Ubuntu 24.04:
sudo apt install chromium
```

### "xdotool: Cannot find window"
- Ensure Discord desktop app is running
- Try using `--name` with full or partial window title

### "FFmpeg process failed"
```bash
# Check ffmpeg is installed
ffmpeg -version

# If using custom ffmpeg-static path:
npm rebuild
```

### "Discord bot won't join voice"
- Verify bot has permissions: Connect, Speak, Stream
- Check bot token is valid
- Ensure voice channel ID is correct

### Audio quality issues
```bash
# Check streamlink is working
streamlink https://twitch.tv/CHANNEL audio_only --stdout | head -c 1000
```

## Security Notes

- Never commit your `.env` file or expose bot tokens
- Bot tokens should be stored securely (secret manager, encrypted file)
- The bot only needs voice permissions, not admin

## Stopping the Stream

```bash
# Stop all related processes
pkill -f 'twitch-discord-golive'
pkill -f 'electron'
pkill -f 'chromium'

# Or use the app's stop function (if GUI is running)
# Click "Stop Stream" button
```

## Full Automation Script Example

```bash
#!/bin/bash
# Complete start script for headless audio streaming

export DISPLAY=:99
export DISCORD_BOT_TOKEN="your-token-here"
export DISCORD_GUILD_ID="123456789"
export DISCORD_VOICE_CHANNEL_ID="987654321"

# Start Xvfb if not running
pgrep Xvfb > /dev/null || Xvfb :99 -screen 0 1920x1080x24 &

# Wait for display
sleep 2

# Start the application
cd ~/twitch-discord-golive
npm start -- --mode=audio --twitch-channel=saskvids
```

## License

MIT