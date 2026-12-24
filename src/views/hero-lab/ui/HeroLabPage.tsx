import { listCities } from '@/server/cities';
import { getHeroCopy } from '@/server/landing-content';
import { InlineScript } from '@/shared/ui';
import { HeroCopy, LandingSections } from '@/widgets/landing-sections';
import { hideTimeoutMs, type HeroLabMode } from '../model/heroLab';
import { ClientSideHero } from './ClientSideHero';

// What an anti-flicker snippet does: hide the page at once, and show it anyway if the tool is slow.
const hideScript = `(function(s){s.opacity='0';setTimeout(function(){s.opacity='';},${hideTimeoutMs});})(document.documentElement.style);`;

type HeroLabPageProps = {
  mode: HeroLabMode;
};

/** The landing page with the variant applied in the browser. Used only to measure the cost. */
export async function HeroLabPage({ mode }: HeroLabPageProps) {
  const [control, treatment] = await Promise.all([
    getHeroCopy('control'),
    getHeroCopy('treatment'),
  ]);
  return (
    <>
      {mode === 'hide' && <InlineScript html={hideScript} />}
      <LandingSections
        heroCopy={
          <ClientSideHero
            versions={{
              control: <HeroCopy copy={control} />,
              treatment: <HeroCopy copy={treatment} />,
            }}
          />
        }
        cities={listCities()}
      />
    </>
  );
}
