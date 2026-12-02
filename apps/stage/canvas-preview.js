/* A basic, geometry-based Stage preview for browsers without a WebGL2 device.
   Editing, camera controls, persistence and the timeline still use the original
   Three.js scene. Only drawing is substituted. */
export function makeRenderer(WebGLRenderer, three, options) {
  try {
    return new WebGLRenderer(options);
  } catch (error) {
    const renderer = new CanvasPreview(three);
    const note = document.createElement('div');
    note.className = 'stage-cpu';
    note.textContent = '기본 3D 미리보기';
    note.title = 'WebGL 2를 사용할 수 없어 기본 도형·선으로 표시합니다. 고급 조명과 스플랫에는 WebGL 2가 필요합니다.';
    document.querySelector('#viewport').append(note);
    console.info('Stage uses the basic 3D preview.', error.message);
    return renderer;
  }
}

function clipNear(points, line) {
  if (points.every(p => p.z + p.w >= 0)) return points;
  if (points.every(p => p.z + p.w < 0)) return [];
  function intersection(a, b) {
    const u = (a.z + a.w) / (a.z + a.w - b.z - b.w);
    const lerp = k => a[k] + (b[k] - a[k]) * u;
    return {x:lerp('x'), y:lerp('y'), z:lerp('z'), w:lerp('w'), u:lerp('u'), v:lerp('v')};
  }
  if (line) {
    const [a,b] = points;
    return a.z + a.w < 0 ? [intersection(a,b),b] : [a,intersection(a,b)];
  }
  const output = [];
  let previous = points[points.length - 1];
  for (const point of points) {
    const inside = point.z + point.w >= 0;
    if (inside !== (previous.z + previous.w >= 0)) output.push(intersection(previous, point));
    if (inside) output.push(point);
    previous = point;
  }
  return output;
}

function tint(color, intensity) {
  const hex = color?.getHex() ?? 0x90929a;
  const component = shift => Math.min(255, Math.round(((hex >> shift) & 255) * intensity));
  return 'rgb(' + [component(16), component(8), component(0)].join(',') + ')';
}

class CanvasPreview {
  constructor(three) {
    this.three = three;
    this.isCanvasFallback = true;
    this.domElement = document.createElement('canvas');
    this.context = this.domElement.getContext('2d', {alpha:false});
    if (!this.context) throw new Error('3D 또는 2D 캔버스를 사용할 수 없습니다.');
    this.shadowMap = {enabled:false};
    this.pixelRatio = 1;
    this.setSize(1, 1, false);
  }
  nextPreviewFrame() {
    const now = performance.now();
    if (now < (this.nextDraw || 0)) return false;
    this.nextDraw = now + 1000/24;
    return true;
  }
  setPixelRatio(value) { this.pixelRatio = value; }
  getPixelRatio() { return this.pixelRatio; }
  getSize(target) { return target.set(this.width, this.height); }
  setSize(width, height, updateStyle = true) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.domElement.width = Math.max(1, Math.round(this.width * this.pixelRatio));
    this.domElement.height = Math.max(1, Math.round(this.height * this.pixelRatio));
    if (updateStyle) {
      this.domElement.style.width = width + 'px';
      this.domElement.style.height = height + 'px';
    }
    this.setViewport(0,0,this.width,this.height);
  }
  setViewport(x, y, w, h) {
    this.view = {x, y:this.height-y-h, w, h};
  }
  setScissor(x, y, w, h) {
    this.clip = {x, y:this.height-y-h, w, h};
  }
  setScissorTest(enabled) { this.scissor = enabled; }

  render(scene, camera) {
    const ctx = this.context, v = this.view;
    ctx.save();
    try {
      ctx.setTransform(this.pixelRatio,0,0,this.pixelRatio,0,0);
      const c = this.scissor ? this.clip : v;
      ctx.beginPath(); ctx.rect(c.x,c.y,c.w,c.h); ctx.clip();
      ctx.translate(v.x,v.y);
      ctx.fillStyle = scene.background?.isColor ? scene.background.getStyle() : '#292b33';
      ctx.fillRect(0,0,v.w,v.h);
      const background = scene.background?.image;
      if (background && (background.getContext || background.naturalWidth)) {
        ctx.drawImage(background,0,0,v.w,v.h);
      }
      scene.updateMatrixWorld();
      camera.updateWorldMatrix(true,false);
      const vp = new this.three.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      const pieces = [];
      scene.traverseVisible(obj => this.collect(obj,camera,vp,pieces));
      pieces.sort((a,b) => a.order-b.order || b.z-a.z);
      for (const p of pieces) this.draw(ctx,p);
    } finally { ctx.restore(); }
  }

  collect(obj, camera, vp, pieces) {
    const geom = obj.geometry;
    if (!geom || !obj.layers.test(camera.layers) || (!obj.isMesh && !obj.isLine && !obj.isPoints)) return;
    const pos = geom.getAttribute('position'), uv = geom.getAttribute('uv');
    if (!pos || obj.material?.isShadowMaterial) return;
    const lines = obj.isLine, points = obj.isPoints, index = geom.index;
    const count = index?.count ?? pos.count;
    const mat = new this.three.Matrix4().multiplyMatrices(vp,obj.matrixWorld).elements;
    const projected = [];
    const vec = new this.three.Vector3();
    const position = i => {
      if (projected[i]) return projected[i];
      if (obj.isSkinnedMesh) obj.getVertexPosition(i,vec);
      else vec.fromBufferAttribute(pos,i);
      const {x,y,z} = vec;
      return projected[i] = {
        x:mat[0]*x+mat[4]*y+mat[8]*z+mat[12], y:mat[1]*x+mat[5]*y+mat[9]*z+mat[13],
        z:mat[2]*x+mat[6]*y+mat[10]*z+mat[14], w:mat[3]*x+mat[7]*y+mat[11]*z+mat[15],
        u:uv?.getX(i) || 0, v:uv?.getY(i) || 0
      };
    };
    const groups = Array.isArray(obj.material) ? geom.groups : [{start:0, count, materialIndex:0}];
    const normals = geom.getAttribute('normal');
    const normalTransform = normals && new this.three.Matrix3().getNormalMatrix(obj.matrixWorld);
    const indexAt = i => index ? index.getX(i) : i;
    for (const group of groups) {
      const material = Array.isArray(obj.material) ? obj.material[group.materialIndex] : obj.material;
      if (!material || !material.visible || material.opacity === 0) continue;
      const width = points ? 1 : lines ? 2 : 3;
      const stride = lines && !obj.isLineSegments ? 1 : width;
      const start = Math.max(group.start, geom.drawRange.start);
      const end = Math.min(count, group.start+group.count, geom.drawRange.start+geom.drawRange.count);
      // Render a bounded sample for very dense imported geometry on CPU-only devices.
      const skip = Math.max(1,Math.ceil((end-start)/stride/3500));
      const color = material.color;
      for (let i=start; i+width<=end; i+=stride*skip) {
        const ids = Array.from({length:width},(_,j)=>indexAt(i+j));
        let p = ids.map(position);
        if (p.every(a=>a.z>a.w) || p.every(a=>a.x>a.w) || p.every(a=>a.x< -a.w) ||
            p.every(a=>a.y>a.w) || p.every(a=>a.y< -a.w)) continue;
        p = clipNear(p,lines);
        if (p.length < width) continue;
        const coords = p.map(a=>({
          x:(1+a.x/a.w)*this.view.w/2, y:(1-a.y/a.w)*this.view.h/2,
          z:a.z/a.w, u:a.u, v:a.v
        }));
        if (!coords.every(c=>Number.isFinite(c.x) && Number.isFinite(c.y))) continue;
        let light = 1;
        if (normals && obj.isMesh && !material.isMeshBasicMaterial) {
          vec.fromBufferAttribute(normals,ids[0]).applyNormalMatrix(normalTransform);
          light = .66 + .34 * Math.max(0,vec.x*.32+vec.y*.84+vec.z*.43);
        }
        const tex = material.map?.image;
        const image = tex && (tex.getContext || tex.naturalWidth || tex.videoWidth) ? tex : null;
        const imageHeight = image?.videoHeight || image?.naturalHeight || image?.height;
        const imageWidth = image?.videoWidth || image?.naturalWidth || image?.width;
        pieces.push({coords, z:coords.reduce((v,a)=>v+a.z,0)/coords.length, order:obj.renderOrder,
          lines:lines || material.wireframe, points, color:tint(color,light), alpha:material.opacity,
          image, imageWidth, imageHeight, flip:material.map?.flipY});
      }
    }
  }

  draw(ctx,p) {
    const [a,...rest] = p.coords;
    ctx.globalAlpha = p.alpha ?? 1;
    ctx.fillStyle = ctx.strokeStyle = p.color;
    if (p.points) { ctx.fillRect(a.x,a.y,2,2); return; }
    ctx.beginPath(); ctx.moveTo(a.x,a.y);
    for (const point of rest) ctx.lineTo(point.x,point.y);
    if (p.lines) { ctx.lineWidth=1; ctx.stroke(); return; }
    ctx.closePath(); ctx.fill();
    if (!p.image || !p.imageWidth || !p.imageHeight) return;
    const [b,c] = rest;
    const source = point => [point.u*p.imageWidth, (p.flip ? 1-point.v : point.v)*p.imageHeight];
    const [u,v]=source(a),[u2,v2]=source(b),[u3,v3]=source(c);
    const det=(u2-u)*(v3-v)-(u3-u)*(v2-v);
    if (Math.abs(det)<.00001) return;
    const xx=((b.x-a.x)*(v3-v)-(c.x-a.x)*(v2-v))/det;
    const yx=((b.y-a.y)*(v3-v)-(c.y-a.y)*(v2-v))/det;
    const xy=((c.x-a.x)*(u2-u)-(b.x-a.x)*(u3-u))/det;
    const yy=((c.y-a.y)*(u2-u)-(b.y-a.y)*(u3-u))/det;
    ctx.save();
    try {
      ctx.clip();
      ctx.transform(xx,yx,xy,yy,a.x-xx*u-xy*v,a.y-yx*u-yy*v);
      ctx.drawImage(p.image,0,0,p.imageWidth,p.imageHeight);
    } finally { ctx.restore(); }
  }
}
