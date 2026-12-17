<?php

// The V29 toolbar is the basic one plus the Formats dropdown.
add_filter( 'acf/fields/wysiwyg/toolbars', function ( $toolbars ) {
    $toolbars['V29'] = [ 1 => array_merge( $toolbars['Basic'][1], [ 'styleselect' ] ) ];

    return $toolbars;
} );

add_filter( 'tiny_mce_before_init', function ( $settings ) {
    $settings['style_formats_merge'] = false;
    $settings['style_formats']       = wp_json_encode( [
        [ 'title' => 'Button', 'selector' => 'a', 'classes' => 'v29-button' ],
    ] );
    $settings['content_style']       = ( $settings['content_style'] ?? '' ) . 'a.v29-button { display: inline-block; padding: 0.2em 0.6em; border: 1.5px solid currentColor; text-decoration: none; font-weight: 700; }';

    return $settings;
} );
