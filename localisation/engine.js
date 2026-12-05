/* Install the selected LibreOffice 24.2 message and registry files before UNO starts. */
window.loadLucidEngineLocale = async function(module, base) {
  await window.LucidLocale.ready;
  const id=window.LucidLocale.current;
  const r=await fetch(new URL(id.toLowerCase()+'.json.gz',base));
  if(!r.ok)throw Error('Could not load the Office language pack.');
  const files=await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json();
  const language=id.replace('-','_');
  module.arguments=[...(module.arguments||[]),'--language='+id];
  return () => {
    ENV.LANG=language+'.UTF-8';ENV.LC_ALL=ENV.LANG;ENV.LANGUAGE=language;
    for(const [name,content] of Object.entries(files)){
      FS.mkdirTree(name.slice(0,name.lastIndexOf('/')));
      FS.writeFile(name,Uint8Array.from(atob(content),c=>c.charCodeAt(0)));
    }
  };
};
