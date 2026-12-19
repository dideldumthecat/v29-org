<?php

$context = Timber::context();
$context['body_class'] = implode(' ', get_body_class());
$context['rows'] = v29_get_timeline_rows();
$context['background_urls'] = v29_get_background_urls();
$context['columns'] = v29_get_timeline_columns();
$context['year_headers'] = v29_get_year_headers( $context['columns'] );
$context['about_content'] = v29_get_page_content( 'about' );
$context['impressum_content'] = v29_get_page_content( 'legal' );
$context['deep_link'] = get_query_var( 'v29_deep_link' ) ?: [];

Timber::render('index.twig', $context);
