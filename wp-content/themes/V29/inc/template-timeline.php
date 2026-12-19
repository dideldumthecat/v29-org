<?php

function v29_get_month_view_until() {
    return max( (int) current_time( 'Y' ), (int) get_field( 'v29_month_view_until', 'option' ) );
}

function v29_get_background_urls() {
    $urls = [];
    foreach ( (array) get_field( 'v29_backgrounds', 'option' ) as $attachment_id ) {
        $url = wp_get_attachment_image_url( (int) $attachment_id, 'medium_large' );
        if ( $url ) {
            $urls[] = $url;
        }
    }

    return $urls ?: [ '/wp-content/themes/V29/assets/images/bg_a.webp' ];
}

function v29_get_timeline_columns() {
    $bounds = v29_get_timeline_bounds();
    if ( ! $bounds ) {
        return [];
    }

    $month_view_until = v29_get_month_view_until();
    $last_year        = max( $bounds['end_year'], $month_view_until );

    $columns = [];

    for ( $year = $bounds['start_year']; $year <= $last_year; $year++ ) {
        if ( $year <= $month_view_until ) {
            $from = ( $year === $bounds['start_year'] ) ? $bounds['start_month'] : 1;
            for ( $month = $from; $month <= 12; $month++ ) {
                $columns[] = [ 'col_type' => 'month', 'year' => $year, 'month' => $month ];
            }
        } else {
            $columns[] = [ 'col_type' => 'year', 'year' => $year, 'month' => null ];
        }
    }

    return $columns;
}

function v29_get_timeline_js_config() {
    $columns = v29_get_timeline_columns();
    if ( ! $columns ) {
        return null;
    }

    $months_per_year = [];
    foreach ( $columns as $col ) {
        $months_per_year[ $col['year'] ] = ( $months_per_year[ $col['year'] ] ?? 0 ) + 1;
    }

    return [
        'startYear'     => $columns[0]['year'],   // = bounds start_year
        'deepLink'      => get_query_var( 'v29_deep_link' ) ?: null,   // { type: 'item', slug } or { type: 'legal', name }, set by inc/deep-links.php
        'monthsPerYear' => $months_per_year,       // past/present year → month count; future year → 1
        'photoSwipeVersion' => substr( md5_file( get_template_directory() . '/assets/vendor/photoswipe/photoswipe.esm.min.js' ), 0, 8 ),
    ];
}

function v29_get_timeline_bounds() {
    $earliest_start = v29_edge_date( 'start_date', 'ASC' );
    if ( ! $earliest_start ) {
        return null;
    }

    $latest = max( v29_edge_date( 'start_date', 'DESC' ), v29_edge_date( 'end_date', 'DESC' ) );

    return [
        'start_year'  => (int) substr( $earliest_start, 0, 4 ),
        'start_month' => (int) substr( $earliest_start, 5, 2 ),
        'end_year'    => (int) substr( $latest, 0, 4 ),
    ];
}

function v29_edge_date( $meta_key, $order ) {
    $ids = get_posts( [
        'post_type'      => 'v29_timeline_item',
        'posts_per_page' => 1,
        'meta_key'       => $meta_key,
        'orderby'        => 'meta_value',
        'order'          => $order,
        'fields'         => 'ids',
        'no_found_rows'  => true,
    ] );

    return $ids ? get_field( $meta_key, $ids[0] ) : null;
}

function v29_get_year_headers( $columns ) {
    $headers = [];
    foreach ( $columns as $i => $col ) {
        $year = $col['year'];
        if ( ! isset( $headers[ $year ] ) ) {
            $headers[ $year ] = [ 'year' => $year, 'col_start' => $i + 2, 'span' => 0 ];
        }
        $headers[ $year ]['span']++;
    }
    return array_values( $headers );
}

function v29_build_column_map( $columns ) {
    $map = [];
    foreach ( $columns as $i => $col ) {
        $key = $col['col_type'] === 'month'
            ? sprintf( '%04d-%02d', $col['year'], $col['month'] )
            : sprintf( '%04d', $col['year'] );
        $map[ $key ] = $i + 2;
    }
    return $map;
}

function v29_date_to_column( $date, $col_map ) {
    if ( ! $date ) {
        return null;
    }
    return $col_map[ substr( $date, 0, 7 ) ]   // monthly year: 'YYYY-MM'
        ?? $col_map[ substr( $date, 0, 4 ) ]    // compressed year: 'YYYY'
        ?? null;
}

function v29_is_external_url( string $url ): bool {
    if ( ! preg_match( '#^https?://#i', $url ) ) {
        return false;
    }

    $bare_host = fn( $address ) => preg_replace( '/^www\./', '', strtolower( (string) wp_parse_url( $address, PHP_URL_HOST ) ) );

    return $bare_host( $url ) !== $bare_host( home_url() );
}

function v29_force_link_targets( string $html ): string {
    $processor = new WP_HTML_Tag_Processor( $html );

    while ( $processor->next_tag( 'a' ) ) {
        $external = v29_is_external_url( (string) $processor->get_attribute( 'href' ) );
        $tokens   = array_diff(
            preg_split( '/\s+/', strtolower( (string) $processor->get_attribute( 'rel' ) ), -1, PREG_SPLIT_NO_EMPTY ),
            [ 'noopener', 'noreferrer' ]
        );

        if ( $external ) {
            $tokens[] = 'noopener';
            $processor->set_attribute( 'target', '_blank' );
        } else {
            $processor->remove_attribute( 'target' );
        }

        if ( $tokens ) {
            $processor->set_attribute( 'rel', implode( ' ', $tokens ) );
        } else {
            $processor->remove_attribute( 'rel' );
        }
    }

    return $processor->get_updated_html();
}

function v29_build_text_item( $post_id, $col_map ) {
    $start = get_field( 'start_date', $post_id );
    $end   = get_field( 'end_date', $post_id ) ?: null;

    $start_year = (int) substr( $start, 0, 4 );
    $is_period  = $end !== null || $start_year > v29_get_month_view_until();
    $link       = get_field( 'link', $post_id ) ?: null;

    return [
        'item_type'     => 'text',
        'body'          => v29_force_link_targets( wp_kses_post( get_field( 'body', $post_id ) ) ),
        'link'          => $link,
        'link_external' => $link && v29_is_external_url( $link['url'] ?? '' ),
        'col_start'     => v29_date_to_column( $start, $col_map ) ?: 2,
        'col_end'       => $end ? v29_date_to_column( $end, $col_map ) : null,
        'is_period'     => $is_period,
    ];
}

function v29_build_media_item( $post_id, $col_map ) {
    $start   = get_field( 'start_date', $post_id );
    $end     = get_field( 'end_date', $post_id ) ?: null;
    $gallery = get_field( 'gallery', $post_id ) ?: [];

    $media    = [];
    $thumb_id = 0;
    foreach ( $gallery as $entry ) {
        if ( ( $entry['slide_type'] ?? 'media' ) === 'page' ) {
            $page_id = (int) ( $entry['page'] ?? 0 );
            $html    = trim( v29_get_page_content_by_id( $page_id ) );
            if ( $html !== '' ) {
                $media[] = [ 'format' => 'page', 'html' => $html, 'title' => get_post_field( 'post_title', $page_id, 'raw' ) ];
            }
            continue;
        }

        $file = $entry['file'] ?? null;
        if ( empty( $file['url'] ) ) {
            continue;
        }
        $thumb_id = $thumb_id ?: (int) ( $file['ID'] ?? 0 );
        $mime     = $file['mime_type'] ?? '';
        $meta     = wp_get_attachment_metadata( (int) ( $file['ID'] ?? 0 ) ) ?: [];
        $slide    = [
            'format'  => ( strpos( $mime, 'video/' ) === 0 ) ? 'video' : 'image',
            'src'     => $file['url'],
            'caption' => v29_force_link_targets( wp_kses_post( $entry['caption'] ?? '' ) ),
            // script.js reads media.white to toggle the .white-image class — not emitted here yet.
        ];

        // script.js sizes the slide from these before the file has loaded.
        $width  = (int) ( $meta['width'] ?? $file['width'] ?? 0 );
        $height = (int) ( $meta['height'] ?? $file['height'] ?? 0 );
        if ( $width > 0 && $height > 0 ) {
            $slide['width']  = $width;
            $slide['height'] = $height;
        }

        $media[] = $slide;
    }

    $thumbs = array_filter( $media, fn( $slide ) => $slide['format'] !== 'page' );
    $thumb  = reset( $thumbs ) ?: null;   // first non-page slide is the thumbnail

    if ( $thumb && $thumb['format'] === 'image' && $thumb_id ) {
        $thumb['src']    = wp_get_attachment_image_url( $thumb_id, 'medium_large' ) ?: $thumb['src'];
        $thumb['srcset'] = wp_get_attachment_image_srcset( $thumb_id, 'medium_large' ) ?: '';
    } elseif ( $thumb ) {
        $thumb['src'] .= '#t=0.1';   // shows the first frame while only the metadata is loaded
    }

    return [
        'item_type'  => 'media',
        'slug'       => rawurldecode( get_post_field( 'post_name', $post_id ) ),
        'title'      => get_the_title( $post_id ),
        'thumb'      => $thumb,
        'media_json' => wp_json_encode( $media, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE ),
        'col_start'  => v29_date_to_column( $start, $col_map ) ?: 2,
        'col_end'    => $end ? v29_date_to_column( $end, $col_map ) : null,
    ];
}

function v29_apply_spans( $items, $last_col ) {
    $count = count( $items );
    foreach ( $items as $i => &$item ) {
        if ( $item['col_end'] ) {
            $span = $item['col_end'] - $item['col_start'] + 1;          // explicit range (start + end date)
        } elseif ( ( $item['item_type'] ?? 'text' ) === 'media' ) {
            $span = 1;                                                   // media without an end date = single point
        } elseif ( $i + 1 < $count ) {
            $span = $items[ $i + 1 ]['col_start'] - $item['col_start']; // text fills to the next item
        } else {
            $span = $last_col - $item['col_start'] + 1;                 // text fills to the end
        }
        $item['span'] = max( 1, $span );
    }
    unset( $item );
    return $items;
}

// The html of a published or private page; a page in any other status gives ''.
function v29_get_embedded_page_html( $page ) {
    return $page && in_array( $page->post_status, [ 'publish', 'private' ], true ) ? v29_force_link_targets( apply_filters( 'the_content', $page->post_content ) ) : '';
}

function v29_get_page_content_by_id( $page_id ) {
    return v29_get_embedded_page_html( $page_id ? get_post( $page_id ) : null );
}

function v29_get_page_content( $slug ) {
    return v29_get_embedded_page_html( get_page_by_path( $slug ) );
}

function v29_get_timeline_rows() {
    $columns  = v29_get_timeline_columns();
    $col_map  = v29_build_column_map( $columns );
    $last_col = count( $columns ) + 1;

    $terms = get_terms( [ 'taxonomy' => 'v29_row', 'hide_empty' => false ] );
    if ( is_wp_error( $terms ) ) {
        return [];
    }
    usort( $terms, function ( $a, $b ) {
        return (int) get_term_meta( $a->term_id, 'row_order', true )
             <=> (int) get_term_meta( $b->term_id, 'row_order', true );
    } );

    $items = new WP_Query( [
        'post_type'      => 'v29_timeline_item',
        'posts_per_page' => -1,
        'meta_key'       => 'start_date',
        'orderby'        => 'meta_value',
        'order'          => 'ASC',
        'no_found_rows'  => true,
    ] );

    $by_row = [];
    foreach ( $items->posts as $post ) {
        $term_ids = wp_get_post_terms( $post->ID, 'v29_row', [ 'fields' => 'ids' ] );
        if ( ! $term_ids ) {
            continue;
        }

        $by_row[ $term_ids[0] ][] = ( get_field( 'item_type', $post->ID ) === 'media' )
            ? v29_build_media_item( $post->ID, $col_map )
            : v29_build_text_item( $post->ID, $col_map );
    }

    $rows = [];
    foreach ( $terms as $i => $term ) {
        $rows[] = [
            'title'    => $term->name,
            'grid_row' => $i + 1,
            'items'    => v29_apply_spans( $by_row[ $term->term_id ] ?? [], $last_col ),
        ];
    }
    return $rows;
}