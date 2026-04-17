const { Client, GatewayIntentBits } = require('discord.js');
const { createAudioPlayer, createAudioResource, joinVoiceChannel, VoiceConnectionStatus, entersState } = require('@discordjs/voice');
const { spawn, execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

class AudioStreamer {
  constructor(options = {}) {
    this.token = options.token || process.env.DISCORD_BOT_TOKEN;
    this.guildId = options.guildId || process.env.DISCORD_GUILD_ID;
    this.channelId = options.channelId || process.env.DISCORD_VOICE_CHANNEL_ID;
    this.twitchChannel = options.twitchChannel || process.env.TWITCH_CHANNEL;
    
    this.client = null;
    this.connection = null;
    this.player = null;
    this.streamProcess = null;
    this.ffmpegProcess = null;
    this.isStreaming = false;
  }

  // Initialize Discord client
  async login() {
    if (!this.token) {
      throw new Error('DISCORD_BOT_TOKEN is required. Set environment variable or pass in options.');
    }

    this.client = new Client({
      intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildVoiceStates
      ]
    });

    return new Promise((resolve, reject) => {
      this.client.once('ready', () => {
        console.log('[Audio] Discord bot logged in as:', this.client.user.tag);
        resolve();
      });

      this.client.once('error', (err) => {
        reject(err);
      });

      this.client.login(this.token).catch(reject);
    });
  }

  // Join voice channel
  async joinChannel() {
    if (!this.channelId) {
      throw new Error('DISCORD_VOICE_CHANNEL_ID is required');
    }

    const guild = this.guildId 
      ? this.client.guilds.cache.get(this.guildId)
      : this.client.guilds.cache.first();

    if (!guild) {
      throw new Error('Guild not found');
    }

    console.log('[Audio] Joining voice channel:', this.channelId);

    this.connection = joinVoiceChannel({
      channelId: this.channelId,
      guildId: guild.id,
      adapterCreator: guild.voiceAdapterCreator,
      selfDeaf: false,
      selfMute: false
    });

    // Wait for connection to be ready
    await entersState(this.connection, VoiceConnectionStatus.Ready, 30000);

    console.log('[Audio] Connected to voice channel');

    // Create audio player
    this.player = createAudioPlayer();
    this.connection.subscribe(this.player);

    this.player.on('error', (err) => {
      console.log('[Audio] Player error:', err.message);
    });

    return this.connection;
  }

  // Start streaming from Twitch to Discord
  async startStream() {
    if (this.isStreaming) {
      console.log('[Audio] Already streaming');
      return;
    }

    console.log('[Audio] Starting audio stream from Twitch...');

    // Use streamlink to get audio stream from Twitch
    let streamlinkPath;
    try {
      execSync('which streamlink', { stdio: 'ignore' });
      streamlinkPath = 'streamlink';
    } catch {
      // Try local installation
      const localPath = path.join(__dirname, 'node_modules', '.bin', 'streamlink');
      if (fs.existsSync(localPath)) {
        streamlinkPath = localPath;
      } else {
        throw new Error('streamlink not found. Install with: npm install -g streamlink');
      }
    }

    const streamUrl = `https://twitch.tv/${this.twitchChannel}`;
    console.log('[Audio] Stream URL:', streamUrl);

    // FFmpeg path
    const ffmpegPath = require('ffmpeg-static');

    // Create a passthrough stream for audio
    const { Readable, PassThrough } = require('stream');
    
    // Set up streamlink to get audio
    // streamlink outputs to stdout with best audio quality
    this.streamProcess = spawn(streamlinkPath, [
      streamUrl,
      'audio_only',
      '--stdout'
    ], {
      stdio: ['ignore', 'pipe', 'pipe']
    });

    // FFmpeg to transform audio to Discord-compatible format
    this.ffmpegProcess = spawn(ffmpegPath, [
      '-y',
      '-reconnect',
      '1',
      '-reconnect_streamed',
      '1',
      '-reconnect_delay_max',
      '5',
      '-i', 'pipe:0',
      '-f', 's16le',
      '-ar', '48000',
      '-ac', 2,
      '-acodec', 'pcm_s16le',
      'pipe:1'
    ], {
      stdio: ['pipe', 'pipe', 'pipe']
    });

    // Handle FFmpeg output and create audio resource
    const audioStream = new PassThrough();

    this.ffmpegProcess.stdout.on('data', (chunk) => {
      if (this.isStreaming) {
        audioStream.push(chunk);
      }
    });

    this.ffmpegProcess.stdout.on('end', () => {
      audioStream.push(null);
    });

    this.streamProcess.stderr.on('data', (data) => {
      const line = data.toString();
      if (line.includes('error') || line.includes('Failed')) {
        console.log('[Streamlink]', line.trim());
      }
    });

    // Create and play audio resource
    const resource = createAudioResource(audioStream, {
      inlineVolume: true
    });

    resource.volume.setVolume(1.0);

    this.player.play(resource);

    // Wait for audio to start playing
    await entersState(this.player, 'playing', 10000).catch(() => {
      console.log('[Audio] Warning: Audio player did not enter playing state within timeout');
    });

    this.isStreaming = true;
    console.log('[Audio] Audio streaming started');

    return true;
  }

  // Stop streaming
  async stopStream() {
    console.log('[Audio] Stopping stream...');

    this.isStreaming = false;

    if (this.player) {
      this.player.stop();
    }

    if (this.ffmpegProcess) {
      this.ffmpegProcess.kill();
      this.ffmpegProcess = null;
    }

    if (this.streamProcess) {
      this.streamProcess.kill();
      this.streamProcess = null;
    }

    console.log('[Audio] Stream stopped');
  }

  // Disconnect from voice
  async disconnect() {
    console.log('[Audio] Disconnecting from voice...');

    await this.stopStream();

    if (this.connection) {
      this.connection.destroy();
      this.connection = null;
    }

    if (this.client) {
      this.client.destroy();
      this.client = null;
    }

    console.log('[Audio] Disconnected');
  }

  // Get current status
  getStatus() {
    return {
      isStreaming: this.isStreaming,
      connected: this.connection?.state?.status === VoiceConnectionStatus.Ready,
      playerState: this.player?.state?.status
    };
  }
}

// Alternative: Stream from local audio file or microphone
class LocalAudioStreamer {
  constructor(options = {}) {
    this.token = options.token || process.env.DISCORD_BOT_TOKEN;
    this.guildId = options.guildId || process.env.DISCORD_GUILD_ID;
    this.channelId = options.channelId || process.env.DISCORD_VOICE_CHANNEL_ID;
    
    this.client = null;
    this.connection = null;
    this.player = null;
    this.isStreaming = false;
  }

  async login() {
    if (!this.token) {
      throw new Error('DISCORD_BOT_TOKEN is required');
    }

    this.client = new Client({
      intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates]
    });

    return new Promise((resolve, reject) => {
      this.client.once('ready', () => {
        console.log('[LocalAudio] Discord bot logged in');
        resolve();
      });
      this.client.on('error', reject);
      this.client.login(this.token).catch(reject);
    });
  }

  async joinChannel() {
    const guild = this.guildId 
      ? this.client.guilds.cache.get(this.guildId)
      : this.client.guilds.cache.first();

    this.connection = joinVoiceChannel({
      channelId: this.channelId,
      guildId: guild.id,
      adapterCreator: guild.voiceAdapterCreator
    });

    await entersState(this.connection, VoiceConnectionStatus.Ready, 30000);
    
    this.player = createAudioPlayer();
    this.connection.subscribe(this.player);
    
    return this.connection;
  }

  async playFile(filePath) {
    if (!fs.existsSync(filePath)) {
      throw new Error(`Audio file not found: ${filePath}`);
    }

    const resource = createAudioResource(filePath);
    this.player.play(resource);
    
    this.isStreaming = true;
    console.log('[LocalAudio] Playing:', filePath);
  }
}

module.exports = { AudioStreamer, LocalAudioStreamer };