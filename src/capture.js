const { spawn, execSync } = require('child_process');
const path = require('path');

class WindowCapture {
  constructor(options = {}) {
    this.windowId = options.windowId || null;
    this.display = options.display || ':99';
    this.width = options.width || 1920;
    this.height = options.height || 1080;
    this.fps = options.fps || 30;
    this.x = options.x || 0;
    this.y = options.y || 0;
  }

  // Find window by title using xdotool
  async findWindow(title) {
    try {
      const output = execSync(`xdotool search --name "${title}" 2>/dev/null | head -1`, { encoding: 'utf8' });
      const id = output.trim();
      if (id) {
        this.windowId = id;
        console.log(`[Capture] Found window: ${title} (ID: ${id})`);
        return id;
      }
    } catch (e) {}
    
    try {
      // Alternative: list all windows and find match
      const allWindows = execSync('xdotool search --class . 2>/dev/null', { encoding: 'utf8' });
      console.log('[Capture] Available windows:', allWindows.split('\n').slice(0, 5).join(', '));
    } catch (e) {}
    
    return null;
  }

  // Get window geometry
  getWindowGeometry(windowId) {
    try {
      const output = execSync(`xdotool getwindowgeometry ${windowId} 2>/dev/null`, { encoding: 'utf8' });
      const posMatch = output.match(/Position: (\d+),(\d+)/);
      const sizeMatch = output.match(/Geometry: (\d+)x(\d+)/);
      
      if (posMatch && sizeMatch) {
        return {
          x: parseInt(posMatch[1]),
          y: parseInt(posMatch[2]),
          width: parseInt(sizeMatch[1]),
          height: parseInt(sizeMatch[2])
        };
      }
    } catch (e) {}
    
    return null;
  }

  // Capture window using FFmpeg with x11grab
  async captureToStream(outputUrl, options = {}) {
    const ffmpegPath = require('ffmpeg-static');
    
    // If we have a specific window, use it
    const geo = this.windowId ? this.getWindowGeometry(this.windowId) : null;
    const x = geo ? geo.x : this.x;
    const y = geo ? geo.y : this.y;
    const w = geo ? geo.width : this.width;
    const h = geo ? geo.height : this.height;

    console.log(`[Capture] Starting capture: ${w}x${h} at (${x},${y})`);
    
    const ffmpegArgs = [
      '-f', 'x11grab',
      '-framerate', this.fps.toString(),
      '-video_size', `${w}x${h}`,
      '-i', `${this.display}.0+${x},${y}`,
      '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
      '-c:v', 'libx264',
      '-preset', 'ultrafast',
      '-tune', 'zerolatency',
      '-b:v', '2500k',
      '-maxrate', '2500k',
      '-bufsize', '5000k',
      '-g', '60',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-ar', '48000',
      '-ac', 2,
      '-f', 'flv',
      '-reconnect', '1',
      '-reconnect_streamed', '1',
      '-reconnect_delay_max', '5',
      outputUrl
    ];

    console.log('[Capture] FFmpeg command:', ffmpegArgs.join(' '));

    const ffmpegProcess = spawn(ffmpegPath, ffmpegArgs, {
      stdio: ['ignore', 'pipe', 'pipe']
    });

    ffmpegProcess.stderr.on('data', (data) => {
      const line = data.toString();
      if (line.includes('frame=') || line.includes('Error') || line.includes('warning')) {
        console.log('[FFmpeg]', line.trim());
      }
    });

    ffmpegProcess.on('close', (code) => {
      console.log(`[Capture] FFmpeg exited with code ${code}`);
    });

    return ffmpegProcess;
  }

  // Capture browser window specifically
  async captureTwitchWindow() {
    // Find Twitch browser window
    const twitchWindows = await this.findBrowserWindow('Twitch');
    
    if (!twitchWindows) {
      // Try chromium windows
      const chromiumWindows = await this.findBrowserWindow('Chromium');
      if (chromiumWindows) {
        this.windowId = chromiumWindows;
      }
    } else {
      this.windowId = twitchWindows;
    }

    if (!this.windowId) {
      throw new Error('Could not find Twitch browser window. Make sure Chromium is open with Twitch.');
    }

    return this.windowId;
  }

  async findBrowserWindow(name) {
    try {
      const output = execSync(`xdotool search --name "${name}" 2>/dev/null || echo ""`, { encoding: 'utf8' });
      const lines = output.trim().split('\n').filter(Boolean);
      return lines[0] || null;
    } catch {
      return null;
    }
  }

  // Capture from X11 root (full screen or region)
  async captureScreen(region = null) {
    const ffmpegPath = require('ffmpeg-static');
    
    let inputDisplay = `${this.display}.0`;
    let videoSize = `${this.width}x${this.height}`;
    
    if (region) {
      inputDisplay = `${this.display}.0+${region.x},${region.y}`;
      videoSize = `${region.width}x${region.height}`;
    }

    const args = [
      '-f', 'x11grab',
      '-framerate', this.fps.toString(),
      '-video_size', videoSize,
      '-i', inputDisplay,
      '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
      '-c:v', 'libx264',
      '-preset', 'ultrafast',
      '-tune', 'zerolatency',
      '-c:a', 'aac',
      '-f', 'flv',
      'pipe:1' // Output to stdout for piping
    ];

    return spawn(ffmpegPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  }

  // Get list of available X11 windows
  async listWindows() {
    try {
      const output = execSync('xdotool search --class . 2>/dev/null', { encoding: 'utf8' });
      const ids = output.trim().split('\n').filter(Boolean);
      
      const windows = [];
      for (const id of ids.slice(0, 20)) {
        try {
          const geo = this.getWindowGeometry(id);
          const name = execSync(`xdotool getwindowname ${id} 2>/dev/null`, { encoding: 'utf8' }).trim();
          windows.push({ id, name, geo });
        } catch {}
      }
      
      return windows;
    } catch {
      return [];
    }
  }
}

// RTMP streaming to Discord
class DiscordStreamer {
  constructor() {
    this.capture = new WindowCapture();
    this.streamProcess = null;
  }

  async startStream(twitchChannel, discordVoiceChannel) {
    console.log('[Streamer] Note: Direct Discord Go Live streaming via RTMP is not supported by Discord\'s API.');
    console.log('[Streamer] Discord Go Live uses WebRTC which requires manual window selection.');
    console.log('[Streamer] For automated streaming, consider:');
    console.log('[Streamer]   1. OBS Studio with browser source + restream plugin');
    console.log('[Streamer]   2. Using Stage Channel API (undocumented)');
    console.log('[Streamer]   3. Manual Go Live with pre-selected window');
    
    return {
      capture: this.capture,
      instructions: [
        '1. Open Discord desktop app',
        '2. Join voice channel: ' + discordVoiceChannel,
        '3. Click "Go Live" button (camera icon near voice controls)',
        '4. In Go Live dialog, select window containing Twitch stream',
        '5. Click "Go Live" to start streaming'
      ]
    };
  }

  async stopStream() {
    if (this.streamProcess) {
      this.streamProcess.kill();
      this.streamProcess = null;
    }
  }
}

module.exports = { WindowCapture, DiscordStreamer };