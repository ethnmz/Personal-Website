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

  // pages show a small copy of each image (made by `npm run small-images`) and only load the original when someone
  // clicks to enlarge it. an image without an up to date copy just uses the original
  function smallCopy(src) {
    var list = 'src/_data/small.json', copy = existsSync(list) && JSON.parse(readFileSync(list))[src];
    if (!copy || !existsSync('.' + copy.small)) return null;
    return createHash('sha256').update(readFileSync('.' + src)).digest('hex').startsWith(copy.hash) ? copy : null;
  }
  eleventyConfig.addFilter('smallCopy', smallCopy);
  eleventyConfig.addFilter('picture', function (src) {
    var copy = smallCopy(src);
    if (!copy) return 'src="' + src + '"';
    // data-scale is how big the copy is next to the original, so the enlarged view can show it at the original's size
    return 'src="' + copy.small + '" data-full="' + src + '" data-scale="' + (copy.width / copy.full).toFixed(4) + '"';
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
