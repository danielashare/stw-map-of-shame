#!/bin/sh
pnpm run cron
while true; do
    sleep 900
    pnpm run cron
done
