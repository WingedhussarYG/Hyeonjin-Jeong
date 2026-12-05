// Pure helpers shared by the UNO worker and regression checks.
globalThis.LucidOfficeLogic = (() => {
  function formula(value) {
    const text=String(value);if(!text.startsWith('='))return text;
    let quoted='',round=0,braces=0,brackets=0,out='';
    for(let i=0;i<text.length;i++){
      const c=text[i];if(quoted){out+=c;if(c===quoted){if(text[i+1]===quoted)out+=text[++i];else quoted=''}continue}
      if(c==='"'||c==="'")quoted=c;
      else if(c==='(')round++;else if(c===')')round--;
      else if(c==='{')braces++;else if(c==='}')braces--;
      else if(c==='[')brackets++;else if(c===']')brackets--;
      out+=c===','&&round>0&&!braces&&!brackets?';':c;
    }return out;
  }
  function matrix(values){
    if(!Array.isArray(values)||!values.length||!Array.isArray(values[0])||!values[0].length)throw Error('입력할 셀 내용이 없습니다.');
    const columns=values[0].length;if(values.length*columns>100000)throw Error('한 번에 10만 셀 이하로 입력하세요.');
    if(values.some(row=>!Array.isArray(row)||row.length!==columns||row.some(v=>typeof v!=='string'||v.length>32767)))throw Error('모든 행의 열 수를 맞추고 셀당 32,767자 이하로 입력하세요.');
    return values.map(row=>row.map(formula));
  }
  function formulaEntries(sheet){const out=[];for(const [r,row] of (sheet.formulas||[]).entries())for(const [c,v] of row.entries())if(String(v).startsWith('='))out.push([r,c,v]);return out}
  function compareCalc(before,after,format){
    const checks={sheetsBefore:before.sheets.length,sheetsAfter:after.sheets.length,warnings:[]};
    checks.sampled=[...before.sheets,...after.sheets].some(s=>s.sampled);
    checks.valuesEqual=JSON.stringify(before.sheets.map(s=>s.values))===JSON.stringify(after.sheets.map(s=>s.values));
    const a=before.sheets.map(formulaEntries),b=after.sheets.map(formulaEntries);
    checks.formulasBefore=a.reduce((n,s)=>n+s.length,0);checks.formulasAfter=b.reduce((n,s)=>n+s.length,0);
    checks.formulasEqual=JSON.stringify(a)===JSON.stringify(b);
    if(format==='csv'){checks.warnings.push('CSV는 현재 시트의 값만 저장하며 수식·서식·다른 시트는 포함하지 않습니다.');return checks}
    if(checks.sheetsBefore!==checks.sheetsAfter)throw Error('저장 후 시트 수가 달라졌습니다. ODS로 저장하세요.');
    // Compare positions as well as counts: one removed and one added formula is still a loss.
    const lost=a.some((sheet,i)=>sheet.some(([r,c])=>!String(after.sheets[i]?.formulas?.[r]?.[c]??'').startsWith('=')));
    if(lost)throw Error('저장 후 수식이 사라진 셀이 있습니다. 원본을 유지하고 ODS로 저장하세요.');
    if(JSON.stringify(before.sheets.map(s=>s.name))!==JSON.stringify(after.sheets.map(s=>s.name)))checks.warnings.push('저장 후 시트 이름이 변경되었습니다. 시트 간 참조를 확인하세요.');
    if(!checks.formulasEqual)checks.warnings.push('저장 후 수식 표현이 변경되었습니다. 함수·참조를 확인하세요.');
    if(!checks.valuesEqual)checks.warnings.push('재열기 후 셀 값이 달라졌습니다. 날짜·재계산·미지원 수식을 확인하세요.');
    if(checks.sampled)checks.warnings.push('큰 문서는 최대 10만 셀·256열의 값과 수식만 비교했습니다.');
    return checks;
  }
  return {formula,matrix,compareCalc};
})();
