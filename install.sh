#!/bin/sh
# Installs or updates a Kleinproduzenten instance on a server with Docker.
#
# Usage (as a normal user, in the folder of this repository):
#   ./install.sh                 first installation
#   git pull && ./install.sh     update
#
# On the first run it asks for the domain, a name and (optionally) a mailbox and
# writes .env with a random database password. Every run then builds and starts
# app, database and web server (with HTTPS).
set -e

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker is missing. Installation: https://docs.docker.com/engine/install/"
  exit 1
fi

# Use sudo for Docker if this user may not use it directly.
docker=docker
if ! docker info >/dev/null 2>&1; then
  docker="sudo docker"
fi

if ! $docker compose version >/dev/null 2>&1; then
  echo "Docker Compose is missing (package docker-compose-plugin)."
  exit 1
fi

if [ ! -f .env ]; then
  printf "Domain of the instance (e.g. ernte.dorf-a.de, empty = localhost): "
  read -r domain
  if [ -n "$domain" ] && ! getent hosts "$domain" >/dev/null; then
    echo "Note: $domain does not resolve yet. HTTPS works once its DNS entry points to this server."
  fi
  printf "Name of the instance (e.g. Ernte Dorf A): "
  read -r name
  printf "Map centre as latitude,longitude,zoom (e.g. 53.5,12.95,9; empty = Germany): "
  read -r center
  echo "Optional: an SMTP mailbox for confirmation mails and 'forgot password'."
  printf "SMTP server (e.g. smtp.example.org, empty = no mail): "
  read -r smtp_host
  if [ -n "$smtp_host" ]; then
    printf "SMTP port (empty = 587): "
    read -r smtp_port
    printf "SMTP user name: "
    read -r smtp_user
    printf "SMTP password: "
    stty -echo 2>/dev/null; read -r smtp_password; stty echo 2>/dev/null; echo
  fi

  password=$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')
  cat > .env <<ENV
DOMAIN=${domain:-localhost}
POSTGRES_PASSWORD=$password
INSTANCE_NAME=${name:-Kleinproduzenten}
MAP_CENTER=${center:-51.16,10.45,6}
MAP_STYLE_URL=https://tiles.openfreemap.org/styles/liberty
MAP_STYLE_DARK_URL=https://tiles.openfreemap.org/styles/dark
PHOTON_URL=https://photon.komoot.io
TIMEZONE=Europe/Berlin
SMTP_HOST=$smtp_host
SMTP_PORT=${smtp_port:-587}
SMTP_USER=$smtp_user
SMTP_PASSWORD=$smtp_password
MAIL_FROM=
ENV
  chmod 600 .env
  echo ".env written."
fi

# One-time move: installations before December 2026 kept their data in the
# folder data/. Copy it into the Docker volumes and keep data/ as data.old/.
if [ -d data/postgres ]; then
  echo "Moving data/ into Docker volumes ..."
  # Back then the project was named after the folder.
  $docker compose -p "$(basename "$PWD" | tr 'A-Z' 'a-z')" down
  for pair in postgres:db uploads:uploads caddy:caddy; do
    from=${pair%%:*}
    volume=${pair#*:}
    [ -d "data/$from" ] || continue
    $docker volume create --label com.docker.compose.project=kleinproduzenten \
      --label com.docker.compose.volume="$volume" "kleinproduzenten_$volume" >/dev/null
    $docker run --rm -v "$PWD/data/$from:/from" -v "kleinproduzenten_$volume:/to" \
      --entrypoint cp postgis/postgis:16-3.5-alpine -a /from/. /to/
  done
  mv data data.old 2>/dev/null || sudo mv data data.old
  echo "Done. The old folder is now data.old/ and can be deleted once everything works."
fi

$docker compose up -d --build

domain=$(grep '^DOMAIN=' .env | cut -d= -f2)
echo
echo "Running: https://$domain"
echo "On a new instance the first account registered there becomes admin. Best create it yourself right away."
