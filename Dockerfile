FROM node:24-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY . ./
# origin của API (https://api.example.com); trống = cùng origin. Gắn vào bundle lúc build
ARG VITE_API_URL
RUN npm run build

FROM caddy:2
# CSP (Caddyfile connect-src) lấy origin API từ chính build arg đã gắn vào bundle, không cần biến lúc chạy;
# bỏ một "/" cuối, https→wss / http→ws
ARG VITE_API_URL
ENV API_ORIGIN=${VITE_API_URL%/}
ENV API_WS_ORIGIN=ws${API_ORIGIN#http}
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /src/dist /srv
