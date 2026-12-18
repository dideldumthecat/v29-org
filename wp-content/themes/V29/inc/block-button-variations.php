<?php

// The filter registers the CSS of block style variations (e.g. core/button Outline) as the style
// block-style-variation-styles, which depends on global-styles. Rendering page content before wp_head,
// as the Timber context does, registers it before global-styles exists.
if ( ! is_admin() ) {
    remove_filter( 'render_block_data', 'wp_render_block_style_variation_support_styles', 10 );
}

add_action( 'enqueue_block_editor_assets', function () {
    wp_enqueue_script(
        'v29-block-editor',
        get_template_directory_uri() . '/assets/js/block-editor.js',
        [ 'wp-blocks', 'wp-dom-ready' ],
        substr( md5_file( get_template_directory() . '/assets/js/block-editor.js' ), 0, 8 ),
        true
    );
} );
