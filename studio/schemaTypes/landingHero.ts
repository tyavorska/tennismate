import { defineArrayMember, defineField, defineType } from 'sanity';

export const heroVersions = [
  { value: 'control', title: 'Hero: control (the original)' },
  { value: 'treatment', title: 'Hero: treatment (the version under test)' },
];

/** The app reads these fields in `src/server/landing-content/heroCopy.ts`. Rename both together. */
export const landingHero = defineType({
  name: 'landingHero',
  title: 'Landing hero',
  type: 'document',
  fields: [
    defineField({
      name: 'variant',
      title: 'Version',
      type: 'string',
      description: 'Which side of the experiment shows this copy.',
      options: { list: heroVersions, layout: 'radio' },
      readOnly: ({ document }) => document?.variant !== undefined,
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'eyebrow',
      title: 'Small label above the headline',
      type: 'string',
      validation: (rule) => rule.required().max(40),
    }),
    defineField({
      name: 'headline',
      title: 'Headline, first part',
      type: 'string',
      validation: (rule) => rule.required().max(24),
    }),
    defineField({
      name: 'accent',
      title: 'Headline, second part',
      type: 'string',
      description: 'Shown in the accent colour.',
      validation: (rule) => rule.required().max(24),
    }),
    defineField({
      name: 'lead',
      title: 'Text under the headline',
      type: 'text',
      rows: 3,
      validation: (rule) => rule.required().max(200),
    }),
    defineField({
      name: 'points',
      title: 'Short points above the sign-up form',
      type: 'array',
      of: [defineArrayMember({ type: 'string' })],
      validation: (rule) => rule.max(4).unique(),
    }),
  ],
  preview: { select: { title: 'headline', subtitle: 'variant' } },
});
