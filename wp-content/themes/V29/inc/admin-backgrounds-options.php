<?php
/**
 * "Backgrounds" options page under Timeline Items, holding the pool of
 * background images. Its field group lives in scf/.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

add_action( 'acf/init', 'v29_register_backgrounds_options_page' );

function v29_register_backgrounds_options_page() {
	acf_add_options_sub_page( [
		'page_title'  => 'Backgrounds',
		'menu_title'  => 'Backgrounds',
		'menu_slug'   => 'v29-backgrounds',
		'parent_slug' => 'edit.php?post_type=v29_timeline_item',
		'capability'  => 'edit_posts',
	] );
}
