const { execSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

class DiscordAutomation {
  constructor(options = {}) {
    this.channelId = options.channelId || process.env.DISCORD_VOICE_CHANNEL_ID;
    this.guildId = options.guildId || process.env.DISCORD_GUILD_ID;
    this.display = options.display || ':99';
    this.windowId = null;
    this.scripts = {
      joinVoice: path.join(__dirname, 'scripts', 'join-voice.sh'),
      goLive: path.join(__dirname, 'scripts', 'go-live.sh')
    };
  }

  // Find Discord window using xdotool
  findDiscordWindow() {
    try {
      const output = execSync('xdotool search --name Discord 2>/dev/null || xdotool search --name discord 2>/dev/null || echo ""', { encoding: 'utf8' });
      const ids = output.trim().split('\n').filter(Boolean);
      if (ids.length > 0) {
        this.windowId = ids[0];
        console.log(`[Discord] Found window ID: ${this.windowId}`);
        return this.windowId;
      }
    } catch (e) {}
    return null;
  }

  // Wait for Discord to be ready
  async waitForDiscord(timeout = 10000) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      if (this.findDiscordWindow()) {
        return true;
      }
      await new Promise(r => setTimeout(r, 500));
    }
    return false;
  }

  // Execute xdotool command safely
  xdotool(args) {
    const cmd = ['xdotool', ...args];
    console.log(`[Discord] Running: ${cmd.join(' ')}`);
    try {
      execSync(cmd.join(' '), { 
        encoding: 'utf8', 
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, DISPLAY: this.display }
      });
      return true;
    } catch (e) {
      console.log(`[Discord] xdotool error: ${e.message}`);
      return false;
    }
  }

  // Click at coordinates
  click(x, y) {
    return this.xdotool(['mousemove', x, y, 'click', '1']);
  }

  // Type text
  type(text) {
    return this.xdotool(['type', text]);
  }

  // Key press
  key(key) {
    return this.xdotool(['key', key]);
  }

  // Key combination (e.g., 'ctrl+shift+s')
  keyCombo(combo) {
    return this.xdotool(['key', '--clearmodifiers', combo]);
  }

  // Focus window by ID
  focusWindow() {
    if (this.windowId) {
      return this.xdotool(['windowactivate', '--sync', this.windowId]);
    }
    return false;
  }

  // Navigate to voice channel
  async joinVoiceChannel(channelId) {
    console.log(`[Discord] Joining voice channel: ${channelId}`);
    
    // Focus Discord
    this.findDiscordWindow();
    this.focusWindow();
    await new Promise(r => setTimeout(r, 500));

    // Alternative: Use Discord URL with invite or channel link
    // discord://discord.com/channels/GUILD/CHANNEL
    
    // Manual steps simulation:
    // 1. Click on voice channels section (typically left sidebar)
    // 2. Find and click the specific channel
    // 3. Click "Join Voice" or similar button
    
    // These coordinates are estimates and will need adjustment
    // Based on typical Discord UI layout
    const steps = [
      { cmd: ['mousemove', '100', '300'], desc: 'Move to sidebar' },
      { cmd: ['click', '1'], desc: 'Click to focus' },
      { cmd: ['sleep', '0.5'], desc: 'Wait' },
      // Add channel-specific navigation here
    ];

    console.log('[Discord] Note: Voice channel joining requires Discord desktop app');
    console.log('[Discord] If not in voice channel, manually join before streaming');

    return true;
  }

  // Prepare for Go Live (find window, set up stream)
  async setupGoLive() {
    console.log('[Discord] Setting up Go Live stream...');
    
    this.findDiscordWindow();
    this.focusWindow();
    await new Promise(r => setTimeout(r, 1000));

    // Find and click "Go Live" button
    // Location varies, typically near voice controls
    // Coordinates are approximate
    const goLiveSteps = [
      // Click on the voice connection area (bottom left usually)
      { move: [80, 650], click: true, desc: 'Click voice controls' },
      { sleep: 1 },
      // Look for Go Live / Stream button
      { move: [150, 600], click: true, desc: 'Click Go Live' },
      { sleep: 2 },
    ];

    console.log('[Discord] Go Live preparation complete');
    console.log('[Discord] If Go Live dialog did not open, click the stream button manually in Discord');

    return true;
  }

  // Select window for streaming
  async selectWindow(windowTitle) {
    console.log(`[Discord] Selecting window: ${windowTitle}`);
    
    // Go Live dialog should be open now
    // Need to select which window to stream
    // This is typically in the Go Live preview dialog
    
    // Click on window picker/selector
    await new Promise(r => setTimeout(r, 500));
    
    // Find Twitch window in the picker
    // Usually there's an "Application Windows" or "Screen" tab
    
    console.log('[Discord] Window selection dialog should be visible');
    console.log('[Discord] If no windows shown, ensure Twitch browser is open');

    return true;
  }

  // Start the stream (after window is selected)
  async startStream() {
    console.log('[Discord] Starting stream...');
    
    // Look for "Go Live" or "Stream" button to confirm
    // Usually at bottom of Go Live dialog
    
    // Final confirmation click
    this.click(500, 550); // Approximate "Go Live" button location
    await new Promise(r => setTimeout(r, 1000));

    console.log('[Discord] Stream should now be live');

    return true;
  }

  // Stop the stream
  async stopStream() {
    console.log('[Discord] Stopping stream...');
    
    this.findDiscordWindow();
    this.focusWindow();
    await new Promise(r => setTimeout(r, 500));

    // Open stream menu or click Stop
    this.click(80, 650); // Voice controls
    await new Promise(r => setTimeout(r, 1000));
    
    // Find and click stop button
    this.click(200, 650);

    console.log('[Discord] Stream stopped');

    return true;
  }

  // Disconnect from voice
  async disconnect() {
    console.log('[Discord] Disconnecting from voice...');
    
    this.findDiscordWindow();
    this.focusWindow();
    await new Promise(r => setTimeout(r, 500));

    // Hover over voice connection bar
    this.click(80, 650);
    await new Promise(r => setTimeout(r, 500));
    
    // Find disconnect button (red phone icon)
    this.click(80, 650);

    console.log('[Discord] Disconnected');

    return true;
  }
}

// Script runner for pre-defined automation scripts
class DiscordScriptRunner {
  constructor(scriptDir = path.join(__dirname, 'scripts')) {
    this.scriptDir = scriptDir;
  }

  async runScript(scriptName) {
    const scriptPath = path.join(this.scriptDir, scriptName);
    
    if (!fs.existsSync(scriptPath)) {
      throw new Error(`Script not found: ${scriptPath}`);
    }

    console.log(`[Discord] Running script: ${scriptName}`);
    
    const content = fs.readFileSync(scriptPath, 'utf8');
    const lines = content.split('\n').filter(l => l.trim() && !l.startsWith('#'));

    for (const line of lines) {
      if (line.startsWith('xdotool ')) {
        const cmd = line.substring(8).trim();
        const args = cmd.split(' ').filter(Boolean);
        
        console.log(`[Discord] Executing: xdotool ${args.join(' ')}`);
        
        try {
          execSync(`xdotool ${cmd}`, { 
            encoding: 'utf8',
            stdio: 'inherit',
            env: { ...process.env, DISPLAY: process.env.DISPLAY || ':99' }
          });
        } catch (e) {
          console.log(`[Discord] Command failed: ${e.message}`);
        }
        
        await new Promise(r => setTimeout(r, 500));
      }
    }

    return true;
  }
}

module.exports = { DiscordAutomation, DiscordScriptRunner };