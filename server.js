const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const PORT = process.env.PORT || 3000;
const TEMP_DIR = os.tmpdir();

function getBinaryPath(name) {
    const localBin = path.join(__dirname, 'bin', name);
    if (fs.existsSync(localBin)) {
        return localBin;
    }
    return name; // Fallback to system PATH (e.g. Docker, Linux VPS, Render)
}

const YTDLP_PATH = process.env.YTDLP_PATH || getBinaryPath('yt-dlp');
const FFMPEG_PATH = process.env.FFMPEG_PATH || getBinaryPath('ffmpeg');
const NODE_PATH = process.execPath;

// Optional: support YT_COOKIES env var for cloud hosts if YouTube requires sign-in
let COOKIES_FILE = null;
if (process.env.YT_COOKIES) {
    COOKIES_FILE = path.join(TEMP_DIR, 'yt_cookies.txt');
    const cookieContent = process.env.YT_COOKIES.includes('\n')
        ? process.env.YT_COOKIES
        : Buffer.from(process.env.YT_COOKIES, 'base64').toString('utf8');
    fs.writeFileSync(COOKIES_FILE, cookieContent, 'utf8');
}

function getCommonYtdlpArgs() {
    const args = ['--no-playlist', '--no-warnings', '--js-runtimes', `node:${NODE_PATH}`];
    if (COOKIES_FILE && fs.existsSync(COOKIES_FILE)) {
        args.push('--cookies', COOKIES_FILE);
    }
    return args;
}

function sanitizeFilename(name) {
    if (!name) return 'media';
    return name.replace(/[\\/:*?"<>|]/g, '_');
}

function checkBinaries() {
    return { ytdlpExists: true, ffmpegExists: true };
}

const server = http.createServer((req, res) => {
    // Enable CORS
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Start, X-End, X-Fade-In, X-Fade-Out, X-File-Name, X-Is-Video');

    if (req.method === 'OPTIONS') {
        res.writeHead(200);
        res.end();
        return;
    }

    const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;

    // Static files
    if (pathname === '/' || pathname === '/index.html') {
        fs.readFile(path.join(__dirname, 'index.html'), (err, data) => {
            if (err) {
                res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
                res.end('Error loading index.html');
            } else {
                res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
                res.end(data);
            }
        });
        return;
    }

    if (pathname === '/style.css') {
        fs.readFile(path.join(__dirname, 'style.css'), (err, data) => {
            if (err) { res.writeHead(404); res.end(); }
            else { res.writeHead(200, { 'Content-Type': 'text/css' }); res.end(data); }
        });
        return;
    }

    if (pathname === '/app.js') {
        fs.readFile(path.join(__dirname, 'app.js'), (err, data) => {
            if (err) { res.writeHead(404); res.end(); }
            else { res.writeHead(200, { 'Content-Type': 'application/javascript' }); res.end(data); }
        });
        return;
    }

    // Health check for Render / cloud platforms
    if (pathname === '/health') {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('ok');
        return;
    }

    // API: Fetch YouTube Info (Fast)
    if (pathname === '/api/info') {
        const youtubeUrl = parsedUrl.searchParams.get('url');
        if (!youtubeUrl) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Missing url parameter' }));
            return;
        }

        const { ytdlpExists } = checkBinaries();
        if (!ytdlpExists) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'yt-dlp binary is not installed' }));
            return;
        }

        console.log(`[Info] Fetching info for: ${youtubeUrl}`);

        const ytdlp = spawn(YTDLP_PATH, [
            '-j',
            ...getCommonYtdlpArgs(),
            youtubeUrl
        ]);

        let stdoutData = '';
        let stderrData = '';

        ytdlp.stdout.on('data', (data) => { stdoutData += data.toString(); });
        ytdlp.stderr.on('data', (data) => { stderrData += data.toString(); });

        ytdlp.on('close', (code) => {
            if (code !== 0) {
                console.error(`yt-dlp info error (${code}): ${stderrData}`);
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: '無法解析 YouTube 影片資訊', details: stderrData.trim() }));
                return;
            }

            try {
                const metadata = JSON.parse(stdoutData);
                const info = {
                    id: metadata.id,
                    title: metadata.title,
                    duration: metadata.duration,
                    thumbnail: metadata.thumbnail,
                    uploader: metadata.uploader
                };
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify(info));
            } catch (err) {
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'JSON parse error' }));
            }
        });
        return;
    }

    // API: Download YouTube Video (MP3 or MP4)
    if (pathname === '/api/download') {
        const youtubeUrl = parsedUrl.searchParams.get('url');
        const format = parsedUrl.searchParams.get('format') || 'mp3'; // 'mp3' or 'mp4'
        const customTitle = parsedUrl.searchParams.get('title') || 'download';
        const start = parseFloat(parsedUrl.searchParams.get('start') || '0');
        const end = parseFloat(parsedUrl.searchParams.get('end') || '0');
        const fadeIn = parsedUrl.searchParams.get('fadeIn') === 'true';
        const fadeOut = parsedUrl.searchParams.get('fadeOut') === 'true';

        if (!youtubeUrl) {
            res.writeHead(400, { 'Content-Type': 'text/plain' });
            res.end('Missing url parameter');
            return;
        }

        const safeTitle = sanitizeFilename(customTitle);

        // Case A: MP4 Video Download (Merged via yt-dlp + ffmpeg)
        if (format === 'mp4') {
            console.log(`[Download MP4] Starting for ${youtubeUrl}`);
            const tempVidId = Date.now() + '_' + Math.random().toString(36).slice(2);
            const tempVidPath = path.join(TEMP_DIR, `temp_yt_${tempVidId}.mp4`);

            const mp4Args = [
                '-f', 'bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best',
                ...getCommonYtdlpArgs(),
                '--merge-output-format', 'mp4',
                '-o', tempVidPath,
                youtubeUrl
            ];
            if (FFMPEG_PATH !== 'ffmpeg') {
                mp4Args.unshift('--ffmpeg-location', FFMPEG_PATH);
            }

            const ytdlp = spawn(YTDLP_PATH, mp4Args);

            let ytdlpErr = '';
            ytdlp.stderr.on('data', (d) => { ytdlpErr += d.toString(); });

            ytdlp.on('close', (code) => {
                if (code !== 0 || !fs.existsSync(tempVidPath)) {
                    console.error(`yt-dlp MP4 error (${code}): ${ytdlpErr}`);
                    res.writeHead(500, { 'Content-Type': 'text/plain' });
                    res.end('下載 MP4 影片失敗');
                    return;
                }

                const filename = `${safeTitle}.mp4`;
                const stat = fs.statSync(tempVidPath);

                res.writeHead(200, {
                    'Content-Type': 'video/mp4',
                    'Content-Length': stat.size,
                    'Content-Disposition': `attachment; filename="${encodeURIComponent(filename)}"`
                });

                const stream = fs.createReadStream(tempVidPath);
                stream.pipe(res);

                stream.on('close', () => {
                    try { fs.unlinkSync(tempVidPath); } catch (e) {}
                    console.log(`MP4 file delivered and temp cleaned up`);
                });
            });

            req.on('close', () => {
                ytdlp.kill('SIGKILL');
                try { fs.unlinkSync(tempVidPath); } catch (e) {}
            });
            return;
        }

        // Case B: MP3 Audio Download (Piped directly through ffmpeg)
        console.log(`[Download MP3] Starting for ${youtubeUrl} (start: ${start}, end: ${end})`);

        const suffix = start > 0 || end > 0 ? '_trimmed' : '';
        const filename = `${safeTitle}${suffix}.mp3`;

        // 1. Spawn yt-dlp to stream raw audio bytes to stdout
        const ytdlp = spawn(YTDLP_PATH, [
            '-f', 'bestaudio',
            ...getCommonYtdlpArgs(),
            '-o', '-',
            youtubeUrl
        ]);

        // 2. Spawn ffmpeg to read from stdin and transcode to MP3 on stdout
        const ffmpegArgs = [];
        if (start > 0) {
            ffmpegArgs.push('-ss', start.toString());
        }
        ffmpegArgs.push('-i', '-'); // Stdin input

        const clipDuration = end > start ? (end - start) : 0;
        if (clipDuration > 0) {
            ffmpegArgs.push('-t', clipDuration.toString());
        }

        const audioFilters = [];
        const fadeLength = clipDuration > 0 ? Math.min(2.0, clipDuration / 3) : 2.0;
        if (fadeIn && fadeLength > 0.2) {
            audioFilters.push(`afade=t=in:ss=0:d=${fadeLength.toFixed(1)}`);
        }
        if (fadeOut && clipDuration > fadeLength) {
            const fadeOutStart = Math.max(0, clipDuration - fadeLength).toFixed(1);
            audioFilters.push(`afade=t=out:st=${fadeOutStart}:d=${fadeLength.toFixed(1)}`);
        }
        if (audioFilters.length > 0) {
            ffmpegArgs.push('-af', audioFilters.join(','));
        }

        ffmpegArgs.push('-vn', '-acodec', 'libmp3lame', '-ab', '192k', '-f', 'mp3', '-');

        const ffmpeg = spawn(FFMPEG_PATH, ffmpegArgs);

        let headersSent = false;

        ffmpeg.stdout.on('data', (chunk) => {
            if (!headersSent) {
                headersSent = true;
                res.writeHead(200, {
                    'Content-Type': 'audio/mpeg',
                    'Content-Disposition': `attachment; filename="${encodeURIComponent(filename)}"`
                });
            }
            res.write(chunk);
        });

        ffmpeg.stdout.on('end', () => {
            res.end();
        });

        let ytdlpError = '';
        ytdlp.stderr.on('data', (d) => { ytdlpError += d.toString(); });

        let ffmpegError = '';
        ffmpeg.stderr.on('data', (d) => { ffmpegError += d.toString(); });

        // Pipe ytdlp audio stream directly into ffmpeg stdin
        ytdlp.stdout.pipe(ffmpeg.stdin);

        ytdlp.on('close', (code) => {
            if (code !== 0 && !headersSent) {
                console.error(`yt-dlp stream error (${code}): ${ytdlpError}`);
                res.writeHead(500, { 'Content-Type': 'text/plain' });
                res.end(`YouTube 音訊串流失敗: ${ytdlpError.slice(0, 300)}`);
            }
        });

        ffmpeg.on('close', (code) => {
            if (code !== 0 && !headersSent) {
                console.error(`ffmpeg error (${code}): ${ffmpegError}`);
                res.writeHead(500, { 'Content-Type': 'text/plain' });
                res.end(`FFmpeg 轉碼失敗: ${ffmpegError.slice(0, 300)}`);
            }
            console.log(`FFmpeg MP3 stream finished with code ${code}`);
        });

        req.on('close', () => {
            ytdlp.kill('SIGKILL');
            ffmpeg.kill('SIGKILL');
        });

        return;
    }

    // API: Upload & Trim Local Media (Audio or Video)
    if (pathname === '/api/trim-upload' && req.method === 'POST') {
        const start = parseFloat(req.headers['x-start'] || '0');
        const end = parseFloat(req.headers['x-end'] || '0');
        const fadeIn = req.headers['x-fade-in'] === 'true';
        const fadeOut = req.headers['x-fade-out'] === 'true';
        const isVideo = req.headers['x-is-video'] === 'true';
        const rawFileName = req.headers['x-file-name'] ? decodeURIComponent(req.headers['x-file-name']) : (isVideo ? 'video.mp4' : 'audio.mp3');
        const ext = path.extname(rawFileName) || (isVideo ? '.mp4' : '.mp3');
        const baseName = sanitizeFilename(path.basename(rawFileName, ext));

        console.log(`[Trim Upload] File: ${rawFileName}, isVideo: ${isVideo}, start: ${start}, end: ${end}`);

        const tempId = Date.now() + '_' + Math.random().toString(36).slice(2);
        const inputTempPath = path.join(TEMP_DIR, `temp_in_${tempId}${ext}`);
        const outputExt = isVideo ? '.mp4' : '.mp3';
        const outputTempPath = path.join(TEMP_DIR, `temp_out_${tempId}${outputExt}`);

        const fileStream = fs.createWriteStream(inputTempPath);
        req.pipe(fileStream);

        fileStream.on('finish', () => {
            console.log(`Uploaded file saved to temp: ${inputTempPath}`);

            const ffmpegArgs = [];
            if (start > 0) {
                ffmpegArgs.push('-ss', start.toString());
            }
            ffmpegArgs.push('-i', inputTempPath);

            const clipDuration = end > start ? (end - start) : 0;
            if (clipDuration > 0) {
                ffmpegArgs.push('-t', clipDuration.toString());
            }

            if (isVideo) {
                // For video: fast re-wrap/cut
                ffmpegArgs.push('-c', 'copy', outputTempPath);
            } else {
                // For audio: apply fade if selected
                const audioFilters = [];
                const fadeLength = clipDuration > 0 ? Math.min(2.0, clipDuration / 3) : 2.0;
                if (fadeIn && fadeLength > 0.2) {
                    audioFilters.push(`afade=t=in:ss=0:d=${fadeLength.toFixed(1)}`);
                }
                if (fadeOut && clipDuration > fadeLength) {
                    const fadeOutStart = Math.max(0, clipDuration - fadeLength).toFixed(1);
                    audioFilters.push(`afade=t=out:st=${fadeOutStart}:d=${fadeLength.toFixed(1)}`);
                }
                if (audioFilters.length > 0) {
                    ffmpegArgs.push('-af', audioFilters.join(','));
                }
                ffmpegArgs.push('-vn', '-acodec', 'libmp3lame', '-ab', '192k', outputTempPath);
            }

            console.log(`Running ffmpeg trim:`, ffmpegArgs);
            const ffmpeg = spawn(FFMPEG_PATH, ffmpegArgs);

            ffmpeg.on('close', (code) => {
                // Clean up input temp file immediately
                try { fs.unlinkSync(inputTempPath); } catch (e) {}

                if (code !== 0 || !fs.existsSync(outputTempPath)) {
                    console.error(`ffmpeg trim failed with code ${code}`);
                    res.writeHead(500, { 'Content-Type': 'text/plain' });
                    res.end('FFmpeg processing error');
                    return;
                }

                const outFilename = `${baseName}_trimmed${outputExt}`;
                const mimeType = isVideo ? 'video/mp4' : 'audio/mpeg';

                res.writeHead(200, {
                    'Content-Type': mimeType,
                    'Content-Disposition': `attachment; filename="${encodeURIComponent(outFilename)}"`
                });

                const readStream = fs.createReadStream(outputTempPath);
                readStream.pipe(res);

                readStream.on('close', () => {
                    try { fs.unlinkSync(outputTempPath); } catch (e) {}
                    console.log(`Trimmed file delivered and cleaned up`);
                });
            });
        });

        req.on('error', (err) => {
            console.error('Upload stream error:', err);
            try { fs.unlinkSync(inputTempPath); } catch (e) {}
            res.writeHead(500);
            res.end();
        });

        return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not Found');
});

server.listen(PORT, '0.0.0.0', () => {
    console.log(`Dual-module Server running at http://0.0.0.0:${PORT}`);
});
