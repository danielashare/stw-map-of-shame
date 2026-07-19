#!/bin/sh
CRON_JOB='*/15 * * * * cd /app && pnpm run spillages.ts >> /var/log/cron.log 2>&1'
CRON_FILE='/etc/crontabs/root'

grep -F -- "$CRON_JOB" "$CRON_FILE" || echo "$CRON_JOB" >> "$CRON_FILE"

# Start cron in the background
crond

# Start your main app (replace with your actual start command if different)
exec pnpm run start