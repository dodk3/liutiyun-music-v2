# 流体云音乐后端（同时可托管前端静态页）
FROM node:20-alpine
WORKDIR /app
COPY . .
ENV PORT=8088 NODE_ENV=production
EXPOSE 8088
VOLUME ["/app/relay/data"]
CMD ["node", "relay/server.js"]
