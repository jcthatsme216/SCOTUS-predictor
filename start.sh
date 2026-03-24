#!/usr/bin/env bash
# SCOTUS Oracle -- start.sh
# Usage: chmod +x start.sh && ./start.sh

set -e

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
BOLD='\033[1m'
NC='\033[0m'

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$ROOT_DIR/backend"
FRONTEND_DIR="$ROOT_DIR/frontend"
VENV_DIR="$BACKEND_DIR/venv"
ENV_FILE="$BACKEND_DIR/.env"

echo ""
echo -e "${BOLD}${CYAN}  SCOTUS ORACLE${NC}"
echo -e "${CYAN}  AI Supreme Court Ruling Predictor${NC}"
echo ""

# -- 1. Find Python 3.11 explicitly ------------------------------------------
if command -v python3.11 &>/dev/null; then
  PYTHON=python3.11
else
  # Fallback: check default python3 is 3.10-3.12
  if command -v python3 &>/dev/null; then
    VER=$(python3 -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")')
    MINOR=$(echo "$VER" | cut -d. -f2)
    if [ "$MINOR" -ge 10 ] && [ "$MINOR" -le 12 ]; then
      PYTHON=python3
    else
      echo -e "${RED}  Error: Python $VER is not supported.${NC}"
      echo -e "  Please install Python 3.11: https://python.org/downloads"
      echo -e "  (Python 3.13+ doesn't have prebuilt wheels for all dependencies yet)"
      exit 1
    fi
  else
    echo -e "${RED}  Error: python3 not found.${NC}"
    exit 1
  fi
fi

PYTHON_VERSION=$($PYTHON -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")')
echo -e "${GREEN}  [OK] Using Python $PYTHON_VERSION ($PYTHON)${NC}"

# -- 2. API Key ---------------------------------------------------------------
echo -e "  Looking for .env at: ${CYAN}$ENV_FILE${NC}"

if [ ! -f "$ENV_FILE" ]; then
  echo -e "${YELLOW}  No .env file found. Creating one now.${NC}"
  echo -e "  Get your key at: ${CYAN}https://console.anthropic.com/settings/keys${NC}"
  echo ""
  while true; do
    echo -n "  Paste your Anthropic API key (sk-ant-...): "
    read -r api_key
    if [ -z "$api_key" ]; then
      echo -e "${RED}  Key cannot be empty. Try again.${NC}"
    elif [[ "$api_key" != sk-ant-* ]]; then
      echo -n "  Key doesn't start with 'sk-ant-' -- continue anyway? (y/n): "
      read -r confirm
      if [[ "$confirm" == "y" ]]; then break; fi
    else
      break
    fi
  done
  echo "ANTHROPIC_API_KEY=$api_key" > "$ENV_FILE"
  echo -e "${GREEN}  [OK] Saved to $ENV_FILE${NC}"
else
  if ! grep -q "ANTHROPIC_API_KEY" "$ENV_FILE"; then
    echo -e "${RED}  Error: .env exists but ANTHROPIC_API_KEY is missing.${NC}"
    echo -e "  Add this line to ${CYAN}$ENV_FILE${NC}:"
    echo -e "    ANTHROPIC_API_KEY=sk-ant-your-key-here"
    exit 1
  fi
  echo -e "${GREEN}  [OK] Found .env with API key${NC}"
fi

# -- 3. Virtualenv + backend deps ---------------------------------------------
if [ ! -d "$VENV_DIR" ]; then
  echo -e "${CYAN}  Creating virtual environment with $PYTHON...${NC}"
  $PYTHON -m venv "$VENV_DIR"
else
  # Check the existing venv was built with a compatible python
  VENV_VER=$("$VENV_DIR/bin/python" -c 'import sys; print(f"{sys.version_info.major}.{sys.version_info.minor}")' 2>/dev/null || echo "unknown")
  VENV_MINOR=$(echo "$VENV_VER" | cut -d. -f2)
  if [ "$VENV_MINOR" -gt 12 ] 2>/dev/null; then
    echo -e "${YELLOW}  Existing venv uses Python $VENV_VER (incompatible). Recreating with $PYTHON...${NC}"
    rm -rf "$VENV_DIR"
    $PYTHON -m venv "$VENV_DIR"
  fi
fi

source "$VENV_DIR/bin/activate"

echo -e "${CYAN}  Installing backend dependencies...${NC}"
echo -e "${YELLOW}  (First run installs sentence-transformers + PyTorch, ~1GB, takes a few minutes)${NC}"
pip install -q --upgrade pip
pip install -q -r "$BACKEND_DIR/requirements.txt"
echo -e "${GREEN}  [OK] Backend dependencies ready${NC}"

# -- 4. Node ------------------------------------------------------------------
if ! command -v node &>/dev/null; then
  echo -e "${RED}  Error: node not found. Install Node.js 18+ from nodejs.org${NC}"
  deactivate
  exit 1
fi
NODE_VERSION=$(node --version)
echo -e "${GREEN}  [OK] Node $NODE_VERSION${NC}"

# -- 5. Frontend deps ---------------------------------------------------------
if [ ! -d "$FRONTEND_DIR/node_modules" ]; then
  echo -e "${CYAN}  Installing frontend dependencies...${NC}"
  cd "$FRONTEND_DIR" && npm install --silent && cd "$ROOT_DIR"
fi
echo -e "${GREEN}  [OK] Frontend dependencies ready${NC}"

# -- 6. Data dirs -------------------------------------------------------------
mkdir -p "$ROOT_DIR/data/pdfs" "$ROOT_DIR/data/csv" "$ROOT_DIR/data/chroma"

# -- 7. Launch ----------------------------------------------------------------
echo ""
echo -e "${BOLD}  Starting servers...${NC}"
echo ""

cd "$BACKEND_DIR"
uvicorn main:app --reload --port 8000 &
BACKEND_PID=$!
sleep 2
echo -e "${GREEN}  [OK] Backend  -> http://localhost:8000${NC}"
echo -e "       API docs -> http://localhost:8000/docs"

cd "$FRONTEND_DIR"
npm run dev -- --port 5173 &
FRONTEND_PID=$!
echo -e "${GREEN}  [OK] Frontend -> http://localhost:5173${NC}"

echo ""
echo -e "${BOLD}  Open http://localhost:5173 in your browser.${NC}"
echo ""
echo -e "  First time? Go to the ${BOLD}Ingest Data${NC} tab and upload:"
echo -e "    - data/csv/sample_votes.csv   (included sample)"
echo -e "    - any SCOTUS opinion PDFs"
echo ""
echo -e "  Press Ctrl+C to stop both servers."
echo ""

# -- 8. Cleanup ---------------------------------------------------------------
cleanup() {
  echo ""
  echo -e "${YELLOW}  Shutting down...${NC}"
  kill $BACKEND_PID 2>/dev/null || true
  kill $FRONTEND_PID 2>/dev/null || true
  deactivate 2>/dev/null || true
  echo -e "${GREEN}  Stopped.${NC}"
  exit 0
}

trap cleanup SIGINT SIGTERM
wait
