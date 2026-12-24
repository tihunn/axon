// Всё, что рисует видеокарта: плетёные нити, мыльные пузыри, воздушные шары и узелки. Один холст под блоками.
// Кадр считается только когда что-то изменилось. Не нашлось видеокарты — рисуем простыми линиями.
const VERT = `attribute vec4 p; uniform vec2 V; varying vec2 uv;
void main(){ uv=p.zw; gl_Position=vec4(p.x/V.x*2.-1., 1.-p.y/V.y*2., 0., 1.); }`;

const NOISE = `float h(float n){ return fract(sin(n*91.3458)*47453.5453); }
float ns(float x){ float i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(h(i),h(i+1.),f); }`;

// лента вдоль кривой: u — путь по нити, v — поперёк
const ROPE = `precision highp float;
varying vec2 uv;
uniform float R,A,B,S,L,P,C,G,W,K,Q;   // толщина, прозрачность, яркость, зерно, длина, сколько сплетено, разрыв, свет, волокна, пиксель, сила цвета
uniform vec3 T,C1,C2;                  // цвет вспышки, цвет начала и конца
${NOISE}
void main(){
  float u=uv.x, v=uv.y;
  float mid=L*(.4+.2*h(S)), gap=C*max(mid,L-mid);
  float torn=step(.001,C), grow=step(P,.999);
  float d=min(mix(1e4,P*L-u,grow), mix(1e4,abs(u-mid)-gap,torn));     // сколько осталось до рваного конца
  if(d<0.) discard;
  float fray=1.-smoothstep(0.,34.,d), fade=smoothstep(0.,9.,d);
  vec3 dye=mix(vec3(1.), mix(C1,C2,smoothstep(.12,.88,u/max(L,1.)))*1.22, Q);
  if(W<0.){ float k=(1.-smoothstep(R*.5-K*.5,R*.5+K*.5,abs(v)))*A*fade; gl_FragColor=vec4(dye*mix(.34,.95,B)*k,k); return; }

  float tight=smoothstep(0.,46.,min(u,L-u));
  float w=(ns(u*.011+S*7.)-.5)*R*1.5*tight;                            // шнур не идеально прямой
  float r=R*(.72+.52*ns(u*.034+S)), y=v-w;                             // местами толще, местами тоньше
  float amp=r*(.56+1.9*fray), sr=r*.64;
  float ph=6.28318*u/(5.4*R)+S*5.+(ns(u*.021+S*2.3)-.5)*5.;           // стежки неровные
  float cov=0., lit=0., sum=0.;
  for(int i=0;i<3;i++){
    float f=float(i), a=ph+f*2.0944;
    float open_=(f-1.)*1.25+.35*sin(u*.19+f*2.);                       // рваный конец расходится на пряди
    float q=(y-amp*mix(sin(a),open_,fray*fray))/sr;
    float k=1.-smoothstep(1.-K/sr, 1.+.35*K/sr, abs(q));
    float z=sin(2.*a+.5);                                              // прядь ныряет под соседнюю
    float round_=sqrt(max(0.,1.-q*q));
    float fib=.88+.12*sin(u*2.1/max(R*.22,.6)+(y*2.6)*(z>0.?1.:-1.));
    float s=(.22+.78*round_)*(.7+.3*z)*fib*(.74+.5*ns(u*.055+f*9.7+S));
    float m=k*exp(5.*z);
    lit+=s*m; sum+=m; cov=max(cov,k);
  }
  lit/=max(sum,1e-4);

  float hair=0.;
  if(W>.01) for(int j=0;j<3;j++){
    float f=float(j);
    float env=smoothstep(.42,.8,ns(u*.0062+S*3.1+f*17.3))*tight;       // волокно то прячется в шнуре, то отходит
    float o=(ns(u*.013+S*5.7+f*31.1)-.5)*2.;
    float c=w+o*(r*.8+env*R*(3.+f));
    hair=max(hair,(1.-smoothstep(.2*K,1.05*K,abs(v-c)))*(.16+.5*env));
  }
  float tone=mix(.34,.95,B), thin=hair*W;
  float a=max(cov,thin*(1.-cov)), c=mix(tone*.92,tone*lit*1.25,cov), g=G*exp(-(y*y)/(R*R*7.));
  a*=A*fade; g*=fade;
  gl_FragColor=vec4(dye*c*a+T*g*.55, min(1.,a+g*.18));
}`;

// пузырь, шар, узелок. Форма — расстояние до края: круг или скруглённый прямоугольник, дрожь и шейка к блоку
const FILM = `precision highp float;
varying vec2 uv;
uniform vec2 H;                         // половины ширины и высоты
uniform vec4 N;                         // шейка: где край блока (x,y от центра), половина толщины, мягкость слияния
uniform vec4 Y;                         // дрожь: сила и угол второй волны, сила и угол третьей
uniform vec4 U;                         // вмятина: сила, угол; хвостик шара; раздутость шара 0..1
uniform float Q,K,E,M,F,S;              // скругление, пиксель, время, вид, прозрачность, зерно
uniform vec2 X;                         // край блока, за который пузырь ещё держится: сторона и место
uniform vec3 T;                         // цвет метки
${NOISE}
float ns2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); float a=dot(i,vec2(1.,57.)); return mix(mix(h(a),h(a+1.),f.x),mix(h(a+57.),h(a+58.),f.x),f.y); }
float smin(float a,float b,float k){ float x=clamp(.5+.5*(b-a)/k,0.,1.); return mix(b,a,x)-k*x*(1.-x); }
float shape(vec2 p){
  float th=atan(p.y,p.x);
  float w=Y.x*cos(2.*(th-Y.y))+Y.z*cos(3.*(th-Y.w))+U.x*pow(max(0.,cos(th-U.y)),7.);
  vec2 q=abs(p)-H+Q;
  float d=length(max(q,0.))+min(max(q.x,q.y),0.)-Q-w;
  if(N.z>0.){ vec2 a=N.xy; float t=clamp(dot(p,a)/max(dot(a,a),1.),0.,1.); d=smin(d,length(p-a*t)-N.z,N.w); }
  if(U.z>0.){ vec2 e=(p-vec2(-H.x-3.5*U.z,0.))/vec2(4.2,5.4)/max(U.z,.01); d=smin(d,(length(e)-1.)*4.*U.z,5.); }
  return d;
}
void main(){
  vec2 p=uv; if((p.x-X.y)*X.x<0.) discard;
  float d=shape(p); if(d>3.) discard;
  float in_=1.-smoothstep(-K*.6,K*.6,d);
  if(M>1.5){                                                            // узелок: петля затягивается в комочек
    float ring=abs(length(p-vec2(0.,-H.x))-H.x)-H.y; float k=(1.-smoothstep(-K*.6,K*.6,ring))*F;
    float l=.62+.38*sin(atan(p.y+H.x,p.x)*5.+S*9.); gl_FragColor=vec4(T*l*k,k); return;
  }
  if(in_<=0.) discard;
  float e_=1.2; vec2 n=vec2(shape(p+vec2(e_,0.))-d, shape(p+vec2(0.,e_))-d)/e_;
  float R=min(H.x,H.y), dep=-d, e=clamp(1.-dep/(R*.95),0.,1.);        // 1 на краю, 0 в середине
  vec2 c=p/max(H,vec2(1.));
  if(M<.5){                                                             // мыльная плёнка
    float flow=ns2(p*.045+vec2(E*.35,-E*.6)+S*13.)*.6+ns2(p*.1+vec2(-E*.5,E*.3)+S*7.)*.3;
    float t=1.05+.55*c.y+.75*flow+.85*e*e;                              // толщина: сверху тоньше, снизу толще, и всё течёт
    vec3 ir=.5+.5*cos(6.28318*(t*vec3(1.,1.17,1.36)+vec3(.02,.36,.68)));
    float fres=pow(e,2.4), rim=exp(-dep*dep/3.2);
    ir=mix(vec3(dot(ir,vec3(.33))),ir,.74);                               // спокойнее, чем в жизни: рядом серые блоки
    vec3 col=mix(ir,T*(.5+.8*dot(ir,vec3(.33))),.5)*(.085+.68*fres)+mix(vec3(1.),T,.8)*rim*.7;
    float edge=smoothstep(.60,.70,e)*(1.-smoothstep(.80,.90,e));
    col+=vec3(1.)*edge*smoothstep(.80,.97,dot(n,normalize(vec2(-.62,-.78))))*.85;     // отражение окна
    col+=vec3(.9)*edge*smoothstep(.93,.995,dot(n,normalize(vec2(.66,.75))))*.38;
    float a=clamp(max(col.r,max(col.g,col.b))*.8+.10,0.,1.);
    gl_FragColor=vec4(col*in_*F, a*in_*F); return;
  }
  // резина: чем сильнее растянута, тем светлее и прозрачнее; у горлышка густая
  float z=sqrt(max(0.,1.-min(1.,e*e))); vec3 nn=normalize(vec3(n*(1.-z*.9),z+.12));
  float dif=.5+.5*dot(nn,normalize(vec3(-.45,-.65,.62)));
  float neck=smoothstep(-.35,-1.15,c.x);
  vec3 body=T*(.20+.34*dif)*mix(1.18,.86,neck);
  body+=T*pow(e,3.)*.34*(1.-neck*.5);                                   // свет проходит через край
  float sp=smoothstep(.42,.52,e)*(1.-smoothstep(.66,.80,e))*smoothstep(.72,.97,dot(n,normalize(vec2(-.6,-.8))));
  body+=vec3(1.)*sp*.62+vec3(1.)*exp(-dep*dep/1.6)*.10;
  float a=mix(.98,.86,U.w*(1.-neck));
  gl_FragColor=vec4(body*in_*F, a*in_*F);
}`;

let gl, rope, film, buf, pen, cv, W = 0, H = 0, dpr = 1, data = new Float32Array(4096 * 4), braid = true;
export let plain = false;                                              // видеокарта не помогла, рисуем простой линией
const live = new Map();                                                // нить → её нынешний вид, он плавно идёт к нужному

function program(frag, names) {
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, frag)); gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; for (const n of ['V', ...names]) u[n] = gl.getUniformLocation(p, n);
  return { p, u };
}
export function init(canvas, onBack) {
  cv = canvas;
  const start = () => {
    gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true, powerPreference: 'low-power' });
    if (!gl) { plain = true; pen = canvas.getContext('2d'); return; }
    rope = program(ROPE, ['R', 'A', 'B', 'S', 'L', 'P', 'C', 'G', 'W', 'K', 'Q', 'T', 'C1', 'C2']);
    film = program(FILM, ['H', 'N', 'Y', 'U', 'X', 'Q', 'K', 'E', 'M', 'F', 'S', 'T']);
    buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);
    // первый кадр новым шейдером долгий. Пусть это случится при открытии окна, а не когда вылетает пузырь
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 0, 0, 2, 0, 1, 0, 0, 2, 0, 1, 2, 2, 1, 1]), gl.DYNAMIC_DRAW); for (const x of [rope, film]) { gl.useProgram(x.p); gl.uniform2f(x.u.V, 100, 100); gl.uniform1f(x.u.K, 1); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); } gl.clear(gl.COLOR_BUFFER_BIT);
  };
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); gl = null; });
  canvas.addEventListener('webglcontextrestored', () => { start(); size(W, H); onBack(); });
  start();
}
export function size(w, h) { W = w; H = h; dpr = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); gl?.viewport(0, 0, cv.width, cv.height); }
export const setBraid = on => { braid = on; };

// ---- вид нити ----
const KEYS = ['r', 'a', 'b', 'q', 'prog', 'cut', 'glow', 'hair'], TAU = { r: 140, a: 160, b: 160, q: 260, prog: 0, cut: 0, glow: 260, hair: 200 };
export function look(id, to, first = null) {
  let t = live.get(id);
  if (!t) { t = { now: { ...to, ...first }, to: {}, c1: to.c1, c2: to.c2, seed: to.seed }; live.set(id, t); }
  Object.assign(t.to, to); if (to.c1) { t.c1 = to.c1; t.c2 = to.c2; }
  t.used = true; return t;
}
export const known = id => live.has(id);
export const forget = id => live.delete(id);
export function rename(a, b) { const t = live.get(a); if (t && !live.has(b)) { live.set(b, t); live.delete(a); } }
/** Вспышка: свет скачком вверх, потом сам гаснет. */
export function flash(id, tint, g = 1.6) { const t = live.get(id); if (t) { t.tint = tint; t.now.glow = g; } }
/** Шаг ко всем целям. true — ещё не дошли. */
export function step(dt) {
  let busy = false;
  for (const [id, t] of live) {
    if (!t.used) { live.delete(id); continue; }
    for (const k of KEYS) {
      const a = t.now[k], b = t.to[k];
      if (a === b) continue;
      let n;
      if (k === 'prog') n = Math.min(b, a + dt / (t.to.weave || 700) * (1.25 - 0.5 * a));
      else if (k === 'cut') n = b > a ? Math.min(b, a + dt / 420) : b;
      else n = a + (b - a) * (1 - Math.exp(-dt / TAU[k]));
      if (Math.abs(n - b) < 0.004) n = b; else busy = true;
      t.now[k] = n;
    }
    t.used = false;
  }
  return busy;
}

// ---- кривые ----
const bez = (c, t) => { const u = 1 - t, a = u * u * u, b = 3 * u * u * t, d = 3 * u * t * t, e = t * t * t; return [a * c[0] + b * c[2] + d * c[4] + e * c[6], a * c[1] + b * c[3] + d * c[5] + e * c[7]]; };
/** Кривая между двумя точками с лёгким провисом. Концы выходят по горизонтали. */
export function curve(x1, y1, x2, y2, sag = 0.05, side = Math.sign(x2 - x1) || 1) {
  const dx = Math.abs(x2 - x1), dist = Math.hypot(dx, y2 - y1), back = (x2 - x1) * side < 0, k = back ? Math.min(60 + dx * 0.4, 220) : Math.min(Math.max(dx * 0.5, Math.min(dist * 0.3, 40)), 190), drop = dist * sag;
  return [x1, y1, x1 + side * k, y1 + drop, x2 - side * k, y2 + drop, x2, y2];
}
/** Точки кривой. slack — сколько лишней нити висит волной, пока пузырь летит. */
export function points(c, slack = 0, phase = 0) {
  const rough = Math.hypot(c[6] - c[0], c[7] - c[1]), n = Math.max(10, Math.min(56, Math.ceil(rough / (slack ? 9 : 16)))), out = new Float32Array((n + 1) * 2);
  for (let i = 0; i <= n; i++) {
    const t = i / n; let [x, y] = bez(c, t);
    if (slack) { const e = Math.sin(Math.PI * t), dx = c[6] - c[0], dy = c[7] - c[1], l = Math.hypot(dx, dy) || 1, s = slack * e * Math.sin(t * 8.5 + phase); x += -dy / l * s; y += dx / l * s + slack * 0.5 * e; }
    out[i * 2] = x; out[i * 2 + 1] = y;
  }
  return out;
}
export const pointAt = (c, t) => { const [x, y] = bez(c, t); return { x, y }; };
export function distance(c, x, y) { let m = 1e9; for (let i = 0; i <= 28; i++) { const [a, b] = bez(c, i / 28); m = Math.min(m, Math.hypot(a - x, b - y)); } return m; }

// ---- кадр ----
const room = need => { if (need > data.length) { const d = new Float32Array(Math.max(need, data.length * 2)); d.set(data); data = d; } };
/** threads: [{ id, pts }], films: [{ x, y, hw, hh, round, kind, tint, fade, seed, … }] — всё в пикселях окна. */
export function draw(threads, films, time) {
  if (plain || !gl) return drawPlain(threads, films);
  gl.clear(gl.COLOR_BUFFER_BIT);
  let n = 0; const runs = [];
  for (const { id, pts } of threads) {
    const t = live.get(id); if (!t || t.now.a < 0.004) continue;
    const s = t.now, full = braid && s.hair > 0.01, hw = full ? s.r * 6 + 4 : s.r * 2.6 + 3, m = pts.length / 2, from = n;
    room((n + m * 2) * 4);
    let len = 0;
    for (let i = 0; i < m; i++) {
      const x = pts[i * 2], y = pts[i * 2 + 1], a = Math.max(0, i - 1), b = Math.min(m - 1, i + 1);
      if (i) len += Math.hypot(x - pts[i * 2 - 2], y - pts[i * 2 - 1]);
      const tx = pts[b * 2] - pts[a * 2], ty = pts[b * 2 + 1] - pts[a * 2 + 1], l = Math.hypot(tx, ty) || 1, nx = -ty / l * hw, ny = tx / l * hw;
      data.set([x - nx, y - ny, len, -hw, x + nx, y + ny, len, hw], n * 4); n += 2;
    }
    runs.push([from, n - from, t, len]);
  }
  const quads = n;
  for (const f of films) { const p = 26, x0 = -f.hw - p + Math.min(0, f.nx ?? 0), x1 = f.hw + p + Math.max(0, f.nx ?? 0), y = f.hh + p; room((n + 4) * 4); data.set([f.x + x0, f.y - y, x0, -y, f.x + x1, f.y - y, x1, -y, f.x + x0, f.y + y, x0, y, f.x + x1, f.y + y, x1, y], n * 4); n += 4; }
  if (!n) return;
  gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, n * 4), gl.DYNAMIC_DRAW);
  if (runs.length) {
    const u = rope.u; gl.useProgram(rope.p); gl.uniform2f(u.V, W, H); gl.uniform1f(u.K, 1 / dpr);
    for (const [from, count, t, len] of runs) {
      const s = t.now;
      gl.uniform1f(u.R, s.r); gl.uniform1f(u.A, s.a); gl.uniform1f(u.B, s.b); gl.uniform1f(u.S, t.seed); gl.uniform1f(u.L, len); gl.uniform1f(u.P, s.prog); gl.uniform1f(u.C, s.cut); gl.uniform1f(u.G, s.glow); gl.uniform1f(u.W, braid ? s.hair : -1); gl.uniform1f(u.Q, s.q || 0);
      gl.uniform3fv(u.T, t.tint || [1, 1, 1]); gl.uniform3fv(u.C1, t.c1 || [1, 1, 1]); gl.uniform3fv(u.C2, t.c2 || [1, 1, 1]);
      gl.drawArrays(gl.TRIANGLE_STRIP, from, count);
    }
  }
  if (films.length) {
    const u = film.u; gl.useProgram(film.p); gl.uniform2f(u.V, W, H); gl.uniform1f(u.K, 1 / dpr); gl.uniform1f(u.E, (time / 1000) % 1000);
    films.forEach((f, i) => {
      gl.uniform2f(u.H, f.hw, f.hh); gl.uniform1f(u.Q, f.round); gl.uniform1f(u.M, f.kind); gl.uniform1f(u.F, f.fade); gl.uniform1f(u.S, f.seed); gl.uniform3fv(u.T, f.tint);
      gl.uniform4f(u.N, f.nx || 0, f.ny || 0, f.neck || 0, f.soft || 8); gl.uniform4f(u.Y, f.a2 || 0, f.p2 || 0, f.a3 || 0, f.p3 || 0); gl.uniform4f(u.U, f.dent || 0, f.pd || 0, f.tail || 0, f.puff ?? 1); gl.uniform2f(u.X, f.side || 0, f.wall || 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, quads + i * 4, 4);
    });
  }
}
function drawPlain(threads, films) {
  if (!pen) return;
  pen.setTransform(dpr, 0, 0, dpr, 0, 0); pen.clearRect(0, 0, W, H); pen.lineCap = 'round';
  for (const { id, pts } of threads) {
    const t = live.get(id); if (!t) continue; const s = t.now, g = Math.round(90 + 150 * s.b), c = (t.c1 || [1, 1, 1]).map(v => Math.round(g * (1 - (s.q || 0)) + 255 * v * (s.q || 0)));
    pen.globalAlpha = s.a * (1 - s.cut); pen.lineWidth = s.r * 0.9; pen.strokeStyle = `rgb(${c})`; pen.beginPath();
    const m = Math.max(2, Math.round(pts.length / 2 * s.prog)); for (let i = 0; i < m; i++) i ? pen.lineTo(pts[i * 2], pts[i * 2 + 1]) : pen.moveTo(pts[0], pts[1]);
    pen.stroke();
  }
  for (const f of films) { if (f.kind > 1) continue; pen.globalAlpha = f.fade; pen.lineWidth = 1.5; pen.strokeStyle = `rgb(${f.tint.map(v => Math.round(v * 255))})`; pen.beginPath(); pen.roundRect(f.x - f.hw, f.y - f.hh, f.hw * 2, f.hh * 2, f.round); pen.stroke(); }
  pen.globalAlpha = 1;
}
