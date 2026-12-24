// Золотая монета и искры на видеокарте: для больших ачивок. Монета — настоящий диск: луч, цилиндр, рельеф из рисунка значка.
import { path } from './icons.js';

const QUAD = `attribute vec4 p; uniform vec2 V; varying vec2 uv; void main(){ uv=p.zw; gl_Position=vec4(p.x/V.x*2.-1.,1.-p.y/V.y*2.,0.,1.); }`;
const COIN = `precision highp float;
varying vec2 uv; uniform float A,B,L,K,F; uniform sampler2D I;                 // поворот, наклон, блик, пиксель, вспышка
const float H=.085;
float relief(vec2 q){                                                           // высота рельефа на лице монеты
  float r=length(q), rim=smoothstep(.80,.845,r)-smoothstep(.975,1.,r);
  float beads=smoothstep(.028,.012,length(vec2((fract(atan(q.y,q.x)*36./6.28318)-.5)*.13,r-.765)))*.35;
  return max(rim,max(beads,texture2D(I,q*.62+.5).a*step(r,.76)));
}
vec3 env(vec3 r){                                                               // комната, которая отражается в золоте
  float up=r.y*.5+.5; vec3 c=mix(vec3(.22,.17,.13),vec3(.95,.92,.86),smoothstep(.1,.95,up));
  c+=vec3(1.5,1.42,1.25)*smoothstep(.55,.95,dot(r,normalize(vec3(-.45,.62,.55))));                  // окно слева сверху
  c+=vec3(.55,.45,.34)*smoothstep(.4,1.,r.z)+vec3(.7,.55,.4)*smoothstep(.72,.98,dot(r,normalize(vec3(.75,-.1,.6))));                          // тёплая лампа справа
  c+=vec3(1.9,1.8,1.6)*exp(-pow((r.x*.8+r.y*.6-L)*7.,2.));                                            // бегущий блик
  return c;
}
vec4 look(vec2 p){
  float ca=cos(A),sa=sin(A),cb=cos(B),sb=sin(B);
  mat3 M=mat3(ca,0.,-sa, 0.,1.,0., sa,0.,ca)*mat3(1.,0.,0., 0.,cb,sb, 0.,-sb,cb);
  vec3 eye=vec3(0.,0.,6.), o=eye*M, d=normalize(vec3(p,0.)-eye)*M;              // из мира в монету
  float t=1e9; vec3 n=vec3(0.); vec2 q=vec2(0.); float face=0.;
  for(int i=0;i<2;i++){ float z=i==0?H:-H, k=(z-o.z)/d.z; vec2 w=o.xy+d.xy*k; if(k>0.&&k<t&&dot(w,w)<1.){ t=k; n=vec3(0.,0.,sign(z)); q=w; face=sign(z); } }
  float a=dot(d.xy,d.xy), b=dot(o.xy,d.xy), c=dot(o.xy,o.xy)-1., D=b*b-a*c;
  if(D>0.){ float k=(-b-sqrt(D))/a, z=o.z+d.z*k; if(k>0.&&k<t&&abs(z)<H){ t=k; vec2 w=o.xy+d.xy*k; float th=atan(w.y,w.x); n=normalize(vec3(w+vec2(-w.y,w.x)*sin(th*110.)*.35,z*2.)); face=0.; } }
  if(t>1e8) return vec4(0.);
  float ao=1.;
  if(face!=0.){ vec2 s=vec2(q.x*face,q.y), e=vec2(.012,0.); float h=relief(s), gx=relief(s+e.xy)-relief(s-e.xy), gy=relief(s+e.yx)-relief(s-e.yx); n=normalize(vec3(-gx*face*1.15,-gy*1.15,face)); ao=mix(.62,1.,h); }
  n=M*n; vec3 v=M*d, r=reflect(v,n); float f=pow(1.-max(0.,dot(-v,n)),4.);
  vec3 g=mix(vec3(1.,.70,.27),vec3(1.,.93,.78),f); vec3 col=env(r)*g*ao+vec3(.16,.09,.02)*ao+F*vec3(1.,.8,.45);
  return vec4(col/(1.+col*.22),1.);
}
void main(){ vec4 s=vec4(0.); for(int i=0;i<4;i++){ vec2 o=i==0?vec2(-.375,-.125):i==1?vec2(.125,-.375):i==2?vec2(.375,.125):vec2(-.125,.375); s+=look(vec2(uv.x,-uv.y)+o*K); } gl_FragColor=s*.25; }`;
const SPARK = `precision mediump float; varying vec2 uv; uniform vec4 C;       // цвет и длина прямого участка капли
void main(){ float x=length(vec2(max(0.,abs(uv.x)-C.w)/(1.-C.w),uv.y)), core=exp(-x*x*60.), glow=exp(-x*x*7.)*.42*smoothstep(1.,.45,x); gl_FragColor=vec4(C.rgb*glow+mix(C.rgb,vec3(C.r*.85),.45)*core,0.); }`;

export class Medal {
  constructor(canvas) {
    this.cv = canvas; const as = { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true }, gl = this.gl = canvas.getContext('webgl2', as) || canvas.getContext('webgl', as); if (!gl) return;
    this.fast = gl.getExtension('KHR_parallel_shader_compile');
    const make = f => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, QUAD], [gl.FRAGMENT_SHADER, f]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(p, x); } gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p); return { p, u: {} }; };
    this.coinP = make(COIN); this.sparkP = make(SPARK); this.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);
    this.tex = gl.createTexture();
  }
  /** Шейдер собирается секунду. Ждём его, не останавливая окно, и только потом показываем. */
  async ready() {
    const gl = this.gl; if (!gl) return false;
    for (const x of [this.coinP, this.sparkP]) {
      for (let i = 0; this.fast && i < 200 && !gl.isContextLost() && !gl.getProgramParameter(x.p, this.fast.COMPLETION_STATUS_KHR); i++) await new Promise(r => setTimeout(r, 25));
      if (!gl.getProgramParameter(x.p, gl.LINK_STATUS)) { this.gl = null; return false; }
      for (const n of ['V', 'A', 'B', 'L', 'K', 'F', 'I', 'C']) x.u[n] = gl.getUniformLocation(x.p, n);
    }
    return true;
  }
  size(w, h, k = 1) { this.w = w; this.h = h; this.k = k; this.cv.width = Math.round(w * k); this.cv.height = Math.round(h * k); this.gl?.viewport(0, 0, this.cv.width, this.cv.height); }
  /** Рисунок значка превращается в карту высот. */
  icon(name) {
    const gl = this.gl; if (!gl) return; const c = new OffscreenCanvas(256, 256), x = c.getContext('2d'); x.filter = 'blur(1.6px)'; x.translate(128, 128); x.scale(8.1, 8.1); x.translate(-12, -12); x.lineWidth = 2.3; x.lineCap = x.lineJoin = 'round'; x.strokeStyle = '#fff'; x.stroke(new Path2D(path(name)));
    gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  /** Первый рисунок стоит видеокарте полсекунды, и монета в это время замирала бы на лету. Рисуем её и искру заранее и ждём, не останавливая окно. */
  async warm(between = () => {}) {
    const gl = this.gl; this.coin(60, 60, 50, 1, 0.2); this.sparks([{ x: 60, y: 60, vx: 40, vy: 40, age: 0.1, life: 1, r: 8, seed: 0.5 }]);
    await between(); if (!gl) return;
    const done = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
    if (done) { for (let i = 0; i < 120 && !gl.isContextLost() && gl.getSyncParameter(done, gl.SYNC_STATUS) !== gl.SIGNALED; i++) await new Promise(r => setTimeout(r, 25)); gl.deleteSync(done); }
    else gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    this.clear();
  }
  clear() { this.gl?.clear(this.gl.COLOR_BUFFER_BIT); }
  coin(x, y, r, turn, tilt = 0, shine = 9, flash = 0) {
    const gl = this.gl; if (!gl) return; const { p, u } = this.coinP, s = 1.12, R = r * s;
    gl.useProgram(p); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([x - R, y - R, -s, -s, x + R, y - R, s, -s, x - R, y + R, -s, s, x + R, y + R, s, s]), gl.DYNAMIC_DRAW);
    gl.uniform2f(u.V, this.w, this.h); gl.uniform1f(u.A, turn); gl.uniform1f(u.B, tilt); gl.uniform1f(u.L, shine); gl.uniform1f(u.K, 1 / (r * this.k)); gl.uniform1f(u.F, flash); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  /** Искра: капля света, вытянутая вдоль полёта. */
  sparks(list) {
    const gl = this.gl; if (!gl || !list.length) return; const { p, u } = this.sparkP; gl.useProgram(p); gl.uniform2f(u.V, this.w, this.h);
    const d = new Float32Array(list.length * 16); list.forEach((s, i) => { const v = Math.hypot(s.vx, s.vy) || 1, l = s.r + Math.min(15, v * 0.02), cx = s.vx / v, cy = s.vy / v; s.long = 1 - s.r / l; d.set([[-1, -1], [1, -1], [-1, 1], [1, 1]].flatMap(([a, b]) => [s.x + cx * l * a - cy * s.r * b, s.y + cy * l * a + cx * s.r * b, a, b]), i * 16); });
    gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW); list.forEach((s, i) => { const q = s.age / s.life, k = (1 - q) ** 1.4 * (0.75 + 0.25 * Math.sin(s.age * 60 + s.seed * 9)); gl.uniform4f(u.C, 1.25 * k, (0.80 - 0.45 * q) * k, (0.30 - 0.27 * q) * k, s.long); gl.drawArrays(gl.TRIANGLE_STRIP, i * 4, 4); });
  }
  end() { this.gl?.getExtension('WEBGL_lose_context')?.loseContext(); }
}

/** Готовая полоска поворота для угла и для полки: рисуется заранее, tools/coins.mjs. */
export const FRAMES = 20;
export const strip = name => `coins/${name}.webp`;
