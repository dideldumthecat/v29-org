<?php

if ( class_exists( 'Timber\Timber' ) ) {
    Timber\Timber::init();
}

function v29_enqueue_assets() {
    wp_enqueue_style( 'v29-style', get_template_directory_uri() . '/assets/css/style.css', [], substr( md5_file( get_template_directory() . '/assets/css/style.css' ), 0, 8 ) );
    wp_enqueue_script( 'v29-script', get_template_directory_uri() . '/assets/js/script.js', [], substr( md5_file( get_template_directory() . '/assets/js/script.js' ), 0, 8 ), true );

}
add_action( 'wp_enqueue_scripts', 'v29_enqueue_assets' );

function v29_print_timeline_config() {
    $config = v29_get_timeline_js_config();
    if ( $config ) {
        wp_print_inline_script_tag( wp_json_encode( $config ), [ 'id' => 'v29-timeline-config', 'type' => 'application/json' ] );
    }
}
add_action( 'wp_footer', 'v29_print_timeline_config', 5 );

add_filter( 'show_admin_bar', '__return_false' );
// Force WordPress to NOT organize uploads into month/year folders
add_filter('pre_option_uploads_use_yearmonth_folders', '__return_zero');

/**
 * PHP includes
 */
require_once get_template_directory() . '/inc/admin-rows-config.php';
require_once get_template_directory() . '/inc/admin-rows-dragdrop-config.php';
require_once get_template_directory() . '/inc/admin-timeline-item-order.php';
require_once get_template_directory() . '/inc/admin-timeline-item-columns.php';
require_once get_template_directory() . '/inc/admin-timeline-item-title-hint.php';
require_once get_template_directory() . '/inc/admin-timeline-item-validation.php';
require_once get_template_directory() . '/inc/admin-autoupdate-plugins.php';
require_once get_template_directory() . '/inc/admin-years-options.php';
require_once get_template_directory() . '/inc/admin-backgrounds-options.php';
require_once get_template_directory() . '/inc/admin-cache-clear.php';
require_once get_template_directory() . '/inc/admin-notifications.php';
require_once get_template_directory() . '/inc/admin-wysiwyg-toolbar.php';
require_once get_template_directory() . '/inc/admin-gallery-caption-editor.php';
require_once get_template_directory() . '/inc/admin-security-hardening.php';
require_once get_template_directory() . '/inc/block-button-variations.php';
require_once get_template_directory() . '/inc/template-timeline.php';
require_once get_template_directory() . '/inc/deep-links.php';
