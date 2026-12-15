/* ==========================================================================
   qrcode.js — Gerador QR Code 100% offline em JavaScript puro (ISO/IEC 18004)
   Suporta modo Byte (UTF-8), correção ECC M, Versões 1 a 10 e render em Canvas
   ========================================================================== */
(function () {
  "use strict";

  const GF_EXP = new Array(512);
  const GF_LOG = new Array(256);
  (function initGF() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) {
      GF_EXP[i] = GF_EXP[i - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const root = GF_EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], root);
      }
      poly = next;
    }
    return poly;
  }

  function rsRemainder(data, ecCount) {
    const gen = rsGeneratorPoly(ecCount);
    const res = new Array(ecCount).fill(0);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ res.shift();
      res.push(0);
      if (factor !== 0) {
        for (let j = 0; j < ecCount; j++) {
          res[j] ^= gfMul(gen[j + 1], factor);
        }
      }
    }
    return res;
  }

  // Tabela para Nível M (Versões 1 a 10): [totalDataCodewords, ecPerBlock, blocksG1, dataG1, blocksG2, dataG2]
  const VERSIONS_M = {
    1:  [16,  10, 1, 16, 0, 0],
    2:  [28,  16, 1, 28, 0, 0],
    3:  [44,  26, 1, 44, 0, 0],
    4:  [64,  18, 2, 32, 0, 0],
    5:  [86,  24, 2, 43, 0, 0],
    6:  [108, 16, 4, 27, 0, 0],
    7:  [124, 18, 4, 31, 0, 0],
    8:  [154, 22, 2, 38, 2, 39],
    9:  [182, 22, 3, 36, 2, 37],
    10: [216, 26, 4, 43, 1, 44]
  };

  const ALIGN_POS = {
    1: [],
    2: [6, 18],
    3: [6, 22],
    4: [6, 26],
    5: [6, 30],
    6: [6, 34],
    7: [6, 22, 38],
    8: [6, 24, 42],
    9: [6, 26, 46],
    10: [6, 28, 50]
  };

  function encodeUtf8Bytes(str) {
    if (typeof TextEncoder !== "undefined") {
      return Array.from(new TextEncoder().encode(String(str || "")));
    }
    const enc = unescape(encodeURIComponent(String(str || "")));
    const arr = [];
    for (let i = 0; i < enc.length; i++) arr.push(enc.charCodeAt(i));
    return arr;
  }

  function pushBits(bits, val, len) {
    for (let i = len - 1; i >= 0; i--) {
      bits.push((val >>> i) & 1);
    }
  }

  function escolherVersao(byteLen) {
    for (let v = 1; v <= 10; v++) {
      const cap = VERSIONS_M[v][0];
      const countBits = v >= 10 ? 16 : 8;
      const neededBits = 4 + countBits + byteLen * 8;
      if (Math.ceil(neededBits / 8) <= cap) return v;
    }
    throw new Error("Texto muito longo para o QR Code offline.");
  }

  function montarCodewords(bytes, version) {
    const [totalData, ecPerBlock, b1, d1, b2, d2] = VERSIONS_M[version];
    const bits = [];
    pushBits(bits, 0b0100, 4); // Modo Byte
    pushBits(bits, bytes.length, version >= 10 ? 16 : 8);
    for (const b of bytes) pushBits(bits, b, 8);

    const maxBits = totalData * 8;
    const termLen = Math.min(4, maxBits - bits.length);
    for (let i = 0; i < termLen; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    const dataCodewords = [];
    for (let i = 0; i < bits.length; i += 8) {
      let byte = 0;
      for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
      dataCodewords.push(byte);
    }

    const padBytes = [0xec, 0x11];
    let pIdx = 0;
    while (dataCodewords.length < totalData) {
      dataCodewords.push(padBytes[pIdx % 2]);
      pIdx++;
    }

    const blocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (let i = 0; i < b1; i++) {
      const slice = dataCodewords.slice(offset, offset + d1);
      blocks.push(slice);
      ecBlocks.push(rsRemainder(slice, ecPerBlock));
      offset += d1;
    }
    for (let i = 0; i < b2; i++) {
      const slice = dataCodewords.slice(offset, offset + d2);
      blocks.push(slice);
      ecBlocks.push(rsRemainder(slice, ecPerBlock));
      offset += d2;
    }

    const finalCodewords = [];
    const maxDataLen = Math.max(d1, d2);
    for (let i = 0; i < maxDataLen; i++) {
      for (let b = 0; b < blocks.length; b++) {
        if (i < blocks[b].length) finalCodewords.push(blocks[b][i]);
      }
    }
    for (let i = 0; i < ecPerBlock; i++) {
      for (let b = 0; b < ecBlocks.length; b++) {
        finalCodewords.push(ecBlocks[b][i]);
      }
    }
    return finalCodewords;
  }

  function criarMatrizBase(version) {
    const size = version * 4 + 17;
    const matrix = Array.from({ length: size }, () => new Array(size).fill(null));
    const isFunc = Array.from({ length: size }, () => new Array(size).fill(false));

    function setMod(r, c, dark) {
      if (r < 0 || c < 0 || r >= size || c >= size) return;
      matrix[r][c] = dark ? 1 : 0;
      isFunc[r][c] = true;
    }

    function drawFinder(r0, c0) {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = r0 + dr;
          const c = c0 + dc;
          if (r < 0 || c < 0 || r >= size || c >= size) continue;
          const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          const dark = inOuter && (
            dr === 0 || dr === 6 || dc === 0 || dc === 6 ||
            (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4)
          );
          setMod(r, c, dark);
        }
      }
    }

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    for (let i = 8; i < size - 8; i++) {
      setMod(6, i, i % 2 === 0);
      setMod(i, 6, i % 2 === 0);
    }

    const pos = ALIGN_POS[version] || [];
    for (let i = 0; i < pos.length; i++) {
      for (let j = 0; j < pos.length; j++) {
        const r = pos[i];
        const c = pos[j];
        if (isFunc[r][c]) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
            setMod(r + dr, c + dc, dark);
          }
        }
      }
    }

    // Dark module
    setMod(4 * version + 9, 8, true);

    // Reserva áreas de Format Info
    for (let i = 0; i < 9; i++) {
      if (i !== 6) {
        isFunc[8][i] = true;
        isFunc[i][8] = true;
      }
    }
    for (let i = size - 8; i < size; i++) {
      isFunc[8][i] = true;
      isFunc[i][8] = true;
    }

    // Version Info (>= 7)
    if (version >= 7) {
      let vInfo = version << 12;
      for (let i = 0; i < 6; i++) {
        if ((vInfo >>> (17 - i)) & 1) vInfo ^= 0x1f25 << (5 - i);
      }
      const fullV = (version << 12) | (vInfo & 0xfff);
      for (let i = 0; i < 18; i++) {
        const bit = ((fullV >>> i) & 1) === 1;
        const a = Math.floor(i / 3);
        const b = size - 11 + (i % 3);
        setMod(a, b, bit);
        setMod(b, a, bit);
      }
    }

    return { size, matrix, isFunc };
  }

  function preencherDados(size, matrix, isFunc, codewords) {
    const bits = [];
    for (const cw of codewords) {
      for (let b = 7; b >= 0; b--) bits.push((cw >>> b) & 1);
    }

    let bitIdx = 0;
    let up = true;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        const r = up ? size - 1 - vert : vert;
        for (let lr = 0; lr < 2; lr++) {
          const c = right - lr;
          if (!isFunc[r][c]) {
            matrix[r][c] = bitIdx < bits.length ? bits[bitIdx++] : 0;
          }
        }
      }
      up = !up;
    }
  }

  function aplicarMascaraEFormato(size, baseMatrix, isFunc, maskId) {
    const m = baseMatrix.map((row) => row.slice());
    const cond = (r, c) => {
      switch (maskId) {
        case 0: return (r + c) % 2 === 0;
        case 1: return r % 2 === 0;
        case 2: return c % 3 === 0;
        case 3: return (r + c) % 3 === 0;
        case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
        case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
        case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
        case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
        default: return false;
      }
    };

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!isFunc[r][c] && cond(r, c)) {
          m[r][c] ^= 1;
        }
      }
    }

    // ECC Level M = 00 -> data5 = (0b00 << 3) | maskId
    const data5 = maskId & 0x7;
    let rem = data5 << 10;
    for (let i = 4; i >= 0; i--) {
      if ((rem >>> (i + 10)) & 1) rem ^= 0x537 << i;
    }
    const fmt = ((data5 << 10) | (rem & 0x3ff)) ^ 0x5412;

    for (let i = 0; i <= 5; i++) m[8][i] = (fmt >>> i) & 1;
    m[8][7] = (fmt >>> 6) & 1;
    m[8][8] = (fmt >>> 7) & 1;
    m[7][8] = (fmt >>> 8) & 1;
    for (let i = 9; i < 15; i++) m[14 - i][8] = (fmt >>> i) & 1;

    for (let i = 0; i < 8; i++) m[size - 1 - i][8] = (fmt >>> i) & 1;
    for (let i = 8; i < 15; i++) m[8][size - 15 + i] = (fmt >>> i) & 1;

    return m;
  }

  function calcularPenalidade(m) {
    const n = m.length;
    let score = 0;

    // Regra 1: sequências horizontais e verticais >= 5
    for (let r = 0; r < n; r++) {
      let runC = 1;
      let runR = 1;
      for (let c = 1; c < n; c++) {
        if (m[r][c] === m[r][c - 1]) runC++;
        else {
          if (runC >= 5) score += 3 + (runC - 5);
          runC = 1;
        }
        if (m[c][r] === m[c - 1][r]) runR++;
        else {
          if (runR >= 5) score += 3 + (runR - 5);
          runR = 1;
        }
      }
      if (runC >= 5) score += 3 + (runC - 5);
      if (runR >= 5) score += 3 + (runR - 5);
    }

    // Regra 2: blocos 2x2
    for (let r = 0; r < n - 1; r++) {
      for (let c = 0; c < n - 1; c++) {
        const v = m[r][c];
        if (v === m[r][c + 1] && v === m[r + 1][c] && v === m[r + 1][c + 1]) {
          score += 3;
        }
      }
    }

    // Regra 3: padrão finder 1011101 com 4 zeros antes ou depois
    const matchPat = (arr) => {
      let hits = 0;
      for (let i = 0; i <= arr.length - 11; i++) {
        const p1 = arr[i] === 1 && arr[i + 1] === 0 && arr[i + 2] === 1 && arr[i + 3] === 1 && arr[i + 4] === 1 && arr[i + 5] === 0 && arr[i + 6] === 1 && arr[i + 7] === 0 && arr[i + 8] === 0 && arr[i + 9] === 0 && arr[i + 10] === 0;
        const p2 = arr[i] === 0 && arr[i + 1] === 0 && arr[i + 2] === 0 && arr[i + 3] === 0 && arr[i + 4] === 1 && arr[i + 5] === 0 && arr[i + 6] === 1 && arr[i + 7] === 1 && arr[i + 8] === 1 && arr[i + 9] === 0 && arr[i + 10] === 1;
        if (p1 || p2) hits++;
      }
      return hits;
    };
    for (let i = 0; i < n; i++) {
      score += 40 * matchPat(m[i]);
      const col = m.map((row) => row[i]);
      score += 40 * matchPat(col);
    }

    // Regra 4: proporção escuros
    let dark = 0;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) if (m[r][c]) dark++;
    }
    const pct = (dark * 100) / (n * n);
    score += Math.floor(Math.abs(pct - 50) / 5) * 10;

    return score;
  }

  function gerarMatriz(texto) {
    const bytes = encodeUtf8Bytes(texto);
    const version = escolherVersao(bytes.length);
    const codewords = montarCodewords(bytes, version);
    const { size, matrix, isFunc } = criarMatrizBase(version);
    preencherDados(size, matrix, isFunc, codewords);

    let melhor = null;
    let menorPenalidade = Infinity;
    for (let mask = 0; mask < 8; mask++) {
      const cand = aplicarMascaraEFormato(size, matrix, isFunc, mask);
      const pen = calcularPenalidade(cand);
      if (pen < menorPenalidade) {
        menorPenalidade = pen;
        melhor = cand;
      }
    }
    return melhor;
  }

  function desenharNoCanvas(canvas, texto, opcoes = {}) {
    if (!canvas || !texto) return false;
    const matrix = gerarMatriz(texto);
    const n = matrix.length;
    const quiet = Number(opcoes.margem ?? 3);
    const tamanhoPx = Number(opcoes.tamanho ?? 260);
    const escala = Math.max(2, Math.floor(tamanhoPx / (n + quiet * 2)));
    const finalSize = (n + quiet * 2) * escala;

    canvas.width = finalSize;
    canvas.height = finalSize;
    const ctx = canvas.getContext("2d");
    if (!ctx) return false;

    ctx.fillStyle = opcoes.corFundo || "#FFFFFF";
    ctx.fillRect(0, 0, finalSize, finalSize);
    ctx.fillStyle = opcoes.corModulo || "#0F172A";

    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (matrix[r][c]) {
          ctx.fillRect((c + quiet) * escala, (r + quiet) * escala, escala, escala);
        }
      }
    }
    return true;
  }

  window.QRCodeUtils = {
    gerarMatriz,
    desenharNoCanvas
  };
})();
