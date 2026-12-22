FROM node:24-bookworm-slim
WORKDIR /app
COPY . .
RUN npm run build && npm run validate
CMD ["node", "--disable-warning=ExperimentalWarning", "railway/server.mjs"]
