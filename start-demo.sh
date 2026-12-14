#!/bin/sh
# Run the eKYC demo on this machine: ./start-demo.sh
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null 2>&1 || { echo "Node.js is required: https://nodejs.org"; exit 1; }
( sleep 1; (command -v open >/dev/null && open http://localhost:8080/) || \
  (command -v xdg-open >/dev/null && xdg-open http://localhost:8080/) ) &
node serve.js
