#!/bin/bash
# build-sandbox.sh — Build the CodeLaunch Docker execution sandbox image.
# Run this once after installing Docker Desktop.
# Usage: bash build-sandbox.sh

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "🐳 Building CodeLaunch sandbox image..."
docker build \
  -t codelaunch-sandbox:latest \
  -f "$SCRIPT_DIR/sandbox/Dockerfile" \
  "$SCRIPT_DIR/sandbox"

echo ""
echo "✅ Image built: codelaunch-sandbox:latest"
echo "   The execute API will now run user code inside Docker."
echo "   Sandbox limits: 256 MB RAM · 0.5 CPU · no network · non-root user"
