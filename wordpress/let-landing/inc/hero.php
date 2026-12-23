<?php

declare(strict_types=1);

namespace LetLanding;

use WP_Customize_Manager;

/**
 * The hero fields an editor can change under Appearance → Customize → Landing hero.
 * The defaults match `defaultHeroCopy.treatment` in the Next.js app.
 */
const HERO_FIELDS = [
    'eyebrow' => ['label' => 'Small label above the headline', 'type' => 'text', 'default' => 'Tennis community · Free to join'],
    'headline' => ['label' => 'Headline, first part', 'type' => 'text', 'default' => 'Find a partner'],
    'accent' => ['label' => 'Headline, second part', 'type' => 'text', 'default' => 'at your level.'],
    'lead' => ['label' => 'Text under the headline', 'type' => 'textarea', 'default' => 'Message a player in your city or join an open game, then agree the court and time in chat.'],
    'points' => ['label' => 'Short points, one per line', 'type' => 'textarea', 'default' => "Filter players by level and district\nSee the open games in your city, day by day\nFree, with nothing to install"],
    'cta_label' => ['label' => 'Button text', 'type' => 'text', 'default' => 'Create your free account'],
    'cta_url' => ['label' => 'Button link', 'type' => 'url', 'default' => 'http://localhost:3000/sign-up'],
];

const HERO_SANITIZERS = [
    'text' => 'sanitize_text_field',
    'textarea' => 'sanitize_textarea_field',
    'url' => 'esc_url_raw',
];

function hero_field(string $name): string
{
    return (string) get_theme_mod("let_hero_{$name}", HERO_FIELDS[$name]['default']);
}

/** @return array<string, string|list<string>> */
function hero_content(): array
{
    $hero = [];
    foreach (array_keys(HERO_FIELDS) as $name) {
        $hero[$name] = hero_field($name);
    }
    $lines = preg_split('/\R/', $hero['points']) ?: [];
    $hero['points'] = array_values(array_filter(array_map('trim', $lines)));
    return $hero;
}

add_action('customize_register', static function (WP_Customize_Manager $customizer): void {
    $customizer->add_section('let_hero', ['title' => __('Landing hero', 'let-landing')]);
    foreach (HERO_FIELDS as $name => $field) {
        $id = "let_hero_{$name}";
        $customizer->add_setting($id, [
            'default' => $field['default'],
            'sanitize_callback' => HERO_SANITIZERS[$field['type']],
        ]);
        $customizer->add_control($id, [
            'section' => 'let_hero',
            'label' => $field['label'],
            'type' => $field['type'],
        ]);
    }
});
