const puppeteer = require('puppeteer-core');
const path = require('path');
const fs = require('fs');
const { execSync } = require('child_process');

class TwitchAutomation {
  constructor(options = {}) {
    this.channel = options.channel || process.env.TWITCH_CHANNEL;
    this.headless = options.headless !== false;
    this.browser = null;
    this.page = null;
    this.display = options.display || ':99';
  }

  async findChromium() {
    const paths = [
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/google-chrome',
      '/snap/bin/chromium',
      process.env.CHROME_PATH
    ].filter(Boolean);

    for (const p of paths) {
      try {
        fs.accessSync(p, fs.constants.X_OK);
        return p;
      } catch {}
    }
    return null;
  }

  async launch() {
    const chromePath = await this.findChromium();
    if (!chromePath) {
      throw new Error(
        'Chromium not found. Install with: apt install chromium\n' +
        'Or set CHROME_PATH environment variable'
      );
    }

    console.log(`[Twitch] Launching Chromium from: ${chromePath}`);

    // Set up virtual display if needed
    if (this.headless && !process.env.DISPLAY) {
      try {
        execSync('which Xvfb', { stdio: 'ignore' });
        execSync(`Xvfb :99 -screen 0 1920x1080x24 &`, { stdio: 'ignore', detached: true });
        await new Promise(r => setTimeout(r, 2));
        process.env.DISPLAY = ':99';
        console.log('[Twitch] Started Xvfb on :99');
      } catch (e) {
        console.log('[Twitch] Xvfb not available, using existing display');
      }
    }

    const launchOptions = {
      headless: this.headless ? 'new' : false,
      executablePath: chromePath,
      userDataDir: path.join(process.env.HOME, '.cache', 'twitch-discord-chromium'),
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-software-rasterizer',
        '--disable-accelerated-2d-canvas',
        '--no-first-run',
        '--disable-extensions',
        '--disable-background-networking',
        '--disable-default-apps',
        '--disable-sync',
        '--mute-audio',
        '--start-maximized'
      ]
    };

    this.browser = await puppeteer.launch(launchOptions);
    this.page = await this.browser.newPage();
    
    await this.page.setViewport({ width: 1920, height: 1080 });
    
    return this.browser;
  }

  async openStream() {
    if (!this.browser || !this.page) {
      throw new Error('Browser not launched. Call launch() first.');
    }

    const url = `https://twitch.tv/${this.channel}`;
    console.log(`[Twitch] Opening: ${url}`);

    try {
      await this.page.goto(url, { 
        waitUntil: 'networkidle2',
        timeout: 30000 
      });
    } catch (e) {
      console.log(`[Twitch] Initial load: ${e.message}`);
    }

    // Wait for stream to stabilize
    await this.page.waitForTimeout(5000);

    // Check if channel is live
    const isLive = await this.checkIsLive();
    console.log(`[Twitch] Stream status: ${isLive ? 'LIVE' : 'Offline/Not found'}`);

    return this.page;
  }

  async checkIsLive() {
    try {
      const status = await this.page.evaluate(() => {
        const indicator = document.querySelector('[data-a-target="stream-status-text"]');
        if (indicator) {
          const text = indicator.textContent.toLowerCase();
          return text.includes('live') || text.includes('streaming');
        }
        // Alternative check
        const badAt = document.querySelector('[data-a-target="player-overlay-live-status"]');
        return badAt ? badAt.textContent.toLowerCase().includes('live') : null;
      });
      return status;
    } catch {
      return null;
    }
  }

  async getStreamUrl() {
    // Get HLS manifest URL for potential ffmpeg streaming
    const manifestUrl = await this.page.evaluate(() => {
      const video = document.querySelector('video');
      if (video && video.src) {
        return video.src;
      }
      return null;
    });
    return manifestUrl;
  }

  async captureWindowId() {
    const { execSync } = require('child_process');
    
    // Find Chromium windows
    const result = execSync('xdotool search --class chromium --class chromium-browser 2>/dev/null || xwininfo -root -children 2>/dev/null', { encoding: 'utf8' });
    
    const windowIds = result.split('\n')
      .filter(line => line.includes('0x'))
      .map(line => line.split(' ').pop())
      .filter(Boolean);
    
    return windowIds[0] || null;
  }

  async close() {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
      this.page = null;
    }
  }
}

module.exports = TwitchAutomation;