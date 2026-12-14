# 採用輕量 Debian Linux 環境
FROM node:20-bookworm-slim

# 安裝 FFmpeg, Python3, curl 以及最新的 yt-dlp
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    python3 \
    curl \
    ca-certificates \
    && curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp \
    && chmod a+rx /usr/local/bin/yt-dlp \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# 複製專案檔案
COPY package.json ./
COPY . .

# 暴露連接埠
EXPOSE 3000
ENV PORT=3000

# 啟動伺服器
CMD ["node", "server.js"]
