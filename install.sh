#!/bin/sh
# Installs a Kleinproduzenten instance on a server with Docker.
#
# Usage (on the server, in the folder of this repository):
#   ./install.sh
#
# Asks for the domain, a name and (optionally) a mailbox, writes .env with a random database
# password and starts app, database and web server (with HTTPS).
set -e

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker is missing. Installation: https://docs.docker.com/engine/install/"
  exit 1
fi

if [ -f .env ]; then
  echo ".env already exists. Starting with the existing settings."
else
  printf "Domain of the instance (e.g. ernte.dorf-a.de, empty = localhost): "
  read -r domain
  printf "Name of the instance (e.g. Ernte Dorf A): "
  read -r name
  printf "Map centre as latitude,longitude,zoom (empty = Germany): "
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
  echo ".env written."
fi

docker compose up -d --build

domain=$(grep '^DOMAIN=' .env | cut -d= -f2)
echo
echo "Done: https://$domain"
echo "The first account registered there becomes admin. Best create it yourself right away."
