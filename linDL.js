#!/usr/bin/env node

/**
 * Lintang Downloader - Node.js CLI
 * Download video dari TikTok, Instagram, YouTube
 * Usage: node linDL.js <url> [url2] [url3]...
 * Author: Rippankaa
 */

const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

// Colors untuk terminal
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
  white: '\x1b[37m'
};

const DOWNLOAD_DIR = 'downloads';

// Buat folder downloads jika belum ada
if (!fs.existsSync(DOWNLOAD_DIR)) {
  fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });
  console.log(`${colors.green}✓${colors.reset} Folder ${colors.cyan}${DOWNLOAD_DIR}${colors.reset} dibuat\n`);
}

/**
 * Detect platform dari URL
 */
function detectPlatform(url) {
  if (url.includes('tiktok.com') || url.includes('vm.tiktok.com') || url.includes('vt.tiktok.com')) {
    return 'tiktok';
  } else if (url.includes('instagram.com') || url.includes('ig.me')) {
    return 'instagram';
  } else if (url.includes('youtube.com') || url.includes('youtu.be')) {
    return 'youtube';
  }
  return null;
}

/**
 * Extract YouTube Video ID
 */
function extractYouTubeId(url) {
  const patterns = [
    /(?:youtube\.com\/watch\?v=|youtu\.be\/)([^&\n?#]+)/,
    /youtube\.com\/embed\/([^&\n?#]+)/,
    /youtube\.com\/v\/([^&\n?#]+)/
  ];

  for (let pattern of patterns) {
    const match = url.match(pattern);
    if (match && match[1]) {
      return match[1];
    }
  }
  return null;
}

/**
 * Download file dengan progress
 */
function downloadFile(urlStr, filename) {
  return new Promise((resolve, reject) => {
    const fileStream = fs.createWriteStream(path.join(DOWNLOAD_DIR, filename));
    const protocol = urlStr.startsWith('https') ? https : http;

    protocol.get(urlStr, (response) => {
      const totalSize = parseInt(response.headers['content-length'], 10);
      let downloadedSize = 0;

      response.on('data', (chunk) => {
        downloadedSize += chunk.length;
        const progress = ((downloadedSize / totalSize) * 100).toFixed(1);
        process.stdout.write(`\r  ${colors.blue}Progress: ${progress}%${colors.reset}`);
      });

      response.pipe(fileStream);

      fileStream.on('finish', () => {
        fileStream.close();
        process.stdout.write('\r                          \r');
        console.log(`  ${colors.green}✓${colors.reset} Tersimpan: ${colors.cyan}${DOWNLOAD_DIR}/${filename}${colors.reset}`);
        resolve(path.join(DOWNLOAD_DIR, filename));
      });

      fileStream.on('error', reject);
    }).on('error', reject);
  });
}

/**
 * Fetch dengan promise
 */
function fetchJson(url) {
  return new Promise((resolve, reject) => {
    const protocol = url.startsWith('https') ? https : http;

    protocol.get(url, (response) => {
      let data = '';

      response.on('data', (chunk) => {
        data += chunk;
      });

      response.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(new Error('Invalid JSON response'));
        }
      });
    }).on('error', reject);
  });
}

/**
 * Download TikTok
 */
async function downloadTikTok(url) {
  console.log(`${colors.cyan}📥 Memproses TikTok...${colors.reset}`);
  try {
    // Try primary API
    const apiUrl = 'https://api.tikmate.online/api/download';
    const response = await new Promise((resolve, reject) => {
      const postData = JSON.stringify({ url: url });
      const options = {
        hostname: 'api.tikmate.online',
        path: '/api/download',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(postData)
        }
      };

      const req = https.request(options, (res) => {
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          try {
            resolve(JSON.parse(data));
          } catch (e) {
            reject(e);
          }
        });
      });

      req.on('error', reject);
      req.write(postData);
      req.end();
    });

    if (response.result && response.result.video) {
      return {
        platform: 'TikTok',
        title: response.result.desc || 'tiktok_video',
        videoUrl: response.result.video,
        audioUrl: response.result.audio || null,
        thumbnail: response.result.cover || null
      };
    }

    // Fallback to oEmbed
    const oembedUrl = `https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`;
    const oembedData = await fetchJson(oembedUrl);

    return {
      platform: 'TikTok',
      title: oembedData.title || 'tiktok_video',
      thumbnail: oembedData.thumbnail_url || null
    };
  } catch (error) {
    console.error(`${colors.red}✗${colors.reset} Error TikTok: ${error.message}`);
    return null;
  }
}

/**
 * Download Instagram
 */
async function downloadInstagram(url) {
  console.log(`${colors.cyan}📥 Memproses Instagram...${colors.reset}`);
  try {
    const oembedUrl = `https://www.instagram.com/oembed/?url=${encodeURIComponent(url)}`;
    const data = await fetchJson(oembedUrl);

    return {
      platform: 'Instagram',
      title: data.title || 'instagram_video',
      author: data.author_name || 'Instagram User',
      thumbnail: data.thumbnail_url || null,
      videoUrl: url
    };
  } catch (error) {
    console.error(`${colors.red}✗${colors.reset} Error Instagram: ${error.message}`);
    return null;
  }
}

/**
 * Download YouTube
 */
async function downloadYouTube(url) {
  console.log(`${colors.cyan}📥 Memproses YouTube...${colors.reset}`);
  try {
    const videoId = extractYouTubeId(url);

    if (!videoId) {
      console.error(`${colors.red}✗${colors.reset} Video ID tidak ditemukan`);
      return null;
    }

    const oembedUrl = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`;
    const data = await fetchJson(oembedUrl);

    return {
      platform: 'YouTube',
      title: data.title || 'youtube_video',
      author: data.author_name || 'YouTube User',
      thumbnail: data.thumbnail_url || null,
      videoId: videoId,
      videoUrl: `https://www.youtube.com/watch?v=${videoId}`
    };
  } catch (error) {
    console.error(`${colors.red}✗${colors.reset} Error YouTube: ${error.message}`);
    return null;
  }
}

/**
 * Display result
 */
function displayResult(data) {
  if (!data) return;

  console.log(`\n${colors.bright}${colors.green}✓ Berhasil!${colors.reset}\n`);
  console.log(`${colors.bright}Informasi Video:${colors.reset}`);
  console.log(`  Platform: ${colors.cyan}${data.platform}${colors.reset}`);
  console.log(`  Judul: ${colors.yellow}${data.title}${colors.reset}`);

  if (data.author) {
    console.log(`  Pembuat: ${colors.white}${data.author}${colors.reset}`);
  }

  if (data.videoId) {
    console.log(`  ID Video: ${colors.white}${data.videoId}${colors.reset}`);
  }

  if (data.thumbnail) {
    console.log(`  Thumbnail: ${colors.dim}${data.thumbnail}${colors.reset}`);
  }

  // Save to JSON
  const infoFile = path.join(DOWNLOAD_DIR, `${data.platform.toLowerCase()}_info.json`);
  fs.writeFileSync(infoFile, JSON.stringify(data, null, 2));
  console.log(`\n  ${colors.green}✓${colors.reset} Info disimpan: ${colors.cyan}${infoFile}${colors.reset}`);
}

/**
 * Main download function
 */
async function download(url) {
  console.log(`\n${colors.bright}${colors.cyan}🔍 Mendeteksi platform...${colors.reset}`);

  const platform = detectPlatform(url);

  if (!platform) {
    console.error(`${colors.red}✗ Platform tidak dikenali!${colors.reset}`);
    console.log(`   Gunakan URL dari: TikTok, Instagram, atau YouTube\n`);
    return false;
  }

  console.log(`${colors.green}✓${colors.reset} Platform terdeteksi: ${colors.bright}${platform.toUpperCase()}${colors.reset}\n`);

  let result = null;

  if (platform === 'tiktok') {
    result = await downloadTikTok(url);
  } else if (platform === 'instagram') {
    result = await downloadInstagram(url);
  } else if (platform === 'youtube') {
    result = await downloadYouTube(url);
  }

  if (result) {
    displayResult(result);

    // Download video jika ada
    if (result.videoUrl && platform !== 'youtube') {
      console.log(`\n${colors.cyan}📥 Mengunduh video...${colors.reset}`);
      try {
        const filename = `${platform}_${result.title}.mp4`;
        await downloadFile(result.videoUrl, filename);
      } catch (error) {
        console.error(`${colors.red}✗${colors.reset} Gagal download video: ${error.message}`);
      }
    }

    // Download audio jika ada
    if (result.audioUrl) {
      console.log(`\n${colors.cyan}📥 Mengunduh audio...${colors.reset}`);
      try {
        const filename = `${platform}_${result.title}.mp3`;
        await downloadFile(result.audioUrl, filename);
      } catch (error) {
        console.error(`${colors.red}✗${colors.reset} Gagal download audio: ${error.message}`);
      }
    }

    console.log(`\n${colors.bright}${colors.green}✨ Selesai!${colors.reset}\n`);
    return true;
  }

  return false;
}

/**
 * Print header
 */
function printHeader() {
  console.log(`\n${colors.bright}${colors.cyan}${'='.repeat(50)}${colors.reset}`);
  console.log(`${colors.bright}${colors.cyan}✨ LINTANG DOWNLOADER - NODE.JS CLI ✨${colors.reset}`);
  console.log(`${colors.bright}${colors.cyan}${'='.repeat(50)}${colors.reset}\n`);
}

/**
 * Print usage
 */
function printUsage() {
  console.log(`${colors.bright}${colors.cyan}${'='.repeat(50)}${colors.reset}`);
  console.log(`${colors.bright}${colors.cyan}✨ LINTANG DOWNLOADER - NODE.JS CLI ✨${colors.reset}`);
  console.log(`${colors.bright}${colors.cyan}${'='.repeat(50)}${colors.reset}\n`);
  console.log(`${colors.bright}📖 Cara Penggunaan:${colors.reset}`);
  console.log(`   ${colors.yellow}node linDL.js <URL>${colors.reset}`);
  console.log(`   ${colors.yellow}node linDL.js <URL1> <URL2> <URL3>...${colors.reset}\n`);
  console.log(`${colors.bright}📚 Contoh:${colors.reset}`);
  console.log(`   ${colors.dim}node linDL.js https://www.tiktok.com/@user/video/123456${colors.reset}`);
  console.log(`   ${colors.dim}node linDL.js https://www.instagram.com/reel/abc123/${colors.reset}`);
  console.log(`   ${colors.dim}node linDL.js https://www.youtube.com/watch?v=xyz789${colors.reset}`);
  console.log(`   ${colors.dim}node linDL.js url1 url2 url3${colors.reset}\n`);
  console.log(`${colors.bright}💾 Output:${colors.reset}`);
  console.log(`   Video disimpan di folder: ${colors.cyan}./downloads/${colors.reset}\n`);
}

/**
 * Main
 */
async function main() {
  const args = process.argv.slice(2);

  if (args.length === 0) {
    printUsage();
    process.exit(0);
  }

  printHeader();

  for (let i = 0; i < args.length; i++) {
    const url = args[i];

    if (!url.startsWith('http')) {
      console.error(`${colors.red}✗${colors.reset} URL tidak valid: ${colors.yellow}${url}${colors.reset}`);
      console.log(`   Gunakan URL lengkap (contoh: https://...)\n`);
      continue;
    }

    console.log(`${colors.bright}[${i + 1}/${args.length}]${colors.reset} ${colors.white}${url}${colors.reset}`);
    await download(url);
  }

  console.log(`${colors.green}✓${colors.reset} Semua selesai!\n`);
}

// Run
main().catch(error => {
  console.error(`${colors.red}✗${colors.reset} Error: ${error.message}`);
  process.exit(1);
});
