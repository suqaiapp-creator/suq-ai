import { VERT, FRAG } from "./shader";
import { buildWorld, makeCamera } from "./world";

/* مرحلة العرض ثلاثية الأبعاد (WebGL2): تُنشأ مرة لكل تصميم، وترسم pass 0 (البيئة) ثم pass 1 (المنتج) بأي كاميرا. */
export function createStage3D(plan, productImage, { scale = 1, makeCanvas = null, samples = 14 } = {}) {
  createStage3D.lastError = null;
  if (typeof document === "undefined") return null;
  const world = buildWorld(plan);
  const W = Math.max(64, Math.round(plan.W * scale)), H = Math.max(64, Math.round(plan.H * scale));
  const canvas = document.createElement("canvas"); canvas.width = W; canvas.height = H;
  let gl = null;
  try { gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true, powerPreference: "high-performance" }); } catch { gl = null; }
  if (!gl) { createStage3D.lastError = "webgl2_unavailable"; return null; }
  const dbg = gl.getExtension("WEBGL_debug_renderer_info");
  const gpu = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : "unknown";

  const compile = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(s); gl.deleteShader(s); throw new Error("shader: " + log); } return s; };
  let prog;
  try {
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.bindAttribLocation(prog, 0, "aPos"); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error("link: " + gl.getProgramInfoLog(prog));
  } catch (e) { console.error("STUDIO3D", e.message); createStage3D.lastError = String(e.message).slice(0, 160); return null; }
  gl.useProgram(prog);

  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  // صورة المنتج → نسيج (عبر canvas 2D لأن UNPACK_FLIP_Y لا يعمل مع ImageBitmap)
  const iw = productImage.naturalWidth || productImage.width, ih = productImage.naturalHeight || productImage.height;
  const k = Math.min(1, 1600 / Math.max(iw, ih));
  const tw = Math.max(2, Math.round(iw * k)), th = Math.max(2, Math.round(ih * k));
  const tc = document.createElement("canvas"); tc.width = tw; tc.height = th;
  tc.getContext("2d").drawImage(productImage, 0, 0, tw, th);
  const tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tc);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const loc = {}; const L = (n) => (loc[n] ??= gl.getUniformLocation(prog, n));
  const f1 = (n, v) => gl.uniform1f(L(n), v), i1 = (n, v) => gl.uniform1i(L(n), v), v2 = (n, a) => gl.uniform2f(L(n), a[0], a[1]), v3 = (n, a) => gl.uniform3f(L(n), a[0], a[1], a[2]);
  i1("uProd", 0); f1("uSink", world.sink || 0);
  // ثوابت العالم
  v3("uWallA", world.wallA); v3("uWallB", world.wallB); v3("uFloorCol", world.floorCol); v3("uTone", world.tone); v3("uVein", world.vein); v3("uPedCol", world.pedCol); v3("uAccent", world.accent);
  v3("uLightPos", world.lightPos); f1("uLightR", world.lightR); v3("uKeyCol", world.keyCol); v3("uSpotDir", world.spotDir); f1("uSpot", world.spot);
  i1("uKind", world.kind); i1("uWallStyle", world.wallStyle); i1("uGoboType", world.goboType); i1("uPedMat", world.pedMat); i1("uMat", world.mat); i1("uPed", world.ped); v3("uPedSize", world.pedSize); f1("uFloorY", world.floorY); f1("uWallZ", world.wallZ);
  v2("uProdSize", world.prodSize); v2("uBase", world.base); f1("uDark", world.dark); f1("uReflect", world.reflect); f1("uGobo", world.gobo); f1("uTexScale", world.texScale);
  i1("uKS", samples); v3("uGradeTint", world.gradeTint); f1("uGradeCon", world.gradeCon); f1("uSeed", world.seed); f1("uGrain", 0.012); f1("uRimK", world.dark ? 1.25 : 1.0); v2("uRes", [W, H]);
  gl.viewport(0, 0, W, H);

  const stage = {
    canvas, world, width: W, height: H, lost: false, gpu, samples,
    /** pass: 0 بيئة، 1 منتج، 2 الاثنان. anim: حركة الكاميرا. fx: { exposure, glint, blur } */
    render(pass, anim = {}, fx = {}) {
      if (stage.lost) return false;
      const cam = makeCamera(world, anim);
      i1("uPass", pass);
      const ls = fx.lightShift || [0, 0, 0]; v3("uLightPos", [world.lightPos[0] + ls[0], world.lightPos[1] + ls[1], world.lightPos[2] + ls[2]]);
      f1("uReflFadeY", (world.reflFadeY || 0) * scale);
      v3("uCamPos", cam.C); v3("uCamF", cam.F); v3("uCamR", cam.R); v3("uCamU", cam.U); f1("uFocal", world.f * scale); v2("uPP", [cam.pp[0] * scale, cam.pp[1] * scale]);
      v3("uPN", cam.N);
      f1("uExposure", fx.exposure ?? 1); { const gt = fx.tint ? fx.tint.map((v, i) => v * world.gradeTint[i]) : world.gradeTint; v3("uGradeTint", gt); } f1("uGlint", fx.glint ?? 0); f1("uBlur", fx.blur ?? 0); f1("uTime", fx.time ?? 0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    },
    dispose() { try { gl.deleteTexture(tex); gl.deleteProgram(prog); const e = gl.getExtension("WEBGL_lose_context"); e && e.loseContext(); } catch {} },
  };
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); stage.lost = true; });
  return stage;
}
