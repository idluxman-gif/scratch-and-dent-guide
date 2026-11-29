import { SITE_DOMAIN } from '@/lib/mail';
import { getStorePath } from '@/data/stores';

/** HTML a shop pastes on its own website (growth plan G13). Plain followed link on purpose. */
export function badgeHtml(store) {
  const url = `${SITE_DOMAIN}${getStorePath(store)}`;
  return `<a href="${url}" target="_blank" rel="noopener" title="${store.n.replace(/"/g, '&quot;')} on Scratch &amp; Dent Guide"><img src="${SITE_DOMAIN}/badge-listed.svg" alt="Listed on Scratch &amp; Dent Guide" width="200" height="60" style="border:0"></a>`;
}
