// Packs the build into one HTML file that opens by double-click, no server needed.
import { readFileSync as r, writeFileSync, readdirSync } from 'node:fs';
const f = readdirSync('docs/assets'), get = e => f.find(x => x.endsWith(e)); let css = r('docs/assets/' + get('.css'), 'utf8');
css = css.replace(/url\(([^)]*\.woff2)\)/g, () => `url(data:font/woff2;base64,${r('docs/assets/' + get('.woff2')).toString('base64')})`);
const js = r('docs/assets/' + get('.js'), 'utf8').replace(/<\/script/g, '<\\/script');
let h = r('docs/index.html', 'utf8').replace(/<script type="module"[^>]*><\/script>/, '').replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${css}</style>`).replace('</body>', () => `<script type="module">${js}</script></body>`);
writeFileSync('true-vertical-depth.html', h); console.log((h.length / 1024 | 0) + ' kB');
