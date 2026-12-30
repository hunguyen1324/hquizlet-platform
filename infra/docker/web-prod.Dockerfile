FROM node:22-alpine AS builder
WORKDIR /app/apps/web
COPY apps/web/package.json apps/web/package-lock.json ./
RUN npm ci --ignore-scripts
COPY apps/web ./
ARG VITE_GATEWAY_URL=/api
RUN VITE_GATEWAY_URL="$VITE_GATEWAY_URL" npm run build

FROM nginx:1.27-alpine
LABEL org.opencontainers.image.source="https://github.com/hunguyen1324/hquizlet-platform"
COPY --from=builder /app/apps/web/dist /usr/share/nginx/html
