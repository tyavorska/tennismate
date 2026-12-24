#!/bin/sh
# Installs the theme's PHP packages, starts WordPress and fills in the demo content.
# Safe to run again. Uses podman unless CONTAINER_CLI says otherwise.
set -eu
cd "$(dirname "$0")"

cli="${CONTAINER_CLI:-podman}"
compose="$cli-compose"
[ "$cli" = docker ] && compose="docker compose"

wp() { $compose run --rm -T cli wp "$@"; }

"$cli" run --rm -v "$PWD/let-landing:/app" docker.io/library/composer:2 \
  install --no-dev --optimize-autoloader --no-interaction

$compose up -d db wordpress
until curl -s -o /dev/null http://localhost:8090/wp-login.php; do sleep 1; done

if ! wp core is-installed; then
  # WordPress prints the generated admin password once, in the output of this command.
  wp core install --url=http://localhost:8090 --title='Let.' --admin_user=admin \
    --admin_email=admin@example.com --skip-email
fi
wp theme activate let-landing

if [ -z "$(wp post list --post_type=let_feature --format=ids)" ]; then
  add_feature() {
    wp post create --post_type=let_feature --post_status=publish \
      --menu_order="$1" --post_title="$2" --post_excerpt="$3"
  }
  add_feature 1 'Players at your level' 'Filter players in your city by level and district.'
  add_feature 2 'Offer or join a game' 'Post a game with a day, time and court, or join one with a free spot.'
  add_feature 3 'Chat and invites' 'Message a player and propose a court and time.'
  add_feature 4 'Your calendar' 'Your games and the open games in your city, day by day.'
fi

echo 'Open http://localhost:8090'
