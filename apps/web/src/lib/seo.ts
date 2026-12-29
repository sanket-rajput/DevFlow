export interface RouteSeoMeta {
  title: string;
  description: string;
  canonicalPath: string;
  robots?: string;
}

const SITE_ORIGIN = 'https://devflow.project7.me';

function upsertMeta(name: string, content: string, attr: 'name' | 'property' = 'name') {
  let el = document.querySelector<HTMLMetaElement>(`meta[${attr}="${name}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, name);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

export function updateRouteSeo(meta: RouteSeoMeta) {
  const canonicalUrl = `${SITE_ORIGIN}${meta.canonicalPath}`;
  document.title = meta.title;
  upsertMeta('description', meta.description, 'name');
  upsertMeta('robots', meta.robots ?? 'index, follow, max-image-preview:large', 'name');
  upsertMeta('og:title', meta.title, 'property');
  upsertMeta('og:description', meta.description, 'property');
  upsertMeta('og:url', canonicalUrl, 'property');

  let link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', canonicalUrl);
}
