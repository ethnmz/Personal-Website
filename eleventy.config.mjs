// ethnmz.com: pages live in src/, shared pieces in src/_includes, build output in _site/
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';

export default function (eleventyConfig) {
  // only these get copied into the site, so local-only folders (unblurred screenshots, raw media) never ship
  eleventyConfig.addPassthroughCopy({
    assets: 'assets',
    media: 'media',
    CNAME: 'CNAME',
    'playlist.json': 'playlist.json',
    'src/colorstack/index.html': 'colorstack/index.html',
    'src/open-source/index.html': 'open-source/index.html'
  });

  // marks the sidebar link for the page you're on (a section link also covers its subpages)
  eleventyConfig.addFilter('navCurrent', function (href, url) {
    var current = href === url || (href !== '/' && url.indexOf(href) === 0);
    return current ? ' aria-current="page"' : '';
  });

  // phones get a small copy of an image (made by `npm run phone-images`), everyone else keeps the original.
  // `shown` is how many css pixels wide it is on a phone. an image without an up to date copy is left alone
  function smallCopy(src) {
    var list = 'src/_data/small.json', copy = existsSync(list) && JSON.parse(readFileSync(list))[src];
    if (!copy || !existsSync('.' + copy.small)) return null;
    return createHash('sha256').update(readFileSync('.' + src)).digest('hex').startsWith(copy.hash) ? copy : null;
  }
  eleventyConfig.addFilter('smallCopy', smallCopy);
  eleventyConfig.addFilter('forPhones', function (src, shown) {
    var copy = smallCopy(src);
    if (!copy) return '';
    var full = Math.max(copy.full, copy.width + 1); // the original has to count as bigger, or a computer might pick the copy
    return ' srcset="' + copy.small + ' ' + copy.width + 'w, ' + src + ' ' + full + 'w" sizes="(max-width: 700px) ' + Math.min(shown, Math.floor(copy.width / 4)) + 'px, 4000px"'; // even the sharpest phone takes the copy
  });

  // tags each stylesheet and script link with a hash of its contents (site.css?v=1a2b3c4d), so after a deploy
  // a browser can't pair the new page with styles it saved from the old one
  eleventyConfig.addTransform('versionAssets', function (content) {
    if (!(this.page.outputPath || '').endsWith('.html')) return content;
    return content.replace(/((?:href|src)=")\/(assets\/[\w.-]+\.(?:css|js))"/g, function (all, attr, file) {
      return attr + '/' + file + '?v=' + createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 8) + '"';
    });
  });

  return {
    dir: { input: 'src', output: '_site' },
    templateFormats: ['njk'],
    htmlTemplateEngine: 'njk'
  };
}
