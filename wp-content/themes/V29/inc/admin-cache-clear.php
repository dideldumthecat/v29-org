<?php
/**
 * Empties the WP Super Cache when timeline content changes without a timeline
 * item save: the Years options page, the v29_row lanes (terms and row_order),
 * pages shown as gallery slides and items that stop being published. WP Super
 * Cache itself empties the cache when a published item is saved or published
 * (its clean_post_cache hook ignores whether the post type is public) but not
 * when one is unpublished, and the cached copies include the item URLs of
 * inc/deep-links.php.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

function v29_clear_page_cache() {
	if ( function_exists( 'wp_cache_clear_cache' ) ) {
		wp_cache_clear_cache();
	}
}

add_action( 'acf/save_post', function ( $post_id ) {
	if ( $post_id === 'options' ) {
		v29_clear_page_cache();
	}
}, 20 );

add_action( 'save_post_page', function ( $post_id ) {
	if ( ! wp_is_post_revision( $post_id ) && ! wp_is_post_autosave( $post_id ) ) {
		v29_clear_page_cache();
	}
} );

add_action( 'transition_post_status', function ( $new_status, $old_status, $post ) {
	if ( $post->post_type === 'v29_timeline_item' && $old_status === 'publish' && $new_status !== 'publish' ) {
		v29_clear_page_cache();
	}
}, 10, 3 );

add_action( 'created_v29_row', 'v29_clear_page_cache' );
add_action( 'edited_v29_row', 'v29_clear_page_cache' );
add_action( 'delete_v29_row', 'v29_clear_page_cache' );

foreach ( [ 'added_term_meta', 'updated_term_meta' ] as $hook ) {
	add_action( $hook, function ( $meta_id, $term_id, $meta_key ) {
		if ( $meta_key === V29_ROW_ORDER_META ) {
			v29_clear_page_cache();
		}
	}, 10, 3 );
}
