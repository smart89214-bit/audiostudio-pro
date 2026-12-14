// AudioStudio Dual Pro - Client Logic (Downloader & Studio Editor)

// Global State
let currentTab = 'download'; // 'download' or 'editor'
let currentYtInfo = null;
let currentYtUrl = '';

// Editor State
let loadedFile = null;
let isVideoFile = false;
let wavesurfer = null;
let wsRegions = null;
let wsTimeline = null;
let wsHover = null;
let activeRegion = null;
let duration = 0;
let startTime = 0;
let endTime = 0;
let isPlaying = false;
let activeController = null;

// DOM Elements: Tabs
const tabBtnDownload = document.getElementById('tab-btn-download');
const tabBtnEditor = document.getElementById('tab-btn-editor');
const moduleDownload = document.getElementById('module-download');
const moduleEditor = document.getElementById('module-editor');

// DOM Elements: Module 1 (YouTube Downloader)
const urlForm = document.getElementById('url-form');
const youtubeUrlInput = document.getElementById('youtube-url');
const analyzeBtn = document.getElementById('analyze-btn');
const analyzeBtnText = analyzeBtn.querySelector('.btn-text');
const analyzeBtnSpinner = analyzeBtn.querySelector('.loader-spinner');
const urlError = document.getElementById('url-error');

const ytResultCard = document.getElementById('yt-result-card');
const ytThumb = document.getElementById('yt-thumb');
const ytDurationBadge = document.getElementById('yt-duration-badge');
const ytTitle = document.getElementById('yt-title');
const ytChannel = document.getElementById('yt-channel');
const btnDlMp3 = document.getElementById('btn-dl-mp3');
const btnDlMp4 = document.getElementById('btn-dl-mp4');
const btnSendEditor = document.getElementById('btn-send-editor');

// DOM Elements: Module 2 (Editor)
const dropzone = document.getElementById('dropzone');
const fileInput = document.getElementById('file-input');
const btnBrowseFile = document.getElementById('btn-browse-file');
const editorWorkspace = document.getElementById('editor-workspace');
const btnChangeFile = document.getElementById('btn-change-file');

const fileTypeIcon = document.getElementById('file-type-icon');
const loadedFileName = document.getElementById('loaded-file-name');
const loadedFileSize = document.getElementById('loaded-file-size');
const loadedFileDuration = document.getElementById('loaded-file-duration');
const selectionDurationPill = document.getElementById('selection-duration-pill');

const videoPreviewCard = document.getElementById('video-preview-card');
const editorVideoPlayer = document.getElementById('editor-video-player');

const waveformContainer = document.getElementById('waveform');
const waveTimelineContainer = document.getElementById('wave-timeline');
const waveformLoading = document.getElementById('waveform-loading');
const hoverTimeReadout = document.getElementById('hover-time-readout');

const zoomSlider = document.getElementById('zoom-slider');
const zoomValText = document.getElementById('zoom-val-text');
const btnZoomIn = document.getElementById('btn-zoom-in');
const btnZoomOut = document.getElementById('btn-zoom-out');
const btnSelectAll = document.getElementById('btn-select-all');
const btnResetSelection = document.getElementById('btn-reset-selection');

const btnRewind = document.getElementById('btn-rewind');
const btnPlayPause = document.getElementById('btn-play-pause');
const playPauseIcon = document.getElementById('play-pause-icon');
const btnStopPlayer = document.getElementById('btn-stop-player');
const timeCurrent = document.getElementById('time-current');
const timeDuration = document.getElementById('time-duration');

const startTimeInput = document.getElementById('start-time-input');
const endTimeInput = document.getElementById('end-time-input');
const setStartPlayhead = document.getElementById('set-start-playhead');
const setEndPlayhead = document.getElementById('set-end-playhead');
const stepButtons = document.querySelectorAll('.btn-step');

const effectsGroup = document.getElementById('effects-group');
const chkFadeIn = document.getElementById('chk-fade-in');
const chkFadeOut = document.getElementById('chk-fade-out');
const btnExportFile = document.getElementById('btn-export-file');

// DOM Elements: Progress Dialog
const progressOverlay = document.getElementById('progress-overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlaySubtitle = document.getElementById('overlay-subtitle');
const overlayStatus = document.getElementById('overlay-status');
const btnCancelTask = document.getElementById('btn-cancel-task');

// ==========================================
// Tab Switching Navigation
// ==========================================
tabBtnDownload.addEventListener('click', () => switchTab('download'));
tabBtnEditor.addEventListener('click', () => switchTab('editor'));

function switchTab(tabName) {
    currentTab = tabName;
    if (tabName === 'download') {
        tabBtnDownload.classList.add('active');
        tabBtnEditor.classList.remove('active');
        moduleDownload.classList.remove('hidden');
        moduleEditor.classList.add('hidden');
    } else {
        tabBtnEditor.classList.add('active');
        tabBtnDownload.classList.remove('active');
        moduleEditor.classList.remove('hidden');
        moduleDownload.classList.add('hidden');
    }
}

// ==========================================
// MODULE 1: YouTube Downloader
// ==========================================
urlForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const url = youtubeUrlInput.value.trim();
    if (!extractVideoId(url)) {
        showUrlError();
        return;
    }

    hideUrlError();
    setAnalyzingState(true);

    try {
        const response = await fetch(`/api/info?url=${encodeURIComponent(url)}`);
        if (!response.ok) {
            const errData = await response.json();
            throw new Error(errData.error || '無法分析影片資訊');
        }

        const info = await response.json();
        currentYtInfo = info;
        currentYtUrl = url;

        // Render result card
        ytTitle.textContent = info.title;
        ytChannel.textContent = info.uploader ? `頻道: ${info.uploader}` : 'YouTube';
        ytDurationBadge.textContent = formatTime(info.duration);
        if (info.thumbnail) {
            ytThumb.src = info.thumbnail;
        }

        ytResultCard.classList.remove('hidden');
        ytResultCard.scrollIntoView({ behavior: 'smooth' });

    } catch (err) {
        alert(`解析失敗: ${err.message}`);
    } finally {
        setAnalyzingState(false);
    }
});

function extractVideoId(url) {
    const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=)([^#\&\?]*).*/;
    const match = url.match(regExp);
    return (match && match[2].length === 11) ? match[2] : null;
}

function showUrlError() {
    urlError.classList.remove('hidden');
    youtubeUrlInput.classList.add('error');
}

function hideUrlError() {
    urlError.classList.add('hidden');
    youtubeUrlInput.classList.remove('error');
}

function setAnalyzingState(isAnalyzing) {
    if (isAnalyzing) {
        analyzeBtn.disabled = true;
        analyzeBtnText.textContent = '分析中...';
        analyzeBtnSpinner.classList.remove('hidden');
    } else {
        analyzeBtn.disabled = false;
        analyzeBtnText.textContent = '分析影片';
        analyzeBtnSpinner.classList.add('hidden');
    }
}

// Action: Download MP3
btnDlMp3.addEventListener('click', () => {
    if (!currentYtUrl) return;
    const downloadUrl = `/api/download?url=${encodeURIComponent(currentYtUrl)}&format=mp3&title=${encodeURIComponent(currentYtInfo.title)}`;
    streamDownload(downloadUrl, `${sanitize(currentYtInfo.title)}.mp3`, '正在極速轉碼下載 MP3 音訊...');
});

// Action: Download MP4
btnDlMp4.addEventListener('click', () => {
    if (!currentYtUrl) return;
    const downloadUrl = `/api/download?url=${encodeURIComponent(currentYtUrl)}&format=mp4&title=${encodeURIComponent(currentYtInfo.title)}`;
    streamDownload(downloadUrl, `${sanitize(currentYtInfo.title)}.mp4`, '正在高速下載 MP4 影片串流...');
});

// Action: Send directly to Trimmer
btnSendEditor.addEventListener('click', async () => {
    if (!currentYtUrl) return;

    showProgress('正在將 YouTube 音訊傳送至剪輯工作室...', '即時下載音訊緩衝');
    overlayStatus.textContent = '向 YouTube 請求音訊串流中...';

    activeController = new AbortController();
    try {
        const downloadUrl = `/api/download?url=${encodeURIComponent(currentYtUrl)}&format=mp3&title=${encodeURIComponent(currentYtInfo.title)}`;
        const response = await fetch(downloadUrl, { signal: activeController.signal });
        if (!response.ok) throw new Error('下載音訊失敗');

        const reader = response.body.getReader();
        const chunks = [];
        let received = 0;

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            chunks.push(value);
            received += value.length;
            overlayStatus.textContent = `已載入音訊: ${formatBytes(received)} (即將進入剪輯台)`;
        }

        const blob = new Blob(chunks, { type: 'audio/mpeg' });
        const file = new File([blob], `${sanitize(currentYtInfo.title)}.mp3`, { type: 'audio/mpeg' });

        hideProgress();

        // Switch to editor tab and load file immediately
        switchTab('editor');
        loadMediaFile(file);

    } catch (err) {
        if (err.name !== 'AbortError') {
            alert(`傳送至剪輯器失敗: ${err.message}`);
        }
        hideProgress();
    }
});

// Stream Download Helper
async function streamDownload(url, filename, titleText) {
    showProgress(titleText, '本機高效處理中');
    activeController = new AbortController();

    try {
        const response = await fetch(url, { signal: activeController.signal });
        if (!response.ok) {
            const errText = await response.text();
            throw new Error(errText || '伺服器下載處理失敗');
        }

        const reader = response.body.getReader();
        const contentLength = response.headers.get('Content-Length');
        const chunks = [];
        let received = 0;

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            chunks.push(value);
            received += value.length;

            if (contentLength) {
                const pct = Math.round((received / contentLength) * 100);
                overlayStatus.textContent = `已傳輸: ${pct}% (${formatBytes(received)} / ${formatBytes(contentLength)})`;
            } else {
                overlayStatus.textContent = `已傳輸: ${formatBytes(received)} (串流傳輸中)`;
            }
        }

        if (received === 0) {
            throw new Error('下載資料為空，無法儲存檔案');
        }

        overlayStatus.textContent = '下載完成！正在儲存至檔案夾...';
        const blob = new Blob(chunks, { type: filename.endsWith('.mp4') ? 'video/mp4' : 'audio/mpeg' });
        saveBlobAsFile(blob, filename);

        setTimeout(() => hideProgress(), 1000);

    } catch (err) {
        if (err.name !== 'AbortError') {
            alert(`下載錯誤: ${err.message}`);
        }
        hideProgress();
    }
}

// ==========================================
// MODULE 2: Studio Audio / Video Trimmer
// ==========================================

// Dropzone click & drag
btnBrowseFile.addEventListener('click', () => fileInput.click());
dropzone.addEventListener('click', () => fileInput.click());
btnChangeFile.addEventListener('click', () => fileInput.click());

fileInput.addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) {
        loadMediaFile(e.target.files[0]);
    }
});

dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
});

dropzone.addEventListener('dragleave', () => {
    dropzone.classList.remove('dragover');
});

dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        loadMediaFile(e.dataTransfer.files[0]);
    }
});

// Load Media File (Instant Local Decoupled Execution)
function loadMediaFile(file) {
    loadedFile = file;
    const fileName = file.name;
    const fileType = file.type;

    // Check if video file
    isVideoFile = fileType.startsWith('video/') || /\.(mp4|mov|webm|mkv)$/i.test(fileName);

    // Update File Meta
    fileTypeIcon.textContent = isVideoFile ? '🎬' : '🎵';
    loadedFileName.textContent = fileName;
    loadedFileSize.textContent = `大小: ${formatBytes(file.size)}`;

    // Create instant local blob URL (0.01s latency)
    const blobUrl = URL.createObjectURL(file);

    // Toggle video preview player
    if (isVideoFile) {
        videoPreviewCard.classList.remove('hidden');
        editorVideoPlayer.src = blobUrl;
        effectsGroup.classList.add('hidden'); // Video cuts typically don't apply audio fades
    } else {
        videoPreviewCard.classList.add('hidden');
        editorVideoPlayer.src = '';
        effectsGroup.classList.remove('hidden');
    }

    // Display editor, hide dropzone
    dropzone.classList.add('hidden');
    editorWorkspace.classList.remove('hidden');

    // Initialize Waveform with Wavesurfer v7
    initWaveformWithBlob(blobUrl);
}

// Initialize Wavesurfer with local Blob URL
function initWaveformWithBlob(blobUrl) {
    if (wavesurfer) {
        try { wavesurfer.destroy(); } catch (e) {}
        wavesurfer = null;
        activeRegion = null;
    }

    waveformLoading.classList.remove('hidden');
    waveformContainer.innerHTML = '';
    waveTimelineContainer.innerHTML = '';

    wsRegions = WaveSurfer.Regions.create();
    wsTimeline = WaveSurfer.Timeline.create({
        container: '#wave-timeline',
        primaryLabelInterval: 10,
        secondaryLabelInterval: 5,
        primaryColor: '#94a3b8',
        secondaryColor: '#475569',
        primaryFontColor: '#cbd5e1',
        secondaryFontColor: '#64748b',
        style: { fontFamily: "'JetBrains Mono', monospace", fontSize: '10px' }
    });
    wsHover = WaveSurfer.Hover.create({
        lineColor: '#ef4444',
        lineWidth: 2,
        labelBackground: '#1e293b',
        labelColor: '#f8fafc',
        labelSize: '11px',
        formatTimeCallback: (s) => formatTimeWithMs(s)
    });

    wavesurfer = WaveSurfer.create({
        container: '#waveform',
        waveColor: 'rgba(255, 255, 255, 0.12)',
        progressColor: '#38bdf8',
        cursorColor: '#ef4444',
        cursorWidth: 2,
        height: 150,
        barWidth: 2,
        barGap: 2,
        barRadius: 2,
        minPxPerSec: 50,
        url: blobUrl,
        plugins: [wsRegions, wsTimeline, wsHover]
    });

    wavesurfer.on('ready', () => {
        waveformLoading.classList.add('hidden');
        duration = wavesurfer.getDuration();
        loadedFileDuration.textContent = `總長度: ${formatTime(duration)}`;
        timeDuration.textContent = formatTimeWithMs(duration);

        startTime = 0;
        endTime = duration > 60 ? 30 : duration;

        startTimeInput.max = duration;
        endTimeInput.max = duration;
        startTimeInput.value = startTime.toFixed(1);
        endTimeInput.value = endTime.toFixed(1);
        updateSelectionBadge();

        activeRegion = wsRegions.addRegion({
            start: startTime,
            end: endTime,
            color: 'rgba(99, 102, 241, 0.35)',
            drag: true,
            resize: true
        });

        activeRegion.on('update', () => {
            startTime = Math.max(0, activeRegion.start);
            endTime = Math.min(duration, activeRegion.end);
            startTimeInput.value = startTime.toFixed(1);
            endTimeInput.value = endTime.toFixed(1);
            updateSelectionBadge();
        });

        // Sync Video on waveform click/seek
        wavesurfer.on('interaction', (newTime) => {
            if (isVideoFile && editorVideoPlayer) {
                editorVideoPlayer.currentTime = newTime;
            }
        });
    });

    // Time update: sync video and auto-pause at region end
    wavesurfer.on('timeupdate', (currentTime) => {
        timeCurrent.textContent = formatTimeWithMs(currentTime);

        if (isVideoFile && editorVideoPlayer && Math.abs(editorVideoPlayer.currentTime - currentTime) > 0.3) {
            editorVideoPlayer.currentTime = currentTime;
        }

        if (isPlaying && currentTime >= endTime) {
            pausePlayback();
            wavesurfer.setTime(startTime);
            if (isVideoFile && editorVideoPlayer) {
                editorVideoPlayer.currentTime = startTime;
            }
        }
    });

    wavesurfer.on('play', () => {
        setPlaybackState(true);
        if (isVideoFile && editorVideoPlayer) {
            editorVideoPlayer.play();
        }
    });

    wavesurfer.on('pause', () => {
        setPlaybackState(false);
        if (isVideoFile && editorVideoPlayer) {
            editorVideoPlayer.pause();
        }
    });

    wavesurfer.on('hover', (pct) => {
        const timeAtCursor = pct * duration;
        hoverTimeReadout.textContent = `滑鼠位置: ${formatTimeWithMs(timeAtCursor)} (點擊可立即試聽)`;
    });
}

// Transport Controls
function setPlaybackState(playing) {
    isPlaying = playing;
    if (playing) {
        btnPlayPause.classList.add('is-playing');
        playPauseIcon.textContent = '❚❚';
    } else {
        btnPlayPause.classList.remove('is-playing');
        playPauseIcon.textContent = '▶';
    }
}

btnPlayPause.addEventListener('click', togglePlayPause);

function togglePlayPause() {
    if (!wavesurfer) return;
    if (wavesurfer.isPlaying()) {
        pausePlayback();
    } else {
        playPlayback();
    }
}

function playPlayback() {
    if (!wavesurfer) return;
    const curTime = wavesurfer.getCurrentTime();
    if (curTime < startTime || curTime >= endTime) {
        wavesurfer.setTime(startTime);
        if (isVideoFile && editorVideoPlayer) {
            editorVideoPlayer.currentTime = startTime;
        }
    }
    wavesurfer.play();
}

function pausePlayback() {
    if (wavesurfer) wavesurfer.pause();
    if (isVideoFile && editorVideoPlayer) editorVideoPlayer.pause();
    setPlaybackState(false);
}

// Spacebar shortcut
document.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && e.target.tagName !== 'INPUT' && currentTab === 'editor') {
        e.preventDefault();
        togglePlayPause();
    }
});

btnRewind.addEventListener('click', () => {
    if (wavesurfer) {
        wavesurfer.setTime(startTime);
        timeCurrent.textContent = formatTimeWithMs(startTime);
        if (isVideoFile && editorVideoPlayer) {
            editorVideoPlayer.currentTime = startTime;
        }
    }
});

btnStopPlayer.addEventListener('click', () => {
    pausePlayback();
    if (wavesurfer) {
        wavesurfer.setTime(startTime);
    }
});

// Fine-Tuning Steppers (+/- 0.1s, +/- 1.0s)
stepButtons.forEach(btn => {
    btn.addEventListener('click', () => {
        const target = btn.dataset.target;
        const delta = parseFloat(btn.dataset.delta);

        if (target === 'start') {
            let newVal = startTime + delta;
            newVal = Math.max(0, Math.min(endTime - 0.2, newVal));
            startTime = newVal;
        } else if (target === 'end') {
            let newVal = endTime + delta;
            newVal = Math.min(duration, Math.max(startTime + 0.2, newVal));
            endTime = newVal;
        }

        syncRegionAndInputs();
    });
});

startTimeInput.addEventListener('change', () => {
    let val = parseFloat(startTimeInput.value) || 0;
    startTime = Math.max(0, Math.min(endTime - 0.2, val));
    syncRegionAndInputs();
});

endTimeInput.addEventListener('change', () => {
    let val = parseFloat(endTimeInput.value) || duration;
    endTime = Math.min(duration, Math.max(startTime + 0.2, val));
    syncRegionAndInputs();
});

setStartPlayhead.addEventListener('click', () => {
    if (!wavesurfer) return;
    const cur = wavesurfer.getCurrentTime();
    if (cur < endTime - 0.2) {
        startTime = cur;
        syncRegionAndInputs();
    }
});

setEndPlayhead.addEventListener('click', () => {
    if (!wavesurfer) return;
    const cur = wavesurfer.getCurrentTime();
    if (cur > startTime + 0.2) {
        endTime = cur;
        syncRegionAndInputs();
    }
});

btnSelectAll.addEventListener('click', () => {
    startTime = 0;
    endTime = duration;
    syncRegionAndInputs();
});

btnResetSelection.addEventListener('click', () => {
    startTime = 0;
    endTime = Math.min(30, duration);
    syncRegionAndInputs();
});

function syncRegionAndInputs() {
    startTimeInput.value = startTime.toFixed(1);
    endTimeInput.value = endTime.toFixed(1);
    updateSelectionBadge();

    if (activeRegion) {
        activeRegion.setOptions({ start: startTime, end: endTime });
    }
}

// Waveform Zoom Control
zoomSlider.addEventListener('input', () => {
    const val = parseInt(zoomSlider.value, 10);
    if (wavesurfer) {
        wavesurfer.zoom(val);
        zoomValText.textContent = `${(val / 50).toFixed(1)}x`;
    }
});

btnZoomIn.addEventListener('click', () => {
    zoomSlider.value = Math.min(250, parseInt(zoomSlider.value, 10) + 25);
    zoomSlider.dispatchEvent(new Event('input'));
});

btnZoomOut.addEventListener('click', () => {
    zoomSlider.value = Math.max(10, parseInt(zoomSlider.value, 10) - 25);
    zoomSlider.dispatchEvent(new Event('input'));
});

function updateSelectionBadge() {
    const len = Math.max(0, endTime - startTime);
    selectionDurationPill.textContent = `已選取: ${formatTimeWithMs(len)}`;
}

// Export Trimmed Local Media (Audio or Video)
btnExportFile.addEventListener('click', async () => {
    if (!loadedFile) return;

    const fadeIn = chkFadeIn.checked;
    const fadeOut = chkFadeOut.checked;

    showProgress(`正在匯出剪輯${isVideoFile ? '影片 (MP4)' : '音樂 (MP3)'}...`, '本機 FFmpeg 極速裁切轉碼');
    overlayStatus.textContent = '正在上傳檔案至本機轉碼引擎...';

    activeController = new AbortController();

    try {
        const response = await fetch('/api/trim-upload', {
            method: 'POST',
            headers: {
                'X-Start': startTime.toFixed(1),
                'X-End': endTime.toFixed(1),
                'X-Fade-In': fadeIn.toString(),
                'X-Fade-Out': fadeOut.toString(),
                'X-Is-Video': isVideoFile.toString(),
                'X-File-Name': encodeURIComponent(loadedFile.name)
            },
            body: loadedFile,
            signal: activeController.signal
        });

        if (!response.ok) {
            throw new Error('匯出剪輯時發生錯誤');
        }

        overlayStatus.textContent = '轉碼完成！正在接收並儲存檔案...';
        const blob = await response.blob();
        
        const ext = isVideoFile ? '.mp4' : '.mp3';
        const base = loadedFile.name.replace(/\.[^/.]+$/, '');
        const outName = `${base}_trimmed${ext}`;

        saveBlobAsFile(blob, outName);
        overlayStatus.textContent = '完成！檔案已儲存至您的裝置。';
        setTimeout(() => hideProgress(), 1000);

    } catch (err) {
        if (err.name !== 'AbortError') {
            alert(`匯出失敗: ${err.message}`);
        }
        hideProgress();
    }
});

// ==========================================
// Utilities & Progress Helpers
// ==========================================
function showProgress(title, subtitle) {
    overlayTitle.textContent = title;
    overlaySubtitle.textContent = subtitle;
    overlayStatus.textContent = '處理中...';
    progressOverlay.classList.remove('hidden');
}

function hideProgress() {
    progressOverlay.classList.add('hidden');
    activeController = null;
}

btnCancelTask.addEventListener('click', () => {
    if (activeController) {
        activeController.abort();
    }
    hideProgress();
});

function saveBlobAsFile(blob, filename) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

function sanitize(name) {
    return (name || 'media').replace(/[\\/:*?"<>|]/g, '_');
}

function formatTime(secs) {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

function formatTimeWithMs(secs) {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    const ms = Math.floor((secs % 1) * 10);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}.${ms}`;
}

function formatBytes(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}
