<?php
/**
 * Validation for the timeline item gallery.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

add_filter( 'acf/validate_value/key=field_v29_gallery', 'v29_validate_first_gallery_slide', 10, 2 );

function v29_validate_first_gallery_slide( $valid, $value ) {
	if ( empty( $value ) || ! is_array( $value ) ) {
		return $valid;
	}

	$first_row = reset( $value );
	if ( ( $first_row['field_v29_gallery_slide_type'] ?? 'media' ) === 'page' ) {
		return 'The first slide must be an image or video – it is used as the thumbnail on the timeline.';
	}

	return $valid;
}
