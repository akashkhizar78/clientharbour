#!/usr/bin/env bash
# ClientHarbour one-step setup for Mac and Linux.
# Run from the clientharbour folder:  bash scripts/setup.sh
# Safe to run again: it never overwrites an existing .env file.
set -euo pipefail
cd "$(dirname "$0")/.."

say()  { printf "\n\033[1m%s\033[0m\n" "$*"; }
fail() { printf "\n\033[31mProblem:\033[0m %s\n" "$*"; exit 1; }
random_string() { openssl rand -hex "$1"; }  # hex: safe in .env and in URLs

say "1/4  Checking Docker"
command -v docker >/dev/null 2>&1 || fail "Docker is not installed. Install Docker Desktop first (see docs/INSTALL-GUIDE.md, Part 1)."
docker info >/dev/null 2>&1 || fail "Docker is installed but not running. Open the Docker Desktop app, wait until it says 'Engine running', then run this again."
echo "Docker is running."

say "2/4  Creating your settings file (.env)"
if [ -f .env ]; then
  echo ".env already exists, keeping it."
else
  pg="$(random_string 24)"; key="$(random_string 32)"
  sed -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=${pg}|" \
      -e "s|^SECRET_KEY=.*|SECRET_KEY=${key}|" .env.example > .env
  chmod 600 .env
  echo "Created .env with a random database password and secret key."
fi
grep -q '^SECRET_KEY=change-me' .env && echo "Note: SECRET_KEY in .env is still the placeholder. Email connectors stay off until you change it."

say "3/4  Starting ClientHarbour (the first time takes 3 to 10 minutes)"
docker compose up -d --build
printf "Waiting for the app to be ready"
for _ in $(seq 1 90); do
  if docker compose exec -T api python -c "import urllib.request;urllib.request.urlopen('http://localhost:8000/api/health')" </dev/null >/dev/null 2>&1; then
    ready=1; break
  fi
  printf "."; sleep 2
done
echo
[ "${ready:-0}" = 1 ] || fail "The app didn't start. Run 'docker compose logs api' and see Troubleshooting in docs/INSTALL-GUIDE.md."
echo "The app is running."

say "4/4  Your first account"
echo "  1) Create my administrator account (recommended)"
echo "  2) Load demo data to look around first"
echo "  3) Skip"
read -r -p "Choose 1, 2 or 3: " choice || choice=3
case "$choice" in
  1)
    read -r -p "Your email: " email
    read -r -p "Your full name: " name
    docker compose exec api python -m app.cli create-admin --email "$email" --name "$name"
    ;;
  2)
    docker compose exec -T api python -m app.cli seed-demo </dev/null
    ;;
  *) echo "Skipped. You can do this later (see docs/INSTALL-GUIDE.md, Part 5)." ;;
esac

origin="$(grep '^FRONTEND_ORIGIN=' .env | cut -d= -f2-)"
say "Done. Open ${origin:-http://localhost} in your browser."
