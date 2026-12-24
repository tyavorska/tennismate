import { defineConfig } from 'sanity';
import { structureTool } from 'sanity/structure';
import { dataset, projectId } from './project';
import { heroVersions, landingHero } from './schemaTypes/landingHero';

export default defineConfig({
  name: 'default',
  title: 'Let.',
  projectId,
  dataset,
  schema: { types: [landingHero] },
  plugins: [
    structureTool({
      // One fixed document per version, so an editor cannot create a second "control" by accident.
      structure: (S) =>
        S.list()
          .title('Landing page')
          .items(
            heroVersions.map(({ value, title }) =>
              S.listItem()
                .id(value)
                .title(title)
                .child(
                  S.document()
                    .schemaType(landingHero.name)
                    .documentId(`landingHero-${value}`)
                    .title(title),
                ),
            ),
          ),
    }),
  ],
});
