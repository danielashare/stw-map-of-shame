FROM node:24-alpine

RUN apk add --no-cache dumb-init busybox-suid

RUN corepack enable && corepack prepare pnpm@11 --activate

WORKDIR /app
COPY . /app

RUN pnpm install --frozen-lockfile
RUN pnpm run build

# Start script to launch both cron and the app
COPY start.sh /start.sh
RUN chmod +x /start.sh

CMD ["/usr/bin/dumb-init", "/start.sh"]