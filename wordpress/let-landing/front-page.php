<?php

declare(strict_types=1);

use Timber\Timber;

$context = Timber::context();
$context['hero'] = LetLanding\hero_content();
$context['features'] = LetLanding\features();

Timber::render('front-page.twig', $context);
