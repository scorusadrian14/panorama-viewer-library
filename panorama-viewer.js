/*!
 * PanoramaViewer.js
 * A dependency-free WebGL 360° panorama viewer.
 * No external libraries, no CDN — safe to self-host anywhere.
 *
 * USAGE
 * -----
 * 1. Include panorama-viewer.css and panorama-viewer.js in your page.
 * 2. Add markup:
 *      <div class="pano-viewer">
 *        <img class="pano-source" src="your-image.jpg" alt="360 panorama" style="display:none;">
 *        <canvas class="pano-canvas"></canvas>
 *      </div>
 * 3a. Auto-init (default): every .pano-viewer on the page is initialized
 *     automatically once the DOM is ready. Nothing else to do.
 * 3b. Manual init (optional): if you'd rather control this yourself,
 *     e.g. for dynamically-added elements:
 *
 *       const instance = PanoramaViewer.init(document.querySelector('#myPano'), {
 *         fov: 75,          // initial field of view in degrees
 *         minFov: 20,       // how far the user can zoom in
 *         maxFov: 100,      // how far the user can zoom out
 *         showHint: true    // show the "drag to look around" hint
 *       });
 *
 *       // Later, if needed:
 *       instance.destroy();
 *
 * To disable auto-init entirely (e.g. you want full manual control),
 * set window.PANORAMA_VIEWER_NO_AUTOINIT = true before this script loads.
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PanoramaViewer = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DEFAULTS = {
    fov: 75,          // degrees
    minFov: 20,        // degrees
    maxFov: 100,        // degrees
    showHint: true,
    hintText: 'Drag to look around · Scroll to zoom'
  };

  function initOne(container, userOptions) {
    if (!container) {
      console.error('PanoramaViewer.init: no container element provided.');
      return null;
    }
    if (container.__panoramaViewerInstance) {
      // Already initialized — return the existing instance rather than double-init.
      return container.__panoramaViewerInstance;
    }

    const options = Object.assign({}, DEFAULTS, userOptions);

    container.classList.add('pano-viewer');

    let canvas = container.querySelector('.pano-canvas');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.className = 'pano-canvas';
      container.appendChild(canvas);
    }

    const panoImg = container.querySelector('.pano-source, img');
    if (!panoImg) {
      console.error('PanoramaViewer.init: no <img class="pano-source"> found inside container.', container);
      return null;
    }

    if (options.showHint && !container.querySelector('.pano-hint')) {
      const hint = document.createElement('div');
      hint.className = 'pano-hint';
      hint.textContent = options.hintText;
      container.appendChild(hint);
    }

    const gl = canvas.getContext('webgl');
    if (!gl) {
      container.innerHTML = '<p style="color:white;padding:20px;">WebGL not supported in this browser.</p>';
      return null;
    }

    let destroyed = false;

    // ---- Resize canvas to match container (DPI-aware for sharpness) ----
    function resizeCanvas() {
      const dpr = window.devicePixelRatio || 1;
      const displayWidth = Math.round(container.clientWidth * dpr);
      const displayHeight = Math.round(container.clientHeight * dpr);
      if (canvas.width !== displayWidth || canvas.height !== displayHeight) {
        canvas.width = displayWidth;
        canvas.height = displayHeight;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    window.addEventListener('resize', resizeCanvas);
    resizeCanvas();

    // ---- Shaders ----
    const vertexShaderSrc = `
      attribute vec3 aPosition;
      attribute vec2 aTexCoord;
      uniform mat4 uProjection;
      uniform mat4 uView;
      varying vec2 vTexCoord;
      void main() {
        gl_Position = uProjection * uView * vec4(aPosition, 1.0);
        vTexCoord = aTexCoord;
      }
    `;
    const fragmentShaderSrc = `
      precision mediump float;
      varying vec2 vTexCoord;
      uniform sampler2D uTexture;
      void main() {
        gl_FragColor = texture2D(uTexture, vTexCoord);
      }
    `;

    function compileShader(type, source) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        console.error(gl.getShaderInfoLog(shader));
      }
      return shader;
    }

    const vertexShader = compileShader(gl.VERTEX_SHADER, vertexShaderSrc);
    const fragmentShader = compileShader(gl.FRAGMENT_SHADER, fragmentShaderSrc);
    const program = gl.createProgram();
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);
    gl.useProgram(program);

    // ---- Sphere mesh ----
    function buildSphere(radius, latBands, lonBands) {
      const positions = [];
      const texCoords = [];
      const indices = [];

      for (let lat = 0; lat <= latBands; lat++) {
        const theta = lat * Math.PI / latBands;
        const sinTheta = Math.sin(theta);
        const cosTheta = Math.cos(theta);

        for (let lon = 0; lon <= lonBands; lon++) {
          const phi = lon * 2 * Math.PI / lonBands;
          const sinPhi = Math.sin(phi);
          const cosPhi = Math.cos(phi);

          const x = cosPhi * sinTheta;
          const y = cosTheta;
          const z = sinPhi * sinTheta;

          positions.push(radius * x, radius * y, radius * z);
          texCoords.push(1 - (lon / lonBands), lat / latBands);
        }
      }

      for (let lat = 0; lat < latBands; lat++) {
        for (let lon = 0; lon < lonBands; lon++) {
          const first = lat * (lonBands + 1) + lon;
          const second = first + lonBands + 1;
          indices.push(first, second, first + 1);
          indices.push(second, second + 1, first + 1);
        }
      }

      return { positions, texCoords, indices };
    }

    const sphere = buildSphere(50, 40, 40);

    const positionBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(sphere.positions), gl.STATIC_DRAW);

    const texCoordBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, texCoordBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(sphere.texCoords), gl.STATIC_DRAW);

    const indexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(sphere.indices), gl.STATIC_DRAW);

    const aPosition = gl.getAttribLocation(program, 'aPosition');
    gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
    gl.enableVertexAttribArray(aPosition);
    gl.vertexAttribPointer(aPosition, 3, gl.FLOAT, false, 0, 0);

    const aTexCoord = gl.getAttribLocation(program, 'aTexCoord');
    gl.bindBuffer(gl.ARRAY_BUFFER, texCoordBuffer);
    gl.enableVertexAttribArray(aTexCoord);
    gl.vertexAttribPointer(aTexCoord, 2, gl.FLOAT, false, 0, 0);

    // ---- Texture ----
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([80, 80, 80, 255]));

    function isPowerOf2(value) {
      return (value & (value - 1)) === 0;
    }

    function loadTexture() {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, panoImg);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      if (isPowerOf2(panoImg.naturalWidth) && isPowerOf2(panoImg.naturalHeight)) {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.generateMipmap(gl.TEXTURE_2D);
      } else {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        console.warn(
          'PanoramaViewer: image is ' + panoImg.naturalWidth + 'x' + panoImg.naturalHeight +
          ' (not power-of-2). Mipmapping disabled — for best sharpness, use dimensions like 4096x2048 or 8192x4096.'
        );
      }
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      const anisoExt = gl.getExtension('EXT_texture_filter_anisotropic') ||
                        gl.getExtension('MOZ_EXT_texture_filter_anisotropic') ||
                        gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
      if (anisoExt) {
        const max = gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
        gl.texParameterf(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT, max);
      }
    }

    if (panoImg.complete && panoImg.naturalWidth !== 0) {
      loadTexture();
    } else {
      panoImg.addEventListener('load', loadTexture);
      panoImg.addEventListener('error', function () {
        console.error('PanoramaViewer: failed to load image:', panoImg.src);
      });
    }

    // ---- Matrix helpers ----
    function perspective(fovy, aspect, near, far) {
      const f = 1.0 / Math.tan(fovy / 2);
      const nf = 1 / (near - far);
      return new Float32Array([
        f / aspect, 0, 0, 0,
        0, f, 0, 0,
        0, 0, (far + near) * nf, -1,
        0, 0, 2 * far * near * nf, 0
      ]);
    }

    function lookAtDirection(yaw, pitch) {
      const cosP = Math.cos(pitch), sinP = Math.sin(pitch);
      const cosY = Math.cos(yaw), sinY = Math.sin(yaw);

      const m = new Float32Array(16);
      m[0] = cosY;   m[1] = sinY * sinP;  m[2] = sinY * cosP;   m[3] = 0;
      m[4] = 0;      m[5] = cosP;         m[6] = -sinP;         m[7] = 0;
      m[8] = -sinY;  m[9] = cosY * sinP;  m[10] = cosY * cosP;  m[11] = 0;
      m[12] = 0;     m[13] = 0;           m[14] = 0;            m[15] = 1;
      return m;
    }

    const uProjection = gl.getUniformLocation(program, 'uProjection');
    const uView = gl.getUniformLocation(program, 'uView');
    const uTexture = gl.getUniformLocation(program, 'uTexture');

    // ---- Camera state ----
    let yaw = 0;
    let pitch = 0;
    let fov = options.fov * Math.PI / 180;
    const MIN_FOV = options.minFov * Math.PI / 180;
    const MAX_FOV = options.maxFov * Math.PI / 180;
    const MAX_PITCH = Math.PI / 2 - 0.01;

    // ---- Mouse drag ----
    let isDragging = false;
    let lastX = 0, lastY = 0;

    function onMouseDown(e) {
      isDragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      container.classList.add('dragging');
    }
    function onMouseUp() {
      isDragging = false;
      container.classList.remove('dragging');
    }
    function onMouseMove(e) {
      if (!isDragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      yaw -= dx * 0.005;
      pitch += dy * 0.005;
      pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pitch));
    }

    function onTouchStart(e) {
      isDragging = true;
      lastX = e.touches[0].clientX;
      lastY = e.touches[0].clientY;
    }
    function onTouchEnd() {
      isDragging = false;
    }
    function onTouchMove(e) {
      if (!isDragging) return;
      const dx = e.touches[0].clientX - lastX;
      const dy = e.touches[0].clientY - lastY;
      lastX = e.touches[0].clientX;
      lastY = e.touches[0].clientY;
      yaw -= dx * 0.005;
      pitch += dy * 0.005;
      pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pitch));
    }

    function onWheel(e) {
      e.preventDefault();
      fov += e.deltaY * 0.0005;
      fov = Math.max(MIN_FOV, Math.min(MAX_FOV, fov));
    }

    container.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);
    container.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd);
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    container.addEventListener('wheel', onWheel, { passive: false });

    // ---- Render loop ----
    let rafId;
    function render() {
      if (destroyed) return;
      resizeCanvas();
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);

      const aspect = canvas.width / canvas.height;
      gl.uniformMatrix4fv(uProjection, false, perspective(fov, aspect, 0.1, 100));
      gl.uniformMatrix4fv(uView, false, lookAtDirection(yaw, pitch));

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(uTexture, 0);

      gl.drawElements(gl.TRIANGLES, sphere.indices.length, gl.UNSIGNED_SHORT, 0);

      rafId = requestAnimationFrame(render);
    }
    render();

    // ---- Public instance API ----
    const instance = {
      container,
      setYaw(degrees) { yaw = degrees * Math.PI / 180; },
      setPitch(degrees) { pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, degrees * Math.PI / 180)); },
      setFov(degrees) { fov = Math.max(MIN_FOV, Math.min(MAX_FOV, degrees * Math.PI / 180)); },
      destroy() {
        destroyed = true;
        cancelAnimationFrame(rafId);
        window.removeEventListener('resize', resizeCanvas);
        container.removeEventListener('mousedown', onMouseDown);
        window.removeEventListener('mouseup', onMouseUp);
        window.removeEventListener('mousemove', onMouseMove);
        container.removeEventListener('touchstart', onTouchStart);
        window.removeEventListener('touchend', onTouchEnd);
        window.removeEventListener('touchmove', onTouchMove);
        container.removeEventListener('wheel', onWheel);
        delete container.__panoramaViewerInstance;
      }
    };

    container.__panoramaViewerInstance = instance;
    return instance;
  }

  function init(target, options) {
    // Accepts a single element, a NodeList/array of elements, or a CSS selector string.
    if (typeof target === 'string') {
      const elements = document.querySelectorAll(target);
      return Array.prototype.map.call(elements, function (el) { return initOne(el, options); });
    }
    if (target instanceof Element) {
      return initOne(target, options);
    }
    if (target && typeof target.length === 'number') {
      return Array.prototype.map.call(target, function (el) { return initOne(el, options); });
    }
    console.error('PanoramaViewer.init: invalid target', target);
    return null;
  }

  // ---- Auto-init every .pano-viewer on the page once DOM is ready ----
  if (!window.PANORAMA_VIEWER_NO_AUTOINIT) {
    const autoInit = function () {
      init('.pano-viewer');
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', autoInit);
    } else {
      autoInit();
    }
  }

  return { init, VERSION: '1.0.0' };
});
