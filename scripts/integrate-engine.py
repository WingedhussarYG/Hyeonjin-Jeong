from pathlib import Path
import re
root=Path(__file__).resolve().parents[1]
p=root/'office/rhwp/assets/index-zNX2Cct6.js'
s=p.read_text()
s=s.replace('jN={disableExternalWebFonts:!1}', 'jN={disableExternalWebFonts:!0}').replace('jN=await dv(),','jN={...await dv(),disableExternalWebFonts:!0},')
# Upstream silently returned without a selected range. Use its selection-aware
# formatter, which also stages insertion formatting at a collapsed caret.
s=s.replace('let n=t.getCharProperties(),r=t.getSelection();if(!r)return;let i=new ST(e.wasm,e.eventBus);', 'let n=t.getCharProperties();let i=new ST(e.wasm,e.eventBus);')
s=s.replace('t.applyCharPropsToRange(r.start,r.end,n)},i.onClose=()=>t.focus(),i.show(n)', 't.applyCharFormat(n)},i.onClose=()=>t.focus(),i.show(n)')
marker='/* LUCID HOST ADAPTER */'
if marker in s:s=s[:s.index(marker)]
s+='''\n/* LUCID HOST ADAPTER */
import {installMemoEngine} from '../../writer/engine-memos.js';
function lucidPlainText(doc){const raw=doc.getTextFileText();try{const value=JSON.parse(raw);return typeof value==='string'?value:raw}catch{return raw}}
window.lucidEngine={
  _input(){return Z},
  async ready(){await $;if(!this.memoRead)installMemoEngine({engine:this,bridge:J,input:Z,Document:Pn,state:()=>SN.getDocumentState()});return J.hasLoadedDocument()},
  async newDocument(){await $;await IP();return this.info()},
  info(){return {name:J.fileName,format:J.getSourceFormat(),pageCount:J.pageCount,dirty:vN.isDirty(),encrypted:J.requiresPasswordForSave,details:J.getDocumentInfo(),warnings:J.borrowDocumentHandle().getValidationWarnings()}},
  text(){return lucidPlainText(J.borrowDocumentHandle())},
  async exportChecked(format,password=''){
    await $;
    if(!['hwp','hwpx'].includes(format))throw Error('지원하지 않는 저장 형식입니다.');
    if(J.requiresPasswordForSave&&!password)throw Error('암호 문서는 저장 암호를 입력해야 합니다.');
    const before=lucidPlainText(J.borrowDocumentHandle()).replace(/\\r\\n?/g,\'\\n\');
    const beforePages=J.pageCount;
    const {HwpxMemos}=await import('../../writer/hwpx-memos.js');
    const beforeMemos=(await HwpxMemos.open(J.exportHwpx())).publicList();
    if(format==='hwp'&&beforeMemos.length)throw Error('메모가 있는 문서는 HWPX로 저장하세요. 현재 HWP 저장 엔진은 메모를 온전히 보존하지 못합니다.');
    const result=password?(format==='hwp'?J.exportHwpWithPasswordAndReport(password):J.exportHwpxWithPasswordAndReport(password)):(format==='hwp'?J.exportHwpWithReport():J.exportHwpxWithReport());
    if(result.contentLoss.losses.length)throw Error('저장 시 '+result.contentLoss.losses.length+'개 항목의 손실이 감지되었습니다. 원본은 유지됩니다. 다른 형식으로 저장하거나 한컴에서 편집하세요.');
    let check;
    try{
      check=password?Pn.openWithPassword(result.bytes,password):new Pn(result.bytes);
      const after=lucidPlainText(check).replace(/\\r\\n?/g,\'\\n\');
      if(before!==after)throw Error('저장 후 다시 읽은 본문이 편집 내용과 다릅니다. 파일 저장을 중단했습니다.');
      const afterMemos=(await HwpxMemos.open(check.exportHwpx())).publicList();
      const signature=items=>JSON.stringify(items.map(m=>[m.text,m.author,m.anchor]));
      if(signature(beforeMemos)!==signature(afterMemos))throw Error('저장 후 메모 내용 또는 연결 본문이 달라져 저장을 중단했습니다.');
      return {bytes:result.bytes,format,check:{commentsBefore:beforeMemos.length,commentsAfter:afterMemos.length,commentsPreserved:true,...{reopened:true,textEqual:true,pagesBefore:beforePages,pagesAfter:check.pageCount(),contentLoss:result.contentLoss.losses}}};
    }finally{check?.free()}
  },
  command(id){if(!FN.get(id))throw Error('지원하지 않는 문서 명령입니다.');return Q.dispatch(id)},
  charProperties(){return Z.getCharProperties()},
  applyChar(props){if(props.fontName){props.fontId=J.findOrCreateFontId(props.fontName);delete props.fontName}Z.applyCharFormat(props);Z.focus()},
  insertText(text){Z.focus();return Z.onPaste({preventDefault(){},clipboardData:{getData:type=>type==='text/plain'?String(text):'',types:['text/plain'],items:[]}})},
  insertImage(bytes,width,height,name='글맵시.png'){Z.enterImagePlacementMode(bytes,'png',width,height,name)},
  async inspect(){await $;return {info:this.info(),fontState:Tn()}},
  subscribe(fn){const off1=Y.on('document-changed',()=>fn('change'));const off2=Y.on('document-swapped',()=>fn('swap'));return ()=>{if(typeof off1==='function')off1();if(typeof off2==='function')off2()}},
  async getState(){await $;return SN.getDocumentState()}
};
'''
p.write_text(s)
p=root/'office/rhwp/index.html';s=p.read_text()
s=re.sub(r'<script[^>]*id="vite-plugin-pwa:register-sw"[^>]*>.*?</script>','',s,flags=re.S)
s=re.sub(r'<link[^>]*rel="manifest"[^>]*>','',s)
s=s.replace('</head>','<link rel="stylesheet" href="/rhwp/lucid-theme.css"></head>') if 'lucid-theme.css' not in s else s
p.write_text(s)
print('Integrated local engine and checked export adapter')
