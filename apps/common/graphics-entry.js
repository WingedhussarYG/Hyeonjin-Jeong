// Entry for Pixel, Vector and Press in both editions.
// Desktop: the preload provides lucidStudio and the launcher injects the Library bridge.
// Browser: load the Studio host first, then the editor, then the browser Library bridge.
const program = location.protocol === 'lucid:' ? location.hostname : location.pathname.match(/\/studio\/([^/]+)\//)?.[1];
document.documentElement.dataset.studioProgram = program;
const inBrowser = !window.lucidDesktop;
if (inBrowser && !window.lucidStudio) await import('./host.js');

// The editor is a classic script; its PDF and font modules resolve beside it.
const script = document.createElement('script');
script.src = new URL('./editor.js', document.baseURI).href;
try {
  await new Promise((resolve, reject) => {
    script.onload = resolve;
    script.onerror = () => reject(new Error('Could not load the Lucid ' + program + ' editor.'));
    document.body.append(script);
  });
  if (inBrowser) {
    const style = document.createElement('link');
    style.rel = 'stylesheet';
    style.href = new URL('./graphics-bridge.css', import.meta.url).href;
    document.head.append(style);
    await import('./graphics-bridge.js');
  }
  document.documentElement.dataset.studioEditorReady = 'true';
  window.dispatchEvent(new Event('lucid-studio-editor-ready'));
} catch (error) {
  const message = document.createElement('p');
  message.setAttribute('role', 'alert');
  message.textContent = error.message;
  document.body.append(message);
  console.error(error);
}
