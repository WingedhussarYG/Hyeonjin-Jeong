// The desktop preload provides window.lucidStudio; the browser edition loads its own host.
if (!window.lucidStudio) await import('../host.js');
try {
  if (!window.lucidStudio?.library) throw new Error('자료실 연결에 실패했습니다.');
  await window.lucidStudio.library.list({});
  const editor = await import('./board.js');
  await editor.ready;
} catch (error) {
  document.body.dataset.state = 'error';
  const panel = document.createElement('section');
  panel.className = 'scene-start-error';
  panel.setAttribute('role', 'alert');
  const heading = document.createElement('h1'); heading.textContent = 'Lucid Board 시작 오류';
  const detail = document.createElement('p'); detail.textContent = String(error.message || error);
  const back = document.createElement('a'); back.href = '/'; back.hidden = !!window.lucidDesktop; back.textContent = '스튜디오 홈';
  panel.append(heading, detail, back);
  document.body.querySelectorAll('.work,#timeline,#mood,#story').forEach(element => { element.hidden = true; });
  document.body.append(panel);
}
