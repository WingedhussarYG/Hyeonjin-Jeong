'use strict';
// ZetaJS runs in LibreOffice's worker. Macros and external updates stay disabled.
let z,css,desktop,model,context,listener,releaseInterceptor,phase,documentEpoch=0,changeVersion=0,selectionListener,memoCapture,officeMemos,officeFeatures,memoOverlay,measuringMemos=false;const logic=globalThis.LucidOfficeLogic;
const formats={
 writer:{odt:'writer8',docx:'Office Open XML Text',doc:'MS Word 97',rtf:'Rich Text Format',txt:'Text (encoded)',html:'HTML (StarWriter)',fodt:'OpenDocument Text Flat XML',epub:'EPUB',pdf:'writer_pdf_Export'},
 calc:{ods:'calc8',xlsx:'Calc MS Excel 2007 XML',xls:'MS Excel 97',csv:'Text - txt - csv (StarCalc)',fods:'OpenDocument Spreadsheet Flat XML',html:'HTML (StarCalc)',pdf:'calc_pdf_Export'},
 impress:{odp:'impress8',pptx:'Impress MS PowerPoint 2007 XML',ppt:'MS PowerPoint 97',fodp:'OpenDocument Presentation Flat XML',pdf:'impress_pdf_Export'}
};
const prop=(Name,Value)=>new css.beans.PropertyValue({Name,Value});
const typed=(type,value)=>new z.Any(z.type[type],value);
function kindOf(m=model){if(m.supportsService('com.sun.star.sheet.SpreadsheetDocument'))return 'calc';if(m.supportsService('com.sun.star.presentation.PresentationDocument')||m.supportsService('com.sun.star.drawing.DrawingDocument'))return 'impress';if(m.supportsService('com.sun.star.text.TextDocument'))return 'writer';throw Error('이 문서 엔진이 지원하지 않는 형식입니다.')}
function textOfShape(shape){let text='';try{text=shape.getString()}catch{}try{for(let i=0;i<shape.getCount();i++)text+='\n'+textOfShape(shape.getByIndex(i))}catch{}return text}
function metadata(m=model){try{const p=m.getDocumentProperties();return {Title:p.Title||'',Author:p.Author||'',Subject:p.Subject||'',Description:p.Description||'',Keywords:p.Keywords||[],Generator:p.Generator||''}}catch{return {}}}
function annotationFields(m=model){if(kindOf(m)!=='writer')throw Error('Writer 문서에서 사용할 수 있습니다.');const en=m.getTextFields().createEnumeration(),fields=[];while(en.hasMoreElements()){const f=en.nextElement();if(f.supportsService('com.sun.star.text.TextField.Annotation'))fields.push(f)}return fields}
function memoName(field){try{return field.getPropertyValue('Name')||''}catch{return ''}}
function annotations(m=model){return annotationFields(m).map((f,index)=>{let date='',anchor='';try{const d=f.getPropertyValue('DateTimeValue');date=[d.Year,d.Month,d.Day].join('-')+' '+[d.Hours,d.Minutes].join(':')}catch{}try{anchor=f.getAnchor().getString()}catch{}const name=memoName(f);return {id:documentEpoch+':'+(name?'n:'+encodeURIComponent(name):'i:'+changeVersion+':'+index),text:f.getPropertyValue('TextRange').getString()||f.getPropertyValue('Content')||'',author:f.getPropertyValue('Author')||'',date,anchor}})}
function memoState(){return {epoch:documentEpoch,version:changeVersion}}
function assertMemoState(s){if(!s||s.epoch!==documentEpoch||s.version!==changeVersion)throw Error('문서가 바뀌었습니다. 메모 목록을 새로 열어 적용하세요.')}
function setMemoText(field,text){field.setPropertyValue('Content',text);const range=field.getPropertyValue('TextRange');range.setString('');const cursor=range.createTextCursor();for(const [i,line] of text.replace(/\r\n?/g,'\n').split('\n').entries()){if(i)range.insertControlCharacter(cursor,css.text.ControlCharacter.PARAGRAPH_BREAK,false);range.insertString(cursor,line,false);cursor.gotoEnd(false)}}
function memoUndo(label,fn){const undo=model.getUndoManager(),before=undo.getAllUndoActionTitles().length;undo.enterUndoContext(label);let result,error;try{result=fn()}catch(e){error=e}finally{undo.leaveUndoContext()}if(error){if(undo.getAllUndoActionTitles().length>before&&undo.getCurrentUndoActionTitle()===label)undo.undo();throw error}return result}
function makeMemo(values,anchor,date,name){const field=model.createInstance('com.sun.star.text.TextField.Annotation');field.setPropertyValue('Name',name||'LucidMemo-'+documentEpoch+'-'+Date.now()+'-'+Math.floor(Math.random()*1000000));field.setPropertyValue('Author',values.author);if(date)field.setPropertyValue('DateTimeValue',date);setMemoText(field,values.text);field.attach(anchor);return field}
function memoValues(v){if(!v||typeof v.text!=='string'||!v.text.trim()||v.text.length>10000||typeof v.author!=='string'||v.author.length>100)throw Error('메모 내용과 작성자를 확인하세요.');return v}
function memoField(id){const [epoch,type,key,index]=String(id).split(':'),list=annotationFields();let field;if(Number(epoch)===documentEpoch){if(type==='n'){const matches=list.filter(f=>memoName(f)===decodeURIComponent(key));if(matches.length===1)field=matches[0]}else if(type==='i'&&Number(key)===changeVersion&&/^\d+$/.test(index))field=list[Number(index)]}if(!field)throw Error('메모가 바뀌었거나 더 이상 존재하지 않습니다. 목록을 다시 여세요.');return field}
function stats(m=model,detail=false){
 if(!m)return {kind:'writer',text:'',pages:0};const kind=kindOf(m),out={kind,modified:m.isModified(),metadata:metadata(m),text:''};
 if(kind==='writer'){
  out.footnoteTexts=[];out.endnoteTexts=[];out.pages=0;try{for(const [notes,target] of [[m.getFootnotes(),out.footnoteTexts],[m.getEndnotes(),out.endnoteTexts]])for(let i=0;i<notes.getCount();i++)target.push(notes.getByIndex(i).getString())}catch{}try{out.pages=Number(m.getCurrentController().PageCount)||0}catch{}
  Object.assign(out,{text:m.getText().getString(),footnotes:out.footnoteTexts.length,endnotes:out.endnoteTexts.length,comments:annotations(m)});
 }else if(kind==='calc'){
  const sheets=m.getSheets();out.sheets=[];let budget=100000;
  for(let i=0;i<sheets.getCount();i++){const s=sheets.getByIndex(i),c=s.createCursor();c.gotoEndOfUsedArea(false);const a=c.getRangeAddress(),rows=a.EndRow+1,columns=a.EndColumn+1;const entry={name:s.getName(),rows,columns,protected:s.isProtected()};
   if(detail){const count=Math.min(rows,Math.floor(budget/Math.max(1,Math.min(columns,256)))),cols=Math.min(columns,256);entry.sampled=count<rows||cols<columns;entry.values=count?s.getCellRangeByPosition(0,0,cols-1,count-1).getDataArray():[];entry.formulas=count?s.getCellRangeByPosition(0,0,cols-1,count-1).getFormulaArray():[];budget-=count*cols;out.text+=entry.name+'\n'+entry.values.map(row=>row.join('\t')).join('\n')+'\n';}out.sheets.push(entry);
  }
 }else{
  const pages=m.getDrawPages();out.pages=pages.getCount();out.slides=[];
  for(let i=0;i<out.pages;i++){const p=pages.getByIndex(i),texts=[];for(let j=0;j<p.getCount();j++){const t=textOfShape(p.getByIndex(j));if(t)texts.push(t)}let notes='';try{const np=p.getNotesPage();for(let j=0;j<np.getCount();j++){const ns=np.getByIndex(j);if(ns.getShapeType()==='com.sun.star.presentation.NotesShape')notes=ns.getString()}}catch{}out.slides.push({name:p.getName(),objects:p.getCount(),text:texts.join('\n'),notes});}out.text=out.slides.map(s=>s.text).join('\n');
 }
 if(kind!=='writer')out.comments=officeMemos.list(m);return out;
}
function intercept(frame){let master,slave;const actions={'.uno:Save':'save','.uno:SaveAs':'save','.uno:SaveACopy':'save','.uno:ExportDirectToPDF':'save','.uno:Open':'open','.uno:NewDoc':'new'};
 const action=z.unoObject(['com.sun.star.frame.XDispatch'],{dispatch(url){z.mainPort.postMessage({cmd:actions[url.Complete]||'save'})},addStatusListener(l,url){l.statusChanged(new css.frame.FeatureStateEvent({Source:action,FeatureURL:url,IsEnabled:true,Requery:false,State:null}))},removeStatusListener(){}});
 const interceptor=z.unoObject(['com.sun.star.frame.XDispatchProviderInterceptor'],{queryDispatch(url,target,flags){return actions[url.Complete]?action:slave?.queryDispatch(url,target,flags)||null},queryDispatches(requests){return requests.map(r=>actions[r.FeatureURL.Complete]?action:slave?.queryDispatch(r.FeatureURL,r.FrameName,r.SearchFlags)||null)},getMasterDispatchProvider(){return master},setMasterDispatchProvider(p){master=p},getSlaveDispatchProvider(){return slave},setSlaveDispatchProvider(p){slave=p}});
 frame.registerDispatchProviderInterceptor(interceptor);return ()=>{try{frame.releaseDispatchProviderInterceptor(interceptor)}catch{}};
}
let nativeUI=false;
function configureView(doc){
 const frame=doc.getCurrentController().getFrame(),win=frame.getContainerWindow(),layout=frame.LayoutManager;
 win.FullScreen=true;layout.setVisible(nativeUI);if(!nativeUI)for(const e of layout.getElements())layout.hideElement(e.ResourceURL);
 try{doc.getCurrentController().getSidebar().setVisible(false)}catch{}
 if(kindOf(doc)==='writer'){try{doc.getCurrentController().getViewSettings().setPropertyValue('ShowAnnotations',false)}catch{}}
 if(kindOf(doc)==='calc'){try{doc.getCurrentController().setPropertyValue('HasSheetTabs',false)}catch{}}
 const frames=desktop.getFrames();for(let i=0;i<frames.getCount();i++){const other=frames.getByIndex(i);if(!other.getController())other.getContainerWindow().setVisible(false)}
}
function setModel(next){
 if(!next)throw Error('문서를 만들거나 열지 못했습니다.');kindOf(next);const old=model;let release;
 try{const info=stats(next),controller=next.getCurrentController(),frame=controller.getFrame();configureView(next);next.addModifyListener(listener);try{old?.getCurrentController().removeSelectionChangeListener(selectionListener)}catch{}try{controller.addSelectionChangeListener(selectionListener)}catch{}release=intercept(frame);releaseInterceptor?.();model=next;documentEpoch++;changeVersion=0;memoCapture=null;releaseInterceptor=release;if(old&&old!==next){try{old.close(true)}catch{}}return info}
 catch(e){release?.();try{next.removeModifyListener(listener);next.close(true)}catch{}try{old?.getCurrentController().getFrame().activate()}catch{}throw e}
}
function load(path,hidden=false,password=''){return desktop.loadComponentFromURL(path,hidden?'_blank':'_default',0,[prop('Hidden',hidden),prop('MacroExecutionMode',typed('short',0)),prop('UpdateDocMode',typed('short',0)),...(password?[prop('Password',password)]:[])])}
function dispatch(command,args,target=model){const frame=target.getCurrentController().getFrame(),url=new css.util.URL({Complete:command,Protocol:'.uno:',Path:command.slice(5)});if(!frame.queryDispatch(url,'',0))throw Error('현재 문서 또는 선택 영역에서 이 기능을 사용할 수 없습니다.');return css.frame.DispatchHelper.create(context).executeDispatch(frame,command,'',0,Object.entries(args||{}).map(([k,v])=>prop(k,v)))}
function activeSheet(){if(kindOf()!=='calc')throw Error('스프레드시트에서 사용할 수 있습니다.');return model.getCurrentController().getActiveSheet()}
function formulaErrors(){if(kindOf()!=='calc')throw Error('스프레드시트를 여세요.');const sheets=model.getSheets(),errors=[];let truncated=false;
 for(let i=0;i<sheets.getCount();i++){const sheet=sheets.getByIndex(i),cells=sheet.queryFormulaCells(css.sheet.FormulaResult.ERROR).getCells().createEnumeration();while(cells.hasMoreElements()){if(errors.length>=200){truncated=true;break}const cell=cells.nextElement(),a=cell.getCellAddress();let column='',c=a.Column+1;while(c){column=String.fromCharCode(65+(c-1)%26)+column;c=Math.floor((c-1)/26)}errors.push({sheet:sheet.getName(),cell:column+(a.Row+1),formula:cell.getFormula(),code:cell.getError(),display:cell.getString()})}if(truncated)break}return {errors,truncated};}
function setProps(target,values){for(const [key,value] of Object.entries(values))target.setPropertyValue(key,value)}
function fontwork(m){const shape=model.createInstance('com.sun.star.drawing.TextShape');shape.setSize(new css.awt.Size({Width:16000,Height:3500}));shape.setPosition(new css.awt.Point({X:2000,Y:2000}));const kind=kindOf();
 if(kind==='writer'){shape.setPropertyValue('AnchorType',css.text.TextContentAnchorType.AS_CHARACTER);model.getText().insertTextContent(model.getCurrentController().getViewCursor(),shape,false)}else (kind==='calc'?activeSheet().getDrawPage():model.getCurrentController().getCurrentPage()).add(shape);
 shape.setString(m.text);setProps(shape,{CharFontName:'NanumGothic',CharHeight:typed('float',m.size||40),CharColor:typed('long',m.color||0x315bb5),CharWeight:typed('float',150),FillStyle:css.drawing.FillStyle.NONE,LineStyle:css.drawing.LineStyle.NONE});if(m.shadow)shape.setPropertyValue('Shadow',true);return stats();
}

Module.zetajs.then(zetajs=>{
 z=zetajs;css=z.uno.com.sun.star;context=z.getUnoComponentContext();desktop=css.frame.Desktop.create(context);officeMemos=globalThis.LucidOfficeMemos({z,css,kindOf,dispatch,undo:memoUndo,values:memoValues,model:()=>model,state:memoState});
 officeFeatures=globalThis.LucidOfficeFeatures({z,css,context,kindOf,prop,typed,dispatch,undo:memoUndo,model:()=>model,state:memoState,renameShape:(s,n)=>officeMemos.renameShape(s,n)});
 memoOverlay=globalThis.LucidMemoOverlay({z,context,prop,model:()=>model,kind:kindOf,state:memoState,notes:()=>kindOf()==='writer'?annotations():officeMemos.list(),field:memoField,measuring:value=>{measuringMemos=value}});
 selectionListener=z.unoObject(['com.sun.star.view.XSelectionChangeListener'],{selectionChanged(){if(model&&!measuringMemos&&kindOf()!=='writer'){try{z.mainPort.postMessage({cmd:'selection',selection:officeFeatures.run({cmd:kindOf()==='calc'?'calc-selection':'slide-selection'})})}catch{}}},disposing(){}});
 listener=z.unoObject(['com.sun.star.util.XModifyListener'],{modified(){changeVersion++;z.mainPort.postMessage({cmd:'changed'})},disposing(){}});
 z.mainPort.onmessage=e=>{const m=e.data;phase=m.cmd;try{let result;
 switch(m.cmd){
 case 'new':{const kind=m.kind||'writer';if(!formats[kind])throw Error('잘못된 프로그램입니다.');phase='new:'+kind+':load';let created;
  if(m.seed){
   if(!/^\/tmp\/lucid\/blank-[0-9a-f-]{36}\.(?:xlsx|pptx)$/.test(m.seed))throw Error('새 문서 양식 경로를 확인하세요.');
   created=desktop.loadComponentFromURL('file://'+m.seed,'_blank',0,[
    prop('AsTemplate',true),prop('Hidden',false),prop('MacroExecutionMode',typed('short',0)),prop('UpdateDocMode',typed('short',0))
   ]);
  }else created=load('private:factory/'+({writer:'swriter',calc:'scalc',impress:'simpress'})[kind]);
  phase='new:'+kind+':attach';result=setModel(created);if(kind==='writer')model.getText().createTextCursor().setPropertyValue('CharFontName','NanumGothic');break;}
 case 'open':{const loaded=load('file://'+m.path,false,m.password);if(!loaded)throw Error('문서를 열지 못했습니다. 파일 형식과 암호를 확인하세요.');try{if(m.calcMemos&&kindOf(loaded)==='calc')officeMemos.restore(loaded,m.calcMemos)}catch(e){try{loaded.close(true);model?.getCurrentController().getFrame().activate()}catch{}throw e;}result=setModel(loaded);break;}
 case 'command-status':{const frame=model.getCurrentController().getFrame();result=(m.commands||[]).slice(0,300).map(c=>{const url=new css.util.URL({Complete:'.uno:'+c,Protocol:'.uno:',Path:c});return {command:c,available:!!frame.queryDispatch(url,'',0)}});break;}
 case 'info':result=stats(model,!!m.detail);break;
 case 'view-info':{const frame=model.getCurrentController().getFrame(),win=frame.getContainerWindow(),layout=frame.LayoutManager;result={viewData:model.getCurrentController().getViewData(),rect:win.getPosSize(),maximized:win.IsMaximized,fullscreen:win.FullScreen,frames:desktop.getFrames().getCount(),elements:layout.getElements().map(e=>({url:e.ResourceURL,visible:layout.isElementVisible(e.ResourceURL)}))};break;}
 case 'viewport':{if(model&&m.width>100&&m.height>100){configureView(model);const win=model.getCurrentController().getFrame().getContainerWindow();win.setPosSize(0,0,Math.round(m.width),Math.round(m.height),css.awt.PosSize.POSSIZE);}result=true;break;}
 case 'close-sidebar':{try{model.getCurrentController().getSidebar().setVisible(false)}catch{}result=true;break;}
 case 'native-ui':{nativeUI=!!m.visible;configureView(model);result=true;break;}
 case 'memo-overlay':result=memoOverlay();break;
 case 'memo-list':result={notes:kindOf()==='writer'?annotations():officeMemos.list(),state:memoState()};break;
 case 'memo-targets':result={page:officeMemos.targets(m.slide),state:memoState()};break;
 case 'memo-capture':{if(kindOf()!=='writer'){result={...officeMemos.capture(),state:memoState()};memoCapture=result;break;}const view=model.getCurrentController().getViewCursor();memoCapture=view.getText().createTextCursorByRange(view.getStart());memoCapture.gotoRange(view.getEnd(),true);result={state:memoState(),anchor:memoCapture.getString()};break;}
 case 'memo-add':{assertMemoState(m.state);const v=memoValues(m.values);if(kindOf()!=='writer'){const notes=officeMemos.add(m.target||memoCapture?.target,v);result={notes,state:memoState()};memoCapture=null;break;}if(!memoCapture)throw Error('메모를 넣을 위치를 다시 선택하세요.');const d=new Date(),date=new css.util.DateTime({Year:d.getFullYear(),Month:d.getMonth()+1,Day:d.getDate(),Hours:d.getHours(),Minutes:d.getMinutes(),Seconds:d.getSeconds(),NanoSeconds:0,IsUTC:false});memoUndo('메모 추가',()=>makeMemo(v,memoCapture,date));memoCapture=null;result={notes:annotations(),state:memoState()};break;}
 case 'memo-edit':{assertMemoState(m.state);const v=memoValues(m.values);if(kindOf()!=='writer'){result={notes:officeMemos.edit(m.memoId,m.target,v),state:memoState()};break;}const field=memoField(m.memoId),original=field.getAnchor(),anchor=original.getText().createTextCursorByRange(original.getStart()),date=field.getPropertyValue('DateTimeValue'),name=memoName(field);anchor.gotoRange(original.getEnd(),true);memoUndo('메모 편집',()=>{field.dispose();makeMemo(v,anchor,date,name)});result={notes:annotations(),state:memoState()};break;}
 case 'memo-delete':{assertMemoState(m.state);if(kindOf()!=='writer'){result={notes:officeMemos.remove(m.ids||[]),state:memoState()};break;}const fields=(m.ids||[]).map(memoField);memoUndo('메모 삭제',()=>{for(const field of fields)field.dispose()});result={notes:annotations(),state:memoState()};break;}
 case 'memo-focus':{if(kindOf()!=='writer'){result=officeMemos.focus(m.memoId);break;}const field=memoField(m.memoId),a=field.getAnchor(),view=model.getCurrentController().getViewCursor();view.gotoRange(a.getStart(),false);view.gotoRange(a.getEnd(),true);result=true;break;}
 case 'memo-relink':{assertMemoState(m.state);if(kindOf()!=='writer'||!memoCapture)throw Error('연결할 본문을 다시 선택하세요.');const field=memoField(m.memoId),date=field.getPropertyValue('DateTimeValue'),name=memoName(field),values={text:field.getPropertyValue('TextRange').getString(),author:field.getPropertyValue('Author')};memoUndo('메모 연결 변경',()=>{field.dispose();makeMemo(values,memoCapture,date,name)});result={notes:annotations(),state:memoState()};memoCapture=null;break;}
 case 'insert-text':{if(kindOf()==='writer')model.getText().insertString(model.getCurrentController().getViewCursor(),m.text,false);else if(kindOf()==='calc')model.getCurrentController().getSelection().getCellByPosition(0,0).setString(m.text);else{const s=model.getCurrentSelection();if(!s?.getCount())throw Error('텍스트 개체를 선택하세요.');s.getByIndex(0).setString(m.text)}result=stats();break;}
 case 'insert-note':{const note=model.createInstance(m.endnote?'com.sun.star.text.Endnote':'com.sun.star.text.Footnote');model.getText().insertTextContent(model.getCurrentController().getViewCursor(),note,false);note.setString(m.text);result=stats();break;}
 case 'command':if(!/^\.uno:[A-Za-z0-9.]+$/.test(m.command))throw Error('지원하지 않는 명령입니다.');dispatch(m.command,m.args);result=stats();break;
 case 'metadata':{const p=model.getDocumentProperties();for(const k of ['Title','Author','Subject','Description'])if(typeof m.values[k]==='string')p[k]=m.values[k].slice(0,4000);if(m.values.Keywords)p.Keywords=String(m.values.Keywords).split(',').map(x=>x.trim()).filter(Boolean);result=stats();break;}
 case 'char-format':{const c=kindOf()==='writer'?model.getCurrentController().getViewCursor():model.getCurrentSelection();let target=c;if(kindOf()==='impress'&&c.getCount)target=c.getByIndex(0);const v=m.values;setProps(target,{CharFontName:v.font,CharHeight:typed('float',v.size),CharWeight:typed('float',v.bold?150:100),CharColor:typed('long',v.color),CharPosture:v.italic?css.awt.FontSlant.ITALIC:css.awt.FontSlant.NONE,CharUnderline:typed('short',v.underline?1:0)});result=stats();break;}
 case 'fontwork':result=fontwork(m);break;
 case 'calc-range':{if(kindOf()!=='calc')throw Error('스프레드시트를 여세요.');const s=m.sheet===undefined?activeSheet():model.getSheets().getByIndex(m.sheet);let range=s.getCellRangeByName(m.range),a=range.getRangeAddress();
  if(m.values){const values=logic.matrix(m.values),rows=values.length,columns=values[0].length;if(a.StartColumn===a.EndColumn&&a.StartRow===a.EndRow){range=s.getCellRangeByPosition(a.StartColumn,a.StartRow,a.StartColumn+columns-1,a.StartRow+rows-1);a=range.getRangeAddress()}else if(a.EndRow-a.StartRow+1!==rows||a.EndColumn-a.StartColumn+1!==columns)throw Error('선택 범위와 입력한 행·열 수가 다릅니다. 시작 셀 하나를 지정하면 자동으로 범위를 넓힙니다.');range.setFormulaArray(values);model.calculateAll()}
  if((a.EndRow-a.StartRow+1)*(a.EndColumn-a.StartColumn+1)>100000)throw Error('한 번에 10만 셀 이하로 조회하세요.');result={values:range.getDataArray(),formulas:range.getFormulaArray()};break;}
 case 'calc-errors':result=formulaErrors();break;
 case 'calc-sheet':{const sheets=model.getSheets();if(m.action==='add'){if(!m.name||sheets.hasByName(m.name))throw Error('다른 시트 이름을 입력하세요.');sheets.insertNewByName(m.name,sheets.getCount());model.getCurrentController().setActiveSheet(sheets.getByName(m.name))}else if(m.action==='rename')sheets.getByName(m.sheetName||activeSheet().getName()).setName(m.name);else if(m.action==='delete'){if(sheets.getCount()<2)throw Error('마지막 시트는 삭제할 수 없습니다.');sheets.removeByName(m.sheetName||activeSheet().getName())}else if(m.action==='activate')model.getCurrentController().setActiveSheet(sheets.getByName(m.name));result=stats();break;}
 case 'calc-protect':{const sheet=m.sheetName?model.getSheets().getByName(m.sheetName):activeSheet();if(m.protect){if(sheet.isProtected())throw Error('이미 보호된 시트입니다. 먼저 보호를 해제하세요.');sheet.protect(m.password)}else sheet.unprotect(m.password);if(sheet.isProtected()!==!!m.protect)throw Error('시트 보호를 변경하지 못했습니다. 암호를 확인하세요.');result={protected:sheet.isProtected()};break;}
 case 'slide':{if(kindOf()!=='impress')throw Error('프레젠테이션에서 사용할 수 있습니다.');const pages=model.getDrawPages(),controller=model.getCurrentController();if(m.action==='add'){const page=pages.insertNewByIndex(pages.getCount());page.Width=28000;page.Height=15750;controller.setCurrentPage(page)}else if(m.action==='delete'){if(pages.getCount()<2)throw Error('마지막 슬라이드는 삭제할 수 없습니다.');pages.remove(controller.getCurrentPage())}else if(m.action==='duplicate')controller.setCurrentPage(model.duplicate(controller.getCurrentPage()));else if(m.action==='goto')controller.setCurrentPage(pages.getByIndex(m.index));else if(m.action==='text'){const page=controller.getCurrentPage(),shape=model.createInstance('com.sun.star.drawing.TextShape');shape.setPosition(new css.awt.Point({X:1800,Y:m.y||1800}));shape.setSize(new css.awt.Size({Width:24000,Height:5000}));page.add(shape);shape.setString(m.text);shape.setPropertyValue('CharFontName','NanumGothic');shape.setPropertyValue('CharHeight',typed('float',m.size||28));}result=stats();break;}
 case 'presentation':{if(kindOf()!=='impress')throw Error('프레젠테이션을 여세요.');const p=model.getPresentation();
  if(m.action==='start'){p.startWithArguments([prop('IsFullScreen',false),prop('AllowAnimations',true),prop('IsEndless',false)]);result={starting:true};break}
  if(m.action==='end'){p.end();result={running:false};break}
  const c=p.getController();if(!c||!c.isRunning()){result={running:false};break}
  const actions={next:'gotoNextEffect',previous:'gotoPreviousEffect',first:'gotoFirstSlide',last:'gotoLastSlide',nextSlide:'gotoNextSlide',previousSlide:'gotoPreviousSlide'};
  if(actions[m.action])c[actions[m.action]]();else if(m.action==='blank')c.blankScreen(0);else if(m.action==='resume')c.resume();
  result={running:true,index:c.getCurrentSlideIndex(),count:c.getSlideCount()};break;
 }
 case 'export':{
  const kind=kindOf(),filter=formats[kind][m.format];if(!filter)throw Error('현재 문서에서 지원하지 않는 저장 형식입니다.');const path='/tmp/lucid/export.'+m.format,before=stats(model,true),properties=[prop('Overwrite',true),prop('FilterName',filter)];
  if(m.format==='txt')properties.push(prop('FilterOptions','UTF8,LF,,,,'));if(m.format==='csv')properties.push(prop('FilterOptions','44,34,76,1,,0,false,true,true,false,false,0'));
  if(m.password){if(!['odt','ods','odp'].includes(m.format))throw Error('암호 저장은 ODT·ODS·ODP 형식을 선택하세요.');properties.push(prop('Password',m.password))}
  model.storeToURL('file://'+path,properties);const checks={reopened:false,kind,warnings:[]};
  if(before.comments?.length&&['pdf','epub','html','csv'].includes(m.format))checks.warnings.push('이 형식에서는 편집 가능한 메모와 연결 정보가 보존되지 않을 수 있습니다. 메모를 보관하려면 '+({writer:'DOCX·ODT',calc:'XLSX·ODS',impress:'PPTX·ODP'})[kind]+'로 저장하세요.');
  if(!['pdf','epub','html'].includes(m.format)){let check;try{check=load('file://'+path,true,m.password);if(!check)throw Error('저장 파일을 다시 열지 못했습니다.');const after=stats(check,true);checks.reopened=true;
   if(kind==='writer'){checks.textEqual=before.text.replace(/\r\n?/g,'\n').trimEnd()===after.text.replace(/\r\n?/g,'\n').trimEnd();checks.footnotesBefore=before.footnotes;checks.footnotesAfter=after.footnotes;checks.endnotesBefore=before.endnotes;checks.endnotesAfter=after.endnotes;if(!checks.textEqual)throw Error('저장 후 본문이 일치하지 않습니다. ODT로 저장하세요.');if(m.format!=='txt'&&(before.footnotes!==after.footnotes||before.endnotes!==after.endnotes))throw Error('각주·미주 손실이 발견되었습니다. ODT로 저장하세요.');checks.commentsBefore=before.comments.length;checks.commentsAfter=after.comments.length;const signature=list=>JSON.stringify(list.map(n=>[n.text.replace(/\r\n?/g,'\n'),n.author,n.anchor]).sort());if(m.format!=='txt'&&signature(before.comments)!==signature(after.comments))throw Error('메모 내용 또는 작성자 손실이 발견되었습니다. ODT 또는 DOCX로 저장하세요.');checks.commentsPreserved=true}
   if(kind==='calc')Object.assign(checks,logic.compareCalc(before,after,m.format));
   if(kind!=='writer'&&m.format!=='csv'){const signature=list=>JSON.stringify(list.map(n=>[n.text.replace(/\r\n?/g,'\n'),m.format==='xlsx'?'':n.author,n.anchor,n.anchorText||'',n.status]).sort());if(m.format==='xlsx')checks.commentsNeedArchiveVerification=true;checks.commentsBefore=before.comments.length;checks.commentsAfter=after.comments.length;checks.commentsPreserved=signature(before.comments)===signature(after.comments);if(!checks.commentsPreserved)throw Error('저장 후 메모 내용·작성자 또는 연결 위치가 달라졌습니다. '+(kind==='calc'?'ODS':'ODP')+'로 저장하세요.');}
   if(kind==='impress'){checks.notesPreserved=JSON.stringify(before.slides.map(s=>s.notes))===JSON.stringify(after.slides.map(s=>s.notes));if(!checks.notesPreserved)throw Error('저장 후 발표자 노트가 달라졌습니다. ODP로 저장하세요.');checks.slidesBefore=before.pages;checks.slidesAfter=after.pages;checks.textEqual=before.text===after.text;if(before.pages!==after.pages)throw Error('저장 후 슬라이드 수가 달라졌습니다. ODP로 저장하세요.');if(!checks.textEqual)checks.warnings.push('일부 텍스트 개체의 내용 또는 순서가 달라졌습니다. ODP 저장과 원본을 함께 확인하세요.')}
  }finally{try{check?.close(true);model.getCurrentController().getFrame().activate()}catch{}}}
  result={path,checks,...(m.format==='xlsx'?{commentSnapshot:before.comments}: {})};break;
 }
 default:result=officeFeatures.run(m);break;
 }z.mainPort.postMessage({id:m.id,result})}catch(error){let message;if(!(error instanceof Error)){try{message=z.fromAny(z.catchUnoException(error)).Message}catch{}}const fatal=error instanceof WebAssembly.RuntimeError||/memory access out of bounds|unreachable|table index is out of bounds|Aborted\(/.test(error?.message||'');z.mainPort.postMessage({id:m.id,error:message||error.message||String(error),fatal,phase})}};
 z.mainPort.postMessage({cmd:'ready'});
});
