'use strict';
// Only used by the single-file preview: shows the page named in the address.
{
  const pages = [...document.querySelectorAll('.page')];
  const go = () => {
    const target = document.getElementById(location.hash.slice(1)) || pages[0];
    const page = target.closest('.page'), changed = page.hidden;
    for (const p of pages) p.hidden = p !== page;
    document.documentElement.lang = page.lang;
    document.title = page.dataset.title;
    if (target !== page) target.scrollIntoView({ behavior: changed ? 'instant' : 'smooth' });
    else if (changed) scrollTo({ top: 0, behavior: 'instant' });
  };
  addEventListener('hashchange', go);
  if (location.hash) go();
}
