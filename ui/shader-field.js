/**
 * Living Relativistic Obsidian Optical Field (`ui/shader-field.js`).
 *
 * Custom WebGL2 GLSL single-pass fullscreen shader rendering:
 *   - Pitch-obsidian refractive caustics & gravitational lensing around a living singularity
 *   - Harmonic astrolabe coordinate arcs & precision architectural micro-grid
 *   - Twin counter-rotating Cryo-Cyan (#6ef7e6) & Quantum-Magenta (#ff3d9a) standing waves in Duel Mode
 *   - Real physical shockwaves triggered on spark ignition & pointer gravity inertia
 *   - Zero-bloat auto-pause when canvas is hidden, capped DPR <= 1.5, graceful Canvas2D fallback.
 */

const VERT_SRC = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
void main() {
  gl_Position = vec4(POS[gl_VertexID], 0.0, 1.0);
}`;

const FRAG_SRC = `#version 300 es
precision highp float;

uniform vec2 u_res;
uniform float u_time;
uniform vec2 u_mouse;
uniform float u_energy;
uniform float u_duel;
uniform vec3 u_accent;
uniform vec4 u_shock; // xy = origin (0..1), z = age (sec), w = isDuel (0/1)

out vec4 fragColor;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = rot * p * 2.02;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  float aspect = u_res.x / max(u_res.y, 1.0);

  // Focal singularity sits in upper-center astrolabe crown
  vec2 center = vec2(0.5, 0.62);
  vec2 mouseShift = (u_mouse - 0.5) * 0.045;
  vec2 c = center + mouseShift;

  vec2 p = (uv - c) * vec2(aspect, 1.0);
  float r = length(p);
  float ang = atan(p.y, p.x);

  // Gravitational warp near focal singularity
  float warp = 0.018 / (r + 0.14);
  vec2 wp = p * (1.0 - warp * (0.6 + u_energy * 0.7));

  float t = u_time * (0.28 + u_energy * 0.52);

  // Deep obsidian volumetric nebula caustics
  float n1 = fbm(wp * 3.1 + vec2(t * 0.16, -t * 0.11));
  float n2 = fbm(wp * 5.6 - vec2(t * 0.21, t * 0.14) + n1 * 0.85);
  float caustic = pow(clamp(1.0 - abs(n1 - n2) * 3.2, 0.0, 1.0), 3.0);

  vec3 col = vec3(0.018, 0.016, 0.036); // #050409 obsidian bedrock
  vec3 violet = vec3(0.32, 0.18, 0.74);
  vec3 cyan = u_accent;
  vec3 magenta = vec3(1.0, 0.24, 0.60);

  // Atmospheric volumetric glow
  float nebula = smoothstep(0.95, 0.04, r) * (0.22 + 0.24 * u_energy);
  col += mix(violet, cyan, 0.35 + 0.35 * sin(t * 0.4 + n1 * 3.0)) * nebula * (0.45 + 0.65 * n2);
  col += mix(cyan, magenta, u_duel * 0.75) * caustic * smoothstep(0.85, 0.05, r) * (0.14 + u_energy * 0.22);

  // Subtle architectural coordinate reticle grid
  vec2 gp = abs(fract((uv - c) * vec2(aspect, 1.0) * 14.0 + 0.5) - 0.5) / (fwidth((uv - c) * vec2(aspect, 1.0) * 14.0) + 1e-4);
  float gridLine = 1.0 - min(min(gp.x, gp.y), 1.0);
  float gridFade = smoothstep(0.95, 0.10, r) * 0.042;
  col += mix(vec3(0.48, 0.42, 0.88), magenta, u_duel * 0.5) * gridLine * gridFade;

  // Precision concentric harmonic astrolabe rings
  float radii[4] = float[4](0.125, 0.235, 0.365, 0.50);
  for (int i = 0; i < 4; i++) {
    float rr = radii[i] + sin(t * 1.1 + float(i) * 1.35) * (0.002 + u_energy * 0.005);
    float d = abs(r - rr);
    float ring = smoothstep(0.0026, 0.0005, d);
    // Segmented harmonic ticks on rings 1 & 3
    float dash = 1.0;
    if (i == 1) dash = smoothstep(-0.1, 0.2, sin(ang * 24.0 + t * 0.6));
    if (i == 2) dash = smoothstep(0.15, 0.45, sin(ang * 12.0 - t * 0.45));
    if (i == 3) dash = smoothstep(-0.35, 0.0, sin(ang * 36.0 + t * 0.22));
    vec3 rc = (i == 0) ? cyan : (i == 3) ? vec3(0.35, 0.72, 0.92) : mix(violet * 1.4, magenta, u_duel * 0.68);
    col += rc * ring * dash * (i == 0 ? 0.44 : 0.25 + u_energy * 0.16);
  }

  // Twin counter-rotating Quantum Duel interference arcs
  if (u_duel > 0.02 || u_energy > 0.5) {
    float weight = max(u_duel, smoothstep(0.45, 0.95, u_energy) * 0.7);
    float arcR = 0.18 + sin(t * 2.0) * 0.004;
    float arcBand = smoothstep(0.007, 0.001, abs(r - arcR));
    float a1 = smoothstep(0.1, 0.75, sin(ang - t * 1.8));
    float a2 = smoothstep(0.1, 0.75, sin(ang + 3.14159 - t * 1.8));
    col += cyan * arcBand * a1 * 0.65 * weight;
    col += magenta * arcBand * a2 * 0.75 * weight;
  }

  // Central faceted diamond singularity + chromatic halo
  float rotA = t * 0.35;
  mat2 rotM = mat2(cos(rotA), -sin(rotA), sin(rotA), cos(rotA));
  vec2 dp = rotM * p;
  float diam = abs(dp.x) + abs(dp.y);
  float coreSize = 0.036 + sin(t * 2.1) * (0.003 + u_energy * 0.004);
  float coreEdge = smoothstep(0.0035, 0.0007, abs(diam - coreSize));
  float coreFill = smoothstep(coreSize, 0.0, diam);
  float coreHalo = exp(-r * (10.5 - u_energy * 3.0));
  vec3 coreCol = mix(cyan, magenta, u_duel * 0.62);
  col += coreCol * coreHalo * (0.34 + u_energy * 0.28);
  col += coreCol * coreFill * 0.18;
  col += mix(vec3(1.0), coreCol, 0.35) * coreEdge * 0.85;

  // Expanding optical shockwave on spark ignition
  if (u_shock.z > 0.0 && u_shock.z < 2.2) {
    vec2 sp = (uv - u_shock.xy) * vec2(aspect, 1.0);
    float sr = length(sp);
    float waveR = u_shock.z * 0.68;
    float fade = exp(-u_shock.z * 1.85);
    float ringW = smoothstep(0.028, 0.002, abs(sr - waveR));
    vec3 sc = mix(cyan, magenta, u_shock.w);
    col += sc * ringW * fade * 0.95;
  }

  // Subtle pointer caustic lens
  vec2 mp = (uv - u_mouse) * vec2(aspect, 1.0);
  float mr = length(mp);
  col += mix(cyan, magenta, u_duel * 0.5) * exp(-mr * 9.0) * 0.09;

  // Fine obsidian starlight dust
  vec2 starCell = floor(uv * vec2(aspect, 1.0) * 58.0);
  float rnd = hash21(starCell);
  if (rnd > 0.992) {
    vec2 local = fract(uv * vec2(aspect, 1.0) * 58.0) - 0.5;
    float twinkle = 0.55 + 0.45 * sin(u_time * 1.8 + rnd * 90.0);
    float star = smoothstep(0.18, 0.02, length(local)) * twinkle * 0.42;
    col += mix(vec3(0.75, 0.95, 1.0), magenta, step(0.996, rnd) * 0.6) * star;
  }

  // Vignette to frame dialogue & chrome smoothly
  float vig = smoothstep(1.25, 0.22, r);
  col *= (0.48 + 0.52 * vig);

  fragColor = vec4(col, 1.0);
}`;

function hexToRgb01(hex) {
  const clean = String(hex || "#6ef7e6").replace("#", "");
  if (clean.length !== 6) return [0.43, 0.97, 0.9];
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
}

function compileShader(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    gl.deleteShader(s);
    return null;
  }
  return s;
}

export function mountObsidianField(canvas) {
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "low-power" });

  let targetEnergy = 0.22;
  let energy = 0.22;
  let targetDuel = 0;
  let duel = 0;
  let accent = hexToRgb01("#6ef7e6");
  let targetMouseX = 0.5;
  let targetMouseY = 0.56;
  let mouseX = 0.5;
  let mouseY = 0.56;
  let shock = { x: 0.5, y: 0.5, startMs: -99999, isDuel: 0 };

  const parent = canvas.parentElement || canvas;
  parent.addEventListener("pointermove", (ev) => {
    const r = canvas.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      targetMouseX = Math.max(0.05, Math.min(0.95, (ev.clientX - r.left) / r.width));
      targetMouseY = Math.max(0.05, Math.min(0.95, 1.0 - (ev.clientY - r.top) / r.height));
    }
  });

  // Fallback Canvas2D if WebGL2 fails
  if (!gl) {
    const ctx = canvas.getContext("2d");
    let t = 0;
    function drawFallback() {
      requestAnimationFrame(drawFallback);
      const rect = canvas.getBoundingClientRect();
      if (!ctx || rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      const w = Math.round(rect.width * dpr);
      const h = Math.round(rect.height * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      t += 0.016;
      const cw = rect.width;
      const ch = rect.height;
      const bg = ctx.createRadialGradient(cw * 0.5, ch * 0.44, 12, cw * 0.5, ch * 0.44, Math.max(cw, ch) * 0.72);
      bg.addColorStop(0, targetDuel > 0.5 ? "#210d2e" : "#110d26");
      bg.addColorStop(0.55, "#070611");
      bg.addColorStop(1, "#04040a");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, cw, ch);
      const cx = cw * 0.5;
      const cy = ch * 0.44;
      const R = Math.min(cw, ch) * 0.42;
      ctx.strokeStyle = targetDuel > 0.5 ? "rgba(255,61,154,0.28)" : "rgba(110,247,230,0.26)";
      ctx.lineWidth = 1.2;
      for (let i = 1; i <= 3; i++) {
        ctx.beginPath();
        ctx.arc(cx, cy, R * (i * 0.32) + Math.sin(t + i) * 3, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    requestAnimationFrame(drawFallback);
    return {
      setState(opts = {}) {
        targetEnergy = Math.max(0.15, Math.min(1, opts.intensity ?? 0.22));
        targetDuel = opts.duelArmed ? 1 : 0;
        if (opts.accentHex) accent = hexToRgb01(opts.accentHex);
      },
      pulseShockwave(_color, isDuel = false) {
        shock = { x: 0.5, y: 0.56, startMs: performance.now(), isDuel: isDuel ? 1 : 0 };
      },
    };
  }

  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.useProgram(prog);

  const uRes = gl.getUniformLocation(prog, "u_res");
  const uTime = gl.getUniformLocation(prog, "u_time");
  const uMouse = gl.getUniformLocation(prog, "u_mouse");
  const uEnergy = gl.getUniformLocation(prog, "u_energy");
  const uDuel = gl.getUniformLocation(prog, "u_duel");
  const uAccent = gl.getUniformLocation(prog, "u_accent");
  const uShock = gl.getUniformLocation(prog, "u_shock");

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const t0 = performance.now();

  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;

    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const w = Math.round(rect.width * dpr);
    const h = Math.round(rect.height * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }

    // Smooth physical damping
    energy += (targetEnergy - energy) * 0.06;
    duel += (targetDuel - duel) * 0.07;
    mouseX += (targetMouseX - mouseX) * 0.07;
    mouseY += (targetMouseY - mouseY) * 0.07;

    const sec = (now - t0) * 0.001;
    const shockAge = (now - shock.startMs) * 0.001;

    gl.uniform2f(uRes, w, h);
    gl.uniform1f(uTime, sec);
    gl.uniform2f(uMouse, mouseX, mouseY);
    gl.uniform1f(uEnergy, energy);
    gl.uniform1f(uDuel, duel);
    gl.uniform3f(uAccent, accent[0], accent[1], accent[2]);
    gl.uniform4f(uShock, shock.x, shock.y, shockAge >= 0 && shockAge < 2.2 ? shockAge : -1.0, shock.isDuel);

    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  requestAnimationFrame(frame);

  return {
    setState(opts = {}) {
      targetEnergy = Math.max(0.15, Math.min(1, opts.intensity ?? 0.22));
      targetDuel = opts.duelArmed ? 1 : 0;
      if (opts.accentHex) accent = hexToRgb01(opts.accentHex);
    },
    pulseShockwave(isDuel = false) {
      shock = { x: 0.5, y: 0.24, startMs: performance.now(), isDuel: isDuel ? 1 : 0 };
    },
  };
}
