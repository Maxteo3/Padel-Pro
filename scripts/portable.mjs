import { readdir, readFile, writeFile } from 'node:fs/promises';

const assets = await readdir('dist/assets');
async function bundle(ext) {
  const files = assets.filter((f) => f.endsWith(ext));
  if (files.length !== 1) throw new Error('Se esperaba un único archivo ' + ext);
  return readFile('dist/assets/' + files[0], 'utf8');
}

const js = await bundle('.js');
const css = await bundle('.css');
const html = (await readFile('dist/index.html', 'utf8'))
  .replace(/<script type="module"[^>]*><\/script>/, () => '<script type="module">' + js.replaceAll('</script', '<\\/script') + '</script>')
  .replace(/<link rel="stylesheet"[^>]+>/, () => '<style>' + css + '</style>');
await writeFile('Padel-Pro.html', html);
