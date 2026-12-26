import { ASPECT, GRID, PALETTE } from './config.js';

// Браузер растеризует каждый печатный знак только при смене размера.
// Отдельные вызовы исключают лигатуры даже в нестандартных шрифтах.
function atlas(cell) {
  const tile = Math.max(4, Math.ceil(cell));
  const height = Math.round(tile * ASPECT);
  const factor = tile <= 12 ? 4 : 2;
  const sheet = document.createElement('canvas');
  sheet.width = 16 * tile * factor;
  sheet.height = 8 * height * factor;
  const ctx = sheet.getContext('2d', { willReadFrequently: true });
  ctx.scale(factor, factor);
  ctx.font = 'bold ' + Math.round(tile * GRID.fontScale) + 'px ' + GRID.font;
  ctx.textAlign = 'center';
  const metrics = ctx.measureText('Mg');
  const ascent = metrics.fontBoundingBoxAscent ?? metrics.actualBoundingBoxAscent;
  const descent = metrics.fontBoundingBoxDescent ?? metrics.actualBoundingBoxDescent;
  const baseline = Math.min(height * .81, Math.max(height * .74, (height + ascent - descent) / 2));
  for (let code = 33; code <= 126; code++) {
    const x = (code % 16) * tile, y = (code >> 4) * height;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, tile, height);
    ctx.clip();
    ctx.fillText(String.fromCharCode(code), x + tile / 2, y + baseline, tile);
    ctx.restore();
  }
  // Усредняем покрытие пикселя по подвыборкам. Плотность Menlo Bold
  // в эталонной ячейке 8×16 составляет около 21,5% для «3y6uJla#».
  const result = document.createElement('canvas');
  result.width = 16 * tile;
  result.height = 8 * height;
  const out = result.getContext('2d');
  const bitmap = out.createImageData(result.width, result.height);
  const src = ctx.getImageData(0, 0, sheet.width, sheet.height).data;
  const hist = new Uint32Array(256);
  for (let y = 0; y < result.height; y++) {
    for (let x = 0; x < result.width; x++) {
      let sum = 0;
      for (let j = 0; j < factor; j++) {
        const offset = (y * factor + j) * sheet.width + x * factor;
        for (let i = 0; i < factor; i++) sum += src[4 * (offset + i) + 3];
      }
      const alpha = Math.round(sum / (factor * factor));
      bitmap.data[4 * (y * result.width + x) + 3] = alpha;
      const code = Math.floor(y / height) * 16 + Math.floor(x / tile);
      if ('3y6uJla#'.includes(String.fromCharCode(code))) hist[alpha]++;
    }
  }
  let low = .65, high = 2.5;
  for (let i = 0; i < 9; i++) {
    const gamma = (low + high) / 2;
    let coverage = 0;
    for (let j = 1; j < 256; j++) coverage += hist[j] * (j / 255) ** gamma;
    if (coverage > .215 * 8 * tile * height) low = gamma;
    else high = gamma;
  }
  const lut = Uint8ClampedArray.from(hist, (_, i) => 255 * (i / 255) ** high);
  for (let i = 3; i < bitmap.data.length; i += 4) bitmap.data[i] = lut[bitmap.data[i]];
  out.putImageData(bitmap, 0, 0);
  return result;
}

const vertex = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const fragment = `#version 300 es
precision highp float;
precision highp usampler2D;
uniform usampler2D cells;
uniform sampler2D glyphs;
uniform sampler2D colors;
uniform vec2 viewport;
uniform vec2 cellSize;
out vec4 color;
void main() {
  vec2 screen = vec2(gl_FragCoord.x, viewport.y - gl_FragCoord.y);
  vec2 grid = vec2(textureSize(cells, 0));
  vec2 pos = (screen - 0.5 * viewport) / cellSize + 0.5 * grid;
  if (any(lessThan(pos, vec2(0))) || any(greaterThanEqual(pos, grid))) {
    color = texelFetch(colors, ivec2(64, 0), 0);
    return;
  }
  ivec3 cell = ivec3(texelFetch(cells, ivec2(pos), 0).rgb);
  vec4 bg = texelFetch(colors, ivec2(cell.b, 0), 0);
  vec4 fg = texelFetch(colors, ivec2(cell.g, 0), 0);
  vec2 tile = vec2(cell.r % 16, cell.r / 16);
  vec2 size = vec2(textureSize(glyphs, 0)) / vec2(16, 8);
  vec2 uv = clamp(fract(pos), 0.5 / size, 1.0 - 0.5 / size);
  float alpha = texture(glyphs, (tile + uv) / vec2(16, 8)).a;
  color = mix(bg, fg, alpha);
}`;

function gpu(canvas, gl, colors) {
  const program = gl.createProgram();
  function attach(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  attach(gl.VERTEX_SHADER, vertex);
  attach(gl.FRAGMENT_SHADER, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.disable(gl.DITHER);
  const uniform = name => gl.getUniformLocation(program, name);
  function texture(name, unit, filter) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.uniform1i(uniform(name), unit);
  }
  texture('cells', 0, gl.NEAREST);
  texture('glyphs', 1, gl.LINEAR);
  texture('colors', 2, gl.NEAREST);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, colors.length, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
    Uint8Array.from(colors.flatMap(rgb => [...rgb, 255])));
  let w, h;
  return {
    resize(cols, rows, cell) {
      w = cols;
      h = rows;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uniform('viewport'), canvas.width, canvas.height);
      gl.uniform2f(uniform('cellSize'), cell, cell * ASPECT);
      gl.activeTexture(gl.TEXTURE1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas(cell));
      gl.activeTexture(gl.TEXTURE0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8UI, w, h, 0, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, null);
    },
    draw(packed) {
      // Видеокарта получает четыре байта на ячейку и рисует весь экран за один вызов.
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, gl.RGBA_INTEGER, gl.UNSIGNED_BYTE, packed);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}

// Canvas 2D для устройств без WebGL 2. Знаки тонируются один раз для каждого цвета.
function software(canvas, colors) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const fills = colors.map(rgb => 'rgb(' + rgb.join(',') + ')');
  let sheet, cache, w, h, cell;
  function tinted(index) {
    if (cache[index]) return cache[index];
    const copy = document.createElement('canvas');
    copy.width = sheet.width;
    copy.height = sheet.height;
    const c = copy.getContext('2d');
    c.drawImage(sheet, 0, 0);
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = fills[index];
    c.fillRect(0, 0, copy.width, copy.height);
    return cache[index] = copy;
  }
  return {
    resize(cols, rows, size) {
      w = cols;
      h = rows;
      cell = size;
      sheet = atlas(cell);
      cache = [];
    },
    draw(packed) {
      const tw = sheet.width / 16, th = sheet.height / 8;
      ctx.fillStyle = PALETTE[0];
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < w * h; i++) {
        const code = packed[4 * i], bg = packed[4 * i + 2];
        if (bg === 64 && code === 32) continue;
        const x = canvas.width / 2 + (i % w - w / 2) * cell;
        const y = canvas.height / 2 + (Math.floor(i / w) - h / 2) * cell * ASPECT;
        const left = Math.round(x), top = Math.round(y);
        const width = Math.round(x + cell) - left, height = Math.round(y + cell * ASPECT) - top;
        if (bg !== 64) {
          ctx.fillStyle = fills[bg];
          ctx.fillRect(left, top, width, height);
        }
        if (code !== 32) ctx.drawImage(tinted(packed[4 * i + 1]),
          (code % 16) * tw, (code >> 4) * th, tw, th, left, top, width, height);
      }
    },
  };
}

export function createDisplay(canvas, colors) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false });
  return gl ? gpu(canvas, gl, colors) : software(canvas, colors);
}
