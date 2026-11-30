FROM node:22-alpine
WORKDIR /app
COPY server.mjs ./server.mjs
RUN mkdir -p /data
ENV PORT=8787
ENV DATA_DIR=/data
EXPOSE 8787
CMD ["node", "server.mjs"]
