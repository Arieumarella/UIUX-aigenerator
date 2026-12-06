# Runtime-only image. Frontend & server sudah di-build di STB A (dist/, dist-server/).
# npm ci di sini hanya untuk prod deps + prebuilt better-sqlite3 (Node 22 ARM64).
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY dist ./dist
COPY dist-server ./dist-server
EXPOSE 3000
CMD ["node", "dist-server/server/index.js"]
