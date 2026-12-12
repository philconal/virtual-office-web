FROM node:24-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci
COPY . ./
# origin của API (https://api.example.com); trống = cùng origin. Gắn vào bundle lúc build
ARG VITE_API_URL
RUN npm run build

FROM caddy:2
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /src/dist /srv
