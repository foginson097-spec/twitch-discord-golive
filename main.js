const { app, BrowserWindow, screen, desktopCapturer } = require('electron');
const path = require('path');
const { spawn, exec, execSync } = require('child_process');
const fs = require('fs');

// Global references
let mainWindow = null;
let twitchBrowser = null;
let discordProcess = null;
let ffmpegProcess = null;
let audioStreamProcess = null;
let streamInfo = {
  twitchChannel: null,
  voiceChannelId: null,
  guildId: null,
  mode: 'audio'
};

// Parse command line arguments
function parseArgs() {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--twitch-channel' && args[i + 1]) {
      streamInfo.twitchChannel = args[i + 1];
    } else if (args[i] === '--voice-channel-id' && args[i + 1]) {
      streamInfo.voiceChannelId = args[i + 1];
    } else if (args[i] === '--guild-id' && args[i + 1]) {
      streamInfo.guildId = args[i + 1];
    } else if (args[i] === '--mode' && args[i + 1]) {
      streamInfo.mode = args[i + 1];
    }
  }
  
  // Check env vars as fallback
  streamInfo.twitchChannel = streamInfo.twitchChannel || process.env.TWITCH_CHANNEL;
  streamInfo.voiceChannelId = streamInfo.voiceChannelId || process.env.DISCORD_VOICE_CHANNEL_ID;
  streamInfo.guildId = streamInfo.guildId || process.env.DISCORD_GUILD_ID;
  streamInfo.mode = streamInfo.mode || process.env.STREAM_MODE || 'audio';
}

// Get display geometry
function getDisplayGeometry() {
  try {
    const output = execSync('xrandr --listactivemonitors 2>/dev/null || echo "0"', { encoding: 'utf8' });
    // For headless, default to 1920x1080
    return { width: 1920, height: 1080 };
  } catch {
    return { width: 1920, height: 1080 };
  }
}

function createWindow() {
  const geometry = getDisplayGeometry();
  
  mainWindow = new BrowserWindow({
    width: 800,
    height: 600,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    },
    title: 'Twitch-to-Discord GoLive',
    icon: path.join(__dirname, 'icon.png')
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));
  
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Log startup
  log(`Starting Twitch-to-Discord GoLive in ${streamInfo.mode} mode`);
  log(`Twitch channel: ${streamInfo.twitchChannel || 'not specified'}`);
  log(`Voice channel: ${streamInfo.voiceChannelId || 'not specified'}`);
  
  if (streamInfo.twitchChannel) {
    setTimeout(() => startAutomation(), 1000);
  }
}

function log(message) {
  const timestamp = new Date().toISOString();
  const logLine = `[${timestamp}] ${message}`;
  console.log(logLine);
  
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('log', logLine);
  }
}

function updateStatus(status) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('status', status);
  }
}

// Start the complete automation
async function startAutomation() {
  try {
    log('Starting automation sequence...');
    updateStatus('Starting...');
    
    // Step 1: Open Twitch stream in browser
    if (streamInfo.twitchChannel) {
      await openTwitchStream();
    }
    
    // Step 2: Start audio streaming (works reliably)
    if (streamInfo.mode === 'audio' || streamInfo.mode === 'both') {
      await startAudioStream();
    }
    
    // Step 3: For video mode, prepare Discord Go Live
    if (streamInfo.mode === 'video' || streamInfo.mode === 'both') {
      await setupVideoCapture();
    }
    
    log('Automation started successfully');
    updateStatus('running');
    
  } catch (error) {
    log(`Error starting automation: ${error.message}`);
    updateStatus('error: ' + error.message);
  }
}

// Open Twitch stream in headless Chromium via puppeteer-core
async function openTwitchStream() {
  log('Opening Twitch stream...');
  
  const puppeteer = require('puppeteer-core');
  
  // Find chromium
  const chromePaths = [
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/snap/bin/chromium',
    process.env.CHROME_PATH
  ].filter(Boolean);
  
  let chromePath = null;
  for (const p of chromePaths) {
    try {
      fs.accessSync(p, fs.constants.X_OK);
      chromePath = p;
      break;
    } catch {}
  }
  
  if (!chromePath) {
    throw new Error('Chromium not found. Install with: apt install chromium');
  }
  
  log(`Using Chromium at: ${chromePath}`);
  
  twitchBrowser = await puppeteer.launch({
    headless: 'new',
    executablePath: chromePath,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--window-size=1920,1080'
    ]
  });
  
  const page = await twitchBrowser.newPage();
  await page.setViewport({ width: 1920, height: 1080 });
  
  // Navigate to Twitch channel
  const channelUrl = `https://twitch.tv/${streamInfo.twitchChannel}`;
  log(`Navigating to: ${channelUrl}`);
  
  await page.goto(channelUrl, { waitUntil: 'networkidle0', timeout: 30000 });
  
  // Wait for stream to load
  await page.waitForTimeout(5000);
  
  log(`Twitch stream opened for ${streamInfo.twitchChannel}`);
  
  return twitchBrowser;
}

// Audio streaming using discord.js bot + ffmpeg
async function startAudioStream() {
  log('Starting audio stream to Discord...');
  
  const { spawn: spawn2 } = require('child_process');
  
  // Check if we have streamlink
  let streamlinkPath;
  try {
    execSync('which streamlink', { stdio: 'ignore' });
    streamlinkPath = 'streamlink';
  } catch {
    streamlinkPath = path.join(__dirname, 'node_modules', '.bin', 'streamlink');
  }
  
  // Use streamlink to get audio from Twitch
  const audioUrl = `https://twitch.tv/${streamInfo.twitchChannel}`;
  
  // Start streamlink to extract audio
  const streamlinkProcess = spawn2(streamlinkPath, [
    audioUrl, 'audio',
    '--stdout'
  ], {
    stdio: ['ignore', 'pipe', 'pipe']
  });
  
  // Transform to Discord-compatible audio using ffmpeg
  const ffmpegPath = require('ffmpeg-static');
  
  const ffmpegProcess = spawn2(ffmpegPath, [
    '-f', 's16le',
    '-ar', '48000',
    '-ac', 2,
    '-i', 'pipe:0',
    '-f', 'opus',
    '-ab', '128k',
    '-ar', '48000',
    '-ac', 2,
    'pipe:1'
  ], {
    stdio: ['pipe', 'pipe', 'pipe']
  });
  
  streamlinkProcess.stdout.pipe(ffmpegProcess.stdin);
  
  // Now connect to Discord and stream
  await connectToDiscordVoice(ffmpegProcess.stdout);
  
  log('Audio stream connected');
}

// Connect to Discord voice and stream audio
async function connectToDiscordVoice(audioStream) {
  const { Client, GatewayIntentBits } = require('discord.js');
  const { createAudioPlayer, createAudioResource, entersState, VoiceConnectionStatus, joinVoiceChannel } = require('@discordjs/voice');
  
  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildVoiceStates
    ]
  });
  
  await client.login(process.env.DISCORD_BOT_TOKEN);
  
  log('Discord bot logged in');
  
  // Wait for client to be ready
  await new Promise(resolve => {
    if (client.readyAt) resolve();
    client.once('ready', resolve);
  });
  
  if (!streamInfo.voiceChannelId) {
    log('No voice channel ID specified, audio stream ready but not connected');
    log('Set DISCORD_VOICE_CHANNEL_ID to auto-join');
    return;
  }
  
  // Join voice channel
  const connection = joinVoiceChannel({
    channelId: streamInfo.voiceChannelId,
    guildId: streamInfo.guildId,
    adapterCreator: client.guilds.cache.first().voiceAdapterCreator,
    selfDeaf: false
  });
  
  // Create audio player with stream resource
  const player = createAudioPlayer();
  
  // We need to use a custom stream source
  const { Readable } = require('stream');
  const audioReadable = new Readable({
    read() {
      // This will be called when ffmpeg writes
    }
  });
  
  // Pipe ffmpeg output to audioReadable
  audioStream.on('data', (chunk) => {
    audioReadable.push(chunk);
  });
  
  audioStream.on('end', () => {
    audioReadable.push(null);
  });
  
  const resource = createAudioResource(audioReadable);
  player.play(resource);
  
  connection.subscribe(player);
  
  connection.on(VoiceConnectionStatus.Ready, () => {
    log('Voice connection ready');
  });
  
  log(`Connected to voice channel ${streamInfo.voiceChannelId}`);
}

// Setup video capture for Go Live
async function setupVideoCapture() {
  log('Video mode: Opening Discord for Go Live');
  log('NOTE: Discord Go Live requires manual interaction for WebRTC stream');
  log('The Twitch browser is ready at display :99');
  
  // Discord Go Live cannot be fully automated as it uses WebRTC
  // which requires actual GPU acceleration and user gesture
  // 
  // Options:
  // 1. Use OBS with browser source to capture Twitch
  // 2. Manual: Open Discord, click Go Live, select window
  // 3. Use Stage channel API (undocumented)
  
  updateStatus('video_mode_manual');
  
  log('To stream video:');
  log('1. Open Discord desktop app');
  log('2. Join voice channel: ' + streamInfo.voiceChannelId);
  log('3. Click "Go Live" button');
  log('4. Select window/window containing Twitch stream');
  log('5. Start streaming');
}

// Run xdotool automation script
async function runDiscordAutomation(scriptPath) {
  if (!fs.existsSync(scriptPath)) {
    throw new Error(`Automation script not found: ${scriptPath}`);
  }
  
  const scriptContent = fs.readFileSync(scriptPath, 'utf8');
  const lines = scriptContent.split('\n').filter(l => l.trim() && !l.startsWith('#'));
  
  for (const line of lines) {
    const [cmd, ...args] = line.split(' ');
    if (cmd === 'xdotool') {
      const fullCmd = `xdotool ${args.join(' ')}`;
      log(`Executing: ${fullCmd}`);
      execSync(fullCmd, { encoding: 'utf8', stdio: 'inherit' });
    }
  }
}

// Capture browser window for streaming
async function captureBrowserWindow() {
  log('Starting browser window capture...');
  
  const sources = await desktopCapturer.getSources({
    types: ['window'],
    thumbnailSize: { width: 1920, height: 1080 }
  });
  
  const twitchWindow = sources.find(s => 
    s.name.toLowerCase().includes('twitch') ||
    s.name.includes(streamInfo.twitchChannel)
  );
  
  if (!twitchWindow) {
    throw new Error('Could not find Twitch browser window');
  }
  
  log(`Capturing window: ${twitchWindow.name}`);
  return twitchWindow.id;
}

// Graceful shutdown
async function shutdown() {
  log('Shutting down...');
  
  if (twitchBrowser) {
    try {
      await twitchBrowser.close();
    } catch (e) {}
  }
  
  if (ffmpegProcess) {
    ffmpegProcess.kill();
  }
  
  if (audioStreamProcess) {
    audioStreamProcess.kill();
  }
  
  if (discordProcess) {
    discordProcess.kill();
  }
  
  log('Shutdown complete');
  app.quit();
}

// Handle signals
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

// App lifecycle
app.whenReady().then(() => {
  parseArgs();
  createWindow();
  
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// Export for IPC communication
module.exports = { log, updateStatus, shutdown };