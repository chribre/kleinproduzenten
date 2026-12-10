#!/bin/sh
# Installs a Kleinproduzenten instance on a server with Docker.
#
# Usage (on the server, in the folder of this repository):
#   ./install.sh
#
# Asks for the domain and a name, writes .env with a random database
# password and starts app, database and web server (with HTTPS).
set -e

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker fehlt. Installation: https://docs.docker.com/engine/install/"
  exit 1
fi

if [ -f .env ]; then
  echo ".env gibt es schon. Starte mit den vorhandenen Einstellungen."
else
  printf "Domain der Instanz (z. B. ernte.dorf-a.de, leer = localhost): "
  read -r domain
  printf "Name der Instanz (z. B. Ernte Dorf A): "
  read -r name
  printf "Kartenmitte als Breite,Länge,Zoom (leer = Deutschland): "
  read -r center

  password=$(head -c 24 /dev/urandom | od -An -tx1 | tr -d ' \n')
  cat > .env <<ENV
DOMAIN=${domain:-localhost}
POSTGRES_PASSWORD=$password
INSTANCE_NAME=${name:-Kleinproduzenten}
MAP_CENTER=${center:-51.16,10.45,6}
MAP_STYLE_URL=https://tiles.openfreemap.org/styles/liberty
TIMEZONE=Europe/Berlin
ENV
  echo ".env geschrieben."
fi

docker compose up -d --build

domain=$(grep '^DOMAIN=' .env | cut -d= -f2)
echo
echo "Fertig: https://$domain"
echo "Das erste Konto, das sich dort registriert, wird Admin. Am besten gleich selbst anlegen."
