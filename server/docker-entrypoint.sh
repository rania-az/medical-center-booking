#!/bin/sh
# Starts the API inside Docker. On the very first start (empty database)
# it creates the schema and loads the demo data automatically.
set -e

if node dist/scripts/dbIsEmpty.js; then
  echo "Empty database: creating schema and demo data..."
  node dist/scripts/initDb.js
  node dist/scripts/seed.js
else
  status=$?
  [ "$status" -eq 2 ] && exit 1
  echo "Database already initialised."
fi

exec node dist/index.js
