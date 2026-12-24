// Sanity exposes only variables that start with SANITY_STUDIO_ to the studio. Neither is a secret.
export const projectId = process.env.SANITY_STUDIO_PROJECT_ID ?? 'missing-project-id';
export const dataset = process.env.SANITY_STUDIO_DATASET ?? 'production';
