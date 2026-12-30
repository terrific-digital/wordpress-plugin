#!/usr/bin/env bash
# Builds a throwaway WordPress (SQLite) that runs one copy of the plugin.
# Usage: setup.sh <plugin dir> <site dir> <port>     Needs: php with pdo_sqlite, curl, unzip.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
PLUGIN=$(cd "$1" && pwd); SITE=$2; PORT=$3
CACHE=${FX_CACHE:-${TMPDIR:-/tmp}/td-fixture-cache}
[ -e "$SITE" ] && { echo "$SITE already exists" >&2; exit 1; }
mkdir -p "$CACHE" "$SITE"
[ -f "$CACHE/latest.zip" ] || curl -fsSL -o "$CACHE/latest.zip" https://wordpress.org/latest.zip
[ -f "$CACHE/sqlite.zip" ] || curl -fsSL -o "$CACHE/sqlite.zip" https://downloads.wordpress.org/plugin/sqlite-database-integration.zip
unzip -q "$CACHE/latest.zip" -d "$SITE" && mv "$SITE"/wordpress/* "$SITE"/ && rmdir "$SITE/wordpress"
unzip -q "$CACHE/sqlite.zip" -d "$SITE/wp-content/plugins"
sed -e "s#{SQLITE_IMPLEMENTATION_FOLDER_PATH}#$SITE/wp-content/plugins/sqlite-database-integration#" \
    -e "s#{SQLITE_PLUGIN}#sqlite-database-integration/load.php#" \
    "$SITE/wp-content/plugins/sqlite-database-integration/db.copy" > "$SITE/wp-content/db.php"
mkdir -p "$SITE/wp-content/mu-plugins" "$SITE/wp-content/plugins/terrific-digital"
cp -r "$PLUGIN"/{assets,includes,vendor,terrific-digital.php} "$SITE/wp-content/plugins/terrific-digital/"
cp "$HERE/fixture.php" "$SITE/wp-content/mu-plugins/fixture.php"
cat > "$SITE/wp-config.php" <<PHP
<?php
define( 'DB_NAME', 'fx' ); define( 'DB_USER', '' ); define( 'DB_PASSWORD', '' ); define( 'DB_HOST', '' );
define( 'DB_CHARSET', 'utf8mb4' ); define( 'DB_COLLATE', '' );
foreach ( array( 'AUTH_KEY', 'SECURE_AUTH_KEY', 'LOGGED_IN_KEY', 'NONCE_KEY', 'AUTH_SALT', 'SECURE_AUTH_SALT', 'LOGGED_IN_SALT', 'NONCE_SALT' ) as \$k ) { define( \$k, 'fixture-' . \$k ); }
define( 'WP_HOME', 'http://127.0.0.1:$PORT' ); define( 'WP_SITEURL', 'http://127.0.0.1:$PORT' );
define( 'DISABLE_WP_CRON', true ); define( 'FX_PORT', $PORT );
\$table_prefix = 'wp_';
if ( ! defined( 'ABSPATH' ) ) { define( 'ABSPATH', __DIR__ . '/' ); }
require_once ABSPATH . 'wp-settings.php';
PHP
php "$HERE/seed.php" "$SITE"
