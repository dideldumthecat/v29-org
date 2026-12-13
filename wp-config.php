<?php

require_once dirname(__FILE__) . '/vendor/autoload.php';

use Dotenv\Dotenv;

// Load .env file
$dotenv = Dotenv::createImmutable(dirname(__FILE__));
$dotenv->load();

/** Database charset to use in creating database tables. */
define( 'DB_CHARSET', 'utf8' );

/** The database collate type. Don't change this if in doubt. */
define( 'DB_COLLATE', '' );

/** Authentication Unique Keys and Salts. */
define( 'AUTH_KEY', $_ENV['AUTH_KEY'] );
define( 'SECURE_AUTH_KEY', $_ENV['SECURE_AUTH_KEY'] );
define( 'LOGGED_IN_KEY', $_ENV['LOGGED_IN_KEY'] );
define( 'NONCE_KEY', $_ENV['NONCE_KEY'] );
define( 'AUTH_SALT', $_ENV['AUTH_SALT'] );
define( 'SECURE_AUTH_SALT', $_ENV['SECURE_AUTH_SALT'] );
define( 'LOGGED_IN_SALT', $_ENV['LOGGED_IN_SALT'] );
define( 'NONCE_SALT', $_ENV['NONCE_SALT'] );

/* Add any custom values between this line and the "stop editing" line. */

// Under DDEV, derive the site URLs from the incoming request, so shares (ddev share) work without database changes.
// X-Forwarded-* carries the public host and scheme when a tunnel sits in front; WP-CLI has no request and uses the DDEV URL.
if ( getenv( 'IS_DDEV_PROJECT' ) === 'true' ) {
	$request_host = $_SERVER['HTTP_X_FORWARDED_HOST'] ?? $_SERVER['HTTP_HOST'] ?? '';

	if ( $request_host ) {
		$request_scheme = ( ( $_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '' ) === 'https' || ( $_SERVER['HTTPS'] ?? 'off' ) !== 'off' ) ? 'https' : 'http';
		define( 'WP_HOME', $request_scheme . '://' . $request_host );
	} else {
		define( 'WP_HOME', getenv( 'DDEV_PRIMARY_URL' ) );
	}

	define(
		'WP_SITEURL',
		WP_HOME . '/' . ltrim( str_replace( realpath( getenv( 'DDEV_APPROOT' ) . '/' . getenv( 'DDEV_DOCROOT' ) ), '', realpath( __DIR__ ) ), '/' )
	);
}

// Configuration from .env file
// wp-config-ddev.php not needed
define( 'DB_NAME', $_ENV['DB_NAME'] );
define( 'DB_USER', $_ENV['DB_USER'] );
define( 'DB_PASSWORD', $_ENV['DB_PASSWORD'] );
define( 'DB_HOST', $_ENV['DB_HOST'] );

define( 'WP_DEBUG', $_ENV['WP_DEBUG'] === 'true' );
define( 'DISABLE_WP_CRON', $_ENV['DISABLE_WP_CRON'] === 'true' );
define( 'WP_CACHE', ( $_ENV['WP_CACHE'] ?? '' ) === 'true' );
define( 'WP_AUTO_UPDATE_CORE', 'minor' );

// Configure the wp-mail-smtp plugin
define( 'WPMS_ON', true );
define( 'WPMS_MAIL_FROM', $_ENV['WPMS_MAIL_FROM'] );
define( 'WPMS_MAIL_FROM_NAME', $_ENV['WPMS_MAIL_FROM_NAME'] );
define( 'WPMS_MAILER', 'smtp' );
define( 'WPMS_SMTP_HOST', $_ENV['WPMS_SMTP_HOST'] );
define( 'WPMS_SMTP_PORT', $_ENV['WPMS_SMTP_PORT'] );
define( 'WPMS_SSL', $_ENV['WPMS_SSL'] === 'true' );
define( 'WPMS_SMTP_AUTH', $_ENV['WPMS_SMTP_AUTH'] === 'true' );
define( 'WPMS_SMTP_USER', $_ENV['WPMS_SMTP_USER'] );
define( 'WPMS_SMTP_PASS', $_ENV['WPMS_SMTP_PASS'] );

// Disable the plugin and theme editor
define( 'DISALLOW_FILE_EDIT', true );

// Configuration for the WP Super Cache plugin
define( 'WPCACHEHOME', __DIR__ . '/wp-content/plugins/wp-super-cache/' );

/**
 * Set WordPress Database Table prefix if not already set.
 *
 * @global string $table_prefix
 */
if ( ! isset( $table_prefix ) || empty( $table_prefix ) ) {
	// phpcs:disable WordPress.WP.GlobalVariablesOverride.Prohibited
	$table_prefix = 'wp_';
	// phpcs:enable
}

/* That's all, stop editing! Happy publishing. */

/** Absolute path to the WordPress directory. */
if ( ! defined( 'ABSPATH' ) ) {
	define( 'ABSPATH', __DIR__ . '/' );
}

/** Sets up WordPress vars and included files. */
require_once ABSPATH . 'wp-settings.php';
