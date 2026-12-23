import { analyticsConsentStorageKey } from '@/shared/lib';

// Runs before first paint, so the question appears with the page and only for those not yet asked.
export const consentInitScript = `(function(){var c=null;try{c=localStorage.getItem('${analyticsConsentStorageKey}');}catch(e){}if(c!=='granted'&&c!=='denied')document.documentElement.dataset.notice='';})();`;
