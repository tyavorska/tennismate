<?php

declare(strict_types=1);

namespace LetLanding;

use Timber\PostCollectionInterface;
use Timber\Timber;

const FEATURE_POST_TYPE = 'let_feature';

add_action('init', static function (): void {
    register_post_type(FEATURE_POST_TYPE, [
        'labels' => [
            'name' => __('Features', 'let-landing'),
            'singular_name' => __('Feature', 'let-landing'),
        ],
        // Shown as cards on the front page only, so a feature has no page of its own.
        'public' => false,
        'show_ui' => true,
        'show_in_rest' => true,
        'menu_icon' => 'dashicons-grid-view',
        'supports' => ['title', 'excerpt', 'page-attributes'],
    ]);
});

/** The feature cards, in the order set under "Page attributes". */
function features(): PostCollectionInterface
{
    return Timber::get_posts([
        'post_type' => FEATURE_POST_TYPE,
        'post_status' => 'publish',
        'posts_per_page' => 8,
        'orderby' => ['menu_order' => 'ASC', 'title' => 'ASC'],
        'no_found_rows' => true,
    ]);
}
