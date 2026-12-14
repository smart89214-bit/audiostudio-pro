# AudioStudio Dual Pro - 影音下載與剪輯工作台

專業級雙架構系統：
1. **YouTube 極速下載器**：支援 MP3 (192kbps) 音訊與 MP4 影片高速下載，或一鍵直接載入剪輯台。
2. **影音剪輯工作室 (MyEdit 風格)**：支援拖曳本地 MP3/WAV/MP4 檔案秒開波形，具備時間刻度尺、毫秒級微調步進器（±0.1s, ±1s）、波形縮放、空白鍵播控、淡入淡出濾鏡與極速匯出。

---

## 快速部署指南

本專案採用零外部 npm 依賴架構（原生 Node.js HTTP 模組），非常輕量且容易上架。

### 方式 A：Docker 容器一鍵部署（最推薦，適用於 Render / Railway / Zeabur / Fly.io / GCP Cloud Run）

專案已內建完整的 `Dockerfile`，會自動在容器內安裝最新的 `ffmpeg` 與 `yt-dlp`。

1. **上傳至 GitHub 或直接匯入 Docker 平台**。
2. 平台會自動讀取 `Dockerfile` 完成建置。
3. 預設連接埠為 `3000`（支援讀取環境變數 `PORT`）。

#### 本地測試 Docker 建置：
```bash
docker build -t audiostudio .
docker run -p 3000:3000 audiostudio
```
開啟瀏覽器訪問：`http://localhost:3000`

---

### 方式 B：傳統 Linux 主機 / VPS 部署（Ubuntu / Debian）

若您使用一般的 Linux VPS（如 AWS EC2、DigitalOcean、Linode、GCP Compute Engine）：

1. **安裝系統必要套件（Node.js, FFmpeg, Python3, yt-dlp）**：
   ```bash
   sudo apt update
   sudo apt install -y nodejs npm ffmpeg python3 curl
   
   # 安裝最新版 yt-dlp
   sudo curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp
   sudo chmod a+rx /usr/local/bin/yt-dlp
   ```

2. **解壓縮專案並啟動**：
   ```bash
   unzip audio-studio-pro.zip -d audiostudio
   cd audiostudio
   node server.js
   ```

3. **使用 PM2 常駐背景執行**：
   ```bash
   sudo npm install -g pm2
   pm2 start server.js --name "audiostudio"
   pm2 startup
   pm2 save
   ```

---

### 方式 C：本機 macOS 直接執行

若是在您目前的 Mac 電腦本地運行：
```bash
node server.js
# 或使用內建執行檔：
"/Users/aaron/Library/Application Support/Antigravity/bin/agy-node" server.js
```

---

## 檔案目錄結構

```text
├── index.html        # 前端雙架構操作介面 (HTML5)
├── style.css         # 專業暗色玻璃擬態樣式表 (CSS3)
├── app.js            # 前端交互與 Wavesurfer 剪輯邏輯 (ES6)
├── server.js         # 原生 Node.js 轉碼與串流下載伺服器
├── Dockerfile        # 雲端一鍵部署 Docker 設定檔
├── .dockerignore     # Docker 忽略檔案設定
├── package.json      # Node.js 專案描述檔
├── README.md         # 部署與使用說明文件
└── bin/              # 本地 macOS arm64 預編譯執行檔 (ffmpeg / yt-dlp)
```
