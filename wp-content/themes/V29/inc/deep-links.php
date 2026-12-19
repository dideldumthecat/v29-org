<?php
/**
 * Deep links. A single-segment path is answered with the home page when it is the name of a legal text or the slug of
 * a published media item with a gallery, even if a page has the same slug; script.js then opens the legal text or
 * scrolls to the item and opens its gallery. Legal texts win over items. The item post type stays non-public, so
 * WordPress does not route these URLs itself.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

// The names of the legal-<name> templates in views/index.twig.
function v29_get_legal_names(): array {
	return [ 'impressum' ];
}

// The id of the published media item that $query_args find, if the timeline shows it with a thumbnail.
function v29_find_deep_link_item_id( array $query_args ): int {
	$ids = get_posts( $query_args + [
		'post_type'      => 'v29_timeline_item',
		'post_status'    => 'publish',
		'posts_per_page' => 1,
		'fields'         => 'ids',
		'no_found_rows'  => true,
	] );
	$id = $ids[0] ?? 0;

	// The timeline shows a thumbnail only for an item with a row and a gallery slide that has a file.
	if ( ! $id || get_field( 'item_type', $id ) !== 'media' || ! has_term( '', 'v29_row', $id ) ) {
		return 0;
	}

	foreach ( get_field( 'gallery', $id ) ?: [] as $entry ) {
		if ( ( $entry['slide_type'] ?? 'media' ) !== 'page' && ! empty( $entry['file']['url'] ) ) {
			return $id;
		}
	}

	return 0;
}

function v29_get_deep_link_item_id( string $slug ): int {
	// An empty name would not restrict the query.
	return $slug === '' ? 0 : v29_find_deep_link_item_id( [ 'name' => $slug ] );
}

// WordPress's own routes (feeds, REST, sitemaps, embeds, attachments, archives) arrive with query variables other than
// name, pagename and an empty page, so only a plain single-segment path is looked at. A match becomes a request for the
// home page; v29_get_timeline_js_config() hands the deep link to script.js.
add_filter( 'request', function ( $query_vars ) {
	$slug = $query_vars['pagename'] ?? $query_vars['name'] ?? '';

	if ( $slug === '' || str_contains( $slug, '/' ) || ! empty( $query_vars['page'] ) || array_diff( array_keys( $query_vars ), [ 'pagename', 'name', 'page' ] ) ) {
		return $query_vars;
	}

	if ( in_array( strtolower( $slug ), v29_get_legal_names(), true ) ) {
		return [ 'v29_deep_link' => [ 'type' => 'legal', 'name' => strtolower( $slug ) ] ];
	}

	$item_id = v29_get_deep_link_item_id( $slug );

	return $item_id ? [ 'v29_deep_link' => [ 'type' => 'item', 'slug' => rawurldecode( get_post_field( 'post_name', $item_id ) ) ] ] : $query_vars;
} );

// Every save of a published item recomputes its slug from the title. The item itself does not count as taken, so an
// unchanged title keeps its slug, suffix included. An empty title keeps the slug WordPress made, the ID.
add_filter( 'wp_insert_post_data', function ( $data, $postarr ) {
	if ( $data['post_type'] !== 'v29_timeline_item' || $data['post_status'] !== 'publish' ) {
		return $data;
	}

	$slug = sanitize_title( $data['post_title'] );

	if ( $slug !== '' ) {
		$data['post_name'] = wp_unique_post_slug( $slug, (int) ( $postarr['ID'] ?? 0 ), 'publish', 'v29_timeline_item', 0 );
	}

	return $data;
}, 10, 2 );

// A request that ended as a 404 at the old slug of an item with a gallery goes to the item's current URL. WordPress
// keeps the old slugs of a published item in _wp_old_slug.
add_action( 'template_redirect', function () {
	global $wp;

	if ( ! is_404() || str_contains( $wp->request, '/' ) ) {
		return;
	}

	$item_id = v29_find_deep_link_item_id( [ 'meta_key' => '_wp_old_slug', 'meta_value' => $wp->request ] );

	if ( ! $item_id ) {
		return;
	}

	$url   = home_url( user_trailingslashit( get_post_field( 'post_name', $item_id ) ) );
	$query = $_SERVER['QUERY_STRING'] ?? '';

	wp_safe_redirect( $query ? "$url?$query" : $url, 301 );
	exit;
}, 5 );

// WordPress has made the slug unique among the items; a legal text's name is taken as well, so the slug gets a suffix
// until neither is.
add_filter( 'wp_unique_post_slug', function ( $slug, $post_id, $post_status, $post_type, $post_parent, $original_slug ) {
	global $wpdb;

	if ( $post_type !== 'v29_timeline_item' ) {
		return $slug;
	}

	for ( $suffix = 2; in_array( $slug, v29_get_legal_names(), true ) || $wpdb->get_var( $wpdb->prepare(
		"SELECT ID FROM $wpdb->posts WHERE post_name = %s AND post_type = %s AND ID != %d LIMIT 1",
		$slug, $post_type, $post_id
	) ); $suffix++ ) {
		$length = 200 - strlen( "-$suffix" );
		$slug   = ( function_exists( 'wp_truncate_slug' ) ? wp_truncate_slug( $original_slug, $length ) : _truncate_post_slug( $original_slug, $length ) ) . "-$suffix";
	}

	return $slug;
}, 10, 6 );
