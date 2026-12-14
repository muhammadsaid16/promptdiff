FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM caddy:2-alpine
COPY --from=build /app/out /srv/promptdiff/out
COPY deployment/Caddyfile /etc/caddy/Caddyfile
EXPOSE 80 443 443/udp
