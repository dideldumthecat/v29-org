<?php

add_action( 'acf/input/admin_enqueue_scripts', function () {
    wp_add_inline_script(
        'acf-input',
        "acf.add_filter('wysiwyg_tinymce_settings', function (settings, id, field) {
            if (field.data('key') === 'field_v29_gallery_caption') settings.height = 100;
            return settings;
        });",
        'after'
    );

    // The SCF stylesheet gives every editor iframe a minimum height of 200px; the textarea of the Text tab gets the same height.
    wp_add_inline_style(
        'acf-input',
        '.acf-field[data-key="field_v29_gallery_caption"] .acf-editor-wrap iframe { min-height: 100px; }
        .acf-field[data-key="field_v29_gallery_caption"] .acf-editor-wrap .wp-editor-area { height: 100px; min-height: 100px; }'
    );
} );
