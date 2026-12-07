#!/bin/sh
set -eu

users_count="$(psql -tAc "SELECT COUNT(*) FROM users")"

if [ "$users_count" != "0" ]; then
  echo "users table is not empty, skipping development seed"
  exit 0
fi

psql --set ON_ERROR_STOP=1 -f /seed/10-seed-dev.sql
