FROM node:22-slim
RUN apt-get update && apt-get install -y ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY . .
RUN npm install && npm run build
ENV NODE_ENV=production
CMD ["npx","tsx","server.ts"]
