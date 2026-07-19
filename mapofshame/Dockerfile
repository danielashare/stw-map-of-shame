FROM node:24-alpine

RUN apk add --no-cache dumb-init

RUN corepack enable && corepack prepare pnpm@11 --activate

WORKDIR /app
COPY . /app

RUN pnpm install --frozen-lockfile
RUN pnpm run build

COPY start.sh /start.sh
COPY poller.sh /poller.sh
RUN chmod +x /start.sh /poller.sh

CMD ["/usr/bin/dumb-init", "/start.sh"]