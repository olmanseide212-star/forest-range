#!/bin/bash
set -eu
cd "$(dirname "$0")"
if [ -x ./runtime/node ]; then
  exec ./runtime/node start-local.mjs
fi
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if command -v node >/dev/null; then exec node start-local.mjs; fi
echo 'Please download the release ZIP matching your Mac, which includes Node.js.'
read -r -p 'Press Enter to close.'
