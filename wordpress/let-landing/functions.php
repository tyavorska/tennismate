<?php

declare(strict_types=1);

require_once __DIR__ . '/vendor/autoload.php';
require_once __DIR__ . '/inc/hero.php';
require_once __DIR__ . '/inc/features.php';

Timber\Timber::init();

add_action('after_setup_theme', static function (): void {
    add_theme_support('title-tag');
    add_theme_support('html5', ['style', 'script', 'search-form', 'gallery', 'caption']);
});

add_action('wp_enqueue_scripts', static function (): void {
    wp_enqueue_style('let-landing', get_stylesheet_uri(), [], wp_get_theme()->get('Version'));
});

// Timber prints Twig values unescaped by default. Editors type these values, so escape them.
add_filter('timber/twig/environment/options', static function (array $options): array {
    $options['autoescape'] = 'html';
    return $options;
});
