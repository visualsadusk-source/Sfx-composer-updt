/*!
 * SFX Composer — LUMINOUS LIQUID AUDIO WAVE (Sculpted Canvas 2D Edition)
 * Copyright (c) 2026 SFX Composer. All rights reserved.
 * Official Website: https://sfxcomposer.in/
 *
 * Professionally sculpted volumetric liquid audio visualization built on
 * lightweight Canvas 2D (zero WebGL/Three.js, zero shadowBlur, CEP-native):
 *   - Deliberate 4-layer visual hierarchy (zero chaotic overlapping):
 *       0. Subtle Background Depth Trace (Indigo #625BFF / Soft Violet #A78BFA)
 *       1. Upper Secondary Translucent Wave (asymmetric counter-contour)
 *       2. Lower Secondary Translucent Wave (asymmetric lower balance)
 *       3. Dominant Primary Energy Wave (hero sculpted liquid crest & valley)
 *   - True Catmull-Rom -> Cubic Bezier (bezierCurveTo) splines + 5-tap spatial
 *     smoothing so every rise, peak, valley, and edge taper is silky & organic
 *   - Refined thin luminous central energy axis (1.1px spine + restrained pulse)
 *   - Official SFX Composer Brand Palette (#050A18, #087BFF, #00C8FF, #625BFF, #A78BFA, #E6F5FF)
 *   - Live from Frame 0 (synchronous initial paint, strictly 1 active rAF loop)
 */
(function (global) {
  'use strict';

  var POINTS = 72;
  var SCATTER_COUNT = 18;
  var MAX_BURSTS = 4;

  // Official SFX Composer Brand Palette
  var PALETTE = {
    bgDeep: '#050A18',
    bgEdge: '#030610',
    bgCenter: '#081329',
    electricBlue: '#087BFF',
    cyan: '#00C8FF',
    indigo: '#625BFF',
    softViolet: '#A78BFA',
    iceWhite: '#E6F5FF'
  };

  // Deliberate 4-layer hierarchy (ordered back-to-front):
  //   0: Subtle background depth trace
  //   1: Secondary translucent upper wave (asymmetric)
  //   2: Secondary translucent lower wave (asymmetric)
  //   3: Dominant primary sculpted energy wave (unmistakable hero)
  var LAYER_SPECS = [
    {
      role: 'bgTrace',
      dir: -1,
      ampScale: 0.56,
      bassWeight: 0.62,
      midWeight: 0.24,
      peaks: [
        { center: 0.28, width: 0.16, weight: 0.72, drift: 0.045, phase: 0.4 },
        { center: 0.68, width: 0.19, weight: 0.85, drift: -0.040, phase: 2.3 }
      ],
      speed: 0.34,
      meshLines: 2,
      edgeWidth: 0.90,
      haloWidth: 2.2
    },
    {
      role: 'secondaryUpper',
      dir: -1,
      ampScale: 0.68,
      bassWeight: 0.48,
      midWeight: 0.44,
      peaks: [
        { center: 0.36, width: 0.14, weight: 0.90, drift: 0.055, phase: 1.1 },
        { center: 0.74, width: 0.15, weight: 0.68, drift: -0.048, phase: 3.6 }
      ],
      speed: 0.50,
      meshLines: 3,
      edgeWidth: 1.15,
      haloWidth: 2.8
    },
    {
      role: 'secondaryLower',
      dir: 1,
      ampScale: 0.64,
      bassWeight: 0.50,
      midWeight: 0.42,
      peaks: [
        { center: 0.26, width: 0.15, weight: 0.64, drift: -0.042, phase: 2.2 },
        { center: 0.60, width: 0.16, weight: 0.94, drift: 0.052, phase: 4.5 }
      ],
      speed: 0.46,
      meshLines: 3,
      edgeWidth: 1.15,
      haloWidth: 2.8
    },
    {
      role: 'primaryHero',
      dir: -1, // Sculpted bilateral hero wave (dominant upper crest + graceful counter-trough below)
      bilateral: true,
      ampScale: 0.88,
      bassWeight: 0.58,
      midWeight: 0.62,
      peaks: [
        { center: 0.23, width: 0.115, weight: 0.56, drift: 0.036, phase: 0.2 },
        { center: 0.48, width: 0.135, weight: 1.00, drift: -0.032, phase: 1.7 },
        { center: 0.76, width: 0.120, weight: 0.66, drift: 0.038, phase: 3.4 }
      ],
      lowerPeaks: [
        { center: 0.34, width: 0.130, weight: 0.68, drift: -0.034, phase: 1.0 },
        { center: 0.66, width: 0.140, weight: 0.76, drift: 0.036, phase: 2.8 }
      ],
      speed: 0.58,
      meshLines: 4,
      edgeWidth: 1.55,
      haloWidth: 3.8
    }
  ];

  function prefersReducedMotion() {
    try {
      return typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (e) {
      return false;
    }
  }

  function resampleAndSmoothPeaks(peaks, targetLen) {
    var out = new Float32Array(targetLen);
    if (!peaks || !peaks.length) return out;
    var srcLen = peaks.length;
    for (var i = 0; i < targetLen; i++) {
      var pos = (i / Math.max(1, targetLen - 1)) * (srcLen - 1);
      var i0 = Math.floor(pos);
      var i1 = Math.min(srcLen - 1, i0 + 1);
      var frac = pos - i0;
      var v = (peaks[i0] || 0) * (1 - frac) + (peaks[i1] || 0) * frac;
      out[i] = Math.max(0, Math.min(1, v));
    }
    // 5-tap Gaussian kernel (two passes) for sculptural, non-jagged audio envelopes
    var tmp = new Float32Array(targetLen);
    var res = new Float32Array(targetLen);
    for (var pass = 0; pass < 2; pass++) {
      var src = pass === 0 ? out : tmp;
      var dst = pass === 0 ? tmp : res;
      for (var j = 0; j < targetLen; j++) {
        var v0 = src[Math.max(0, j - 2)];
        var v1 = src[Math.max(0, j - 1)];
        var v2 = src[j];
        var v3 = src[Math.min(targetLen - 1, j + 1)];
        var v4 = src[Math.min(targetLen - 1, j + 2)];
        dst[j] = v0 * 0.08 + v1 * 0.22 + v2 * 0.40 + v3 * 0.22 + v4 * 0.08;
      }
    }
    return res;
  }

  // Sculpted Gaussian-bell crest field (smooth rise, graceful peak, natural valley — zero pointy polygons)
  function sampleSculptedEnvelope(u, t, peakDefs, speed) {
    var sum = 0;
    for (var i = 0; i < peakDefs.length; i++) {
      var pk = peakDefs[i];
      var c = pk.center + Math.sin(t * speed + pk.phase) * pk.drift;
      var breath = 0.84 + 0.16 * Math.sin(t * (speed * 0.85) + pk.phase * 1.4);
      var d = (u - c) / pk.width;
      // Smooth Gaussian lobe
      sum += pk.weight * breath * Math.exp(-0.5 * d * d);
    }
    // Soft roll-off saturation so overlapping bells blend into one smooth organic crest
    return sum / (1 + sum * 0.32);
  }

  function smoothArray5Tap(src, dst) {
    var n = src.length;
    for (var i = 0; i < n; i++) {
      var v0 = src[Math.max(0, i - 2)];
      var v1 = src[Math.max(0, i - 1)];
      var v2 = src[i];
      var v3 = src[Math.min(n - 1, i + 1)];
      var v4 = src[Math.min(n - 1, i + 2)];
      dst[i] = v0 * 0.07 + v1 * 0.23 + v2 * 0.40 + v3 * 0.23 + v4 * 0.07;
    }
  }

  function createScatterNodes() {
    var arr = [];
    for (var i = 0; i < SCATTER_COUNT; i++) {
      var u = (i + 0.45) / SCATTER_COUNT;
      arr.push({
        u: u,
        speed: 0.007 + ((i * 7) % 9) * 0.0020,
        dir: (i % 2 === 0) ? -1 : 1,
        heightFrac: 0.28 + ((i * 11) % 8) * 0.075,
        phase: i * 1.63,
        radius: 0.65 + (i % 3) * 0.32,
        bright: 0.28 + (i % 4) * 0.11
      });
    }
    return arr;
  }

  function createFluidWave(canvas, options) {
    if (!canvas || typeof canvas.getContext !== 'function') return null;
    options = options || {};
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Pre-allocated typed buffers (zero per-frame heap allocations)
    var layerH = [];
    var layerTmp = new Float32Array(POINTS);
    for (var l = 0; l < LAYER_SPECS.length; l++) {
      layerH.push(new Float32Array(POINTS));
    }
    var heroLowerH = new Float32Array(POINTS);
    var contourY = new Float32Array(POINTS);
    var crestY = new Float32Array(POINTS);

    var state = {
      peaks: null,
      targetCurve: new Float32Array(POINTS),
      currentCurve: new Float32Array(POINTS),
      hasAudio: false,
      loading: false,
      playing: false,
      enhancedMode: false,
      progress: 0,
      duration: 0,
      hoverX: -1,
      analyser: null,
      freqData: null,
      bass: 0,
      mid: 0,
      high: 0,
      rms: 0,
      prevRms: 0,
      prevHigh: 0,
      transientEnergy: 0,
      bursts: [],
      phase: 0,
      axisPulseU: 0.25,
      lastTs: 0,
      rafId: null,
      destroyed: false,
      width: 600,
      height: 150,
      dpr: 1,
      scatter: createScatterNodes(),
      resizeObserver: null,
      onSeek: typeof options.onSeek === 'function' ? options.onSeek : null
    };

    function syncSize() {
      if (state.destroyed) return;
      var rect = typeof canvas.getBoundingClientRect === 'function' ? canvas.getBoundingClientRect() : null;
      var cssW = (rect && rect.width > 20) ? Math.round(rect.width) : (canvas.clientWidth || canvas.width || 600);
      var cssH = (rect && rect.height > 20) ? Math.round(rect.height) : (canvas.clientHeight || canvas.height || 150);
      var dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) ? window.devicePixelRatio : 1);
      if (cssW !== state.width || cssH !== state.height || dpr !== state.dpr) {
        state.width = cssW;
        state.height = cssH;
        state.dpr = dpr;
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }
    }

    function readAudioEnergy(dt) {
      if (!state.playing || !state.analyser) {
        // Preserve loaded wave structure while smoothly settling reactive energy (~160ms liquid settle)
        var decay = Math.pow(0.0001, dt);
        state.bass *= decay;
        state.mid *= decay;
        state.high *= decay;
        state.rms *= decay;
        state.transientEnergy *= decay;
        return;
      }

      var binCount = state.analyser.frequencyBinCount || 128;
      if (!state.freqData || state.freqData.length !== binCount) {
        state.freqData = new Uint8Array(binCount);
      }
      try {
        state.analyser.getByteFrequencyData(state.freqData);
      } catch (e) {
        return;
      }

      var bEnd = Math.max(2, Math.floor(binCount * 0.12));
      var mEnd = Math.max(bEnd + 2, Math.floor(binCount * 0.46));
      var bSum = 0, mSum = 0, hSum = 0;
      for (var i = 0; i < bEnd; i++) bSum += state.freqData[i];
      for (var j = bEnd; j < mEnd; j++) mSum += state.freqData[j];
      for (var k = mEnd; k < binCount; k++) hSum += state.freqData[k];

      var rawBass = bSum / (bEnd * 255);
      var rawMid = mSum / ((mEnd - bEnd) * 255);
      var rawHigh = hSum / (Math.max(1, binCount - mEnd) * 255);
      var rawRms = rawBass * 0.42 + rawMid * 0.42 + rawHigh * 0.16;

      var flux = Math.max(0, rawRms - state.prevRms) * 1.4 + Math.max(0, rawHigh - state.prevHigh) * 0.8;
      state.prevRms = rawRms;
      state.prevHigh = rawHigh;

      if (flux > 0.14 && state.bursts.length < MAX_BURSTS) {
        var originU = state.hasAudio && state.progress > 0 ? state.progress : (0.35 + ((state.phase * 0.13) % 0.30));
        state.bursts.push({
          originU: originU,
          age: 0,
          maxAge: 0.70,
          strength: Math.min(1, flux * 2.2)
        });
        state.transientEnergy = Math.min(1, state.transientEnergy + flux * 1.75);
      }

      // Smooth asymmetric interpolation so shapes never become jagged or unstable
      state.bass += (rawBass - state.bass) * (rawBass > state.bass ? 0.30 : 0.12);
      state.mid += (rawMid - state.mid) * (rawMid > state.mid ? 0.28 : 0.12);
      state.high += (rawHigh - state.high) * (rawHigh > state.high ? 0.26 : 0.10);
      state.rms += (rawRms - state.rms) * (rawRms > state.rms ? 0.30 : 0.12);
      state.transientEnergy *= Math.pow(0.18, dt);
    }

    function updateBursts(dt) {
      for (var i = state.bursts.length - 1; i >= 0; i--) {
        state.bursts[i].age += dt;
        if (state.bursts[i].age >= state.bursts[i].maxAge) {
          state.bursts.splice(i, 1);
        }
      }
    }

    function sampleBurstBoost(u) {
      var boost = 0;
      for (var i = 0; i < state.bursts.length; i++) {
        var b = state.bursts[i];
        var prog = b.age / b.maxAge;
        var radius = prog * 0.38;
        var dist = Math.abs(u - b.originU);
        var ring = Math.exp(-Math.pow((dist - radius) / 0.085, 2));
        boost += ring * b.strength * (1 - prog);
      }
      return boost;
    }

    function computeLayerEnvelope(peakDefs, speed, ampScale, bassWeight, midWeight, maxH, t, outArr) {
      var rmsAmp = state.playing ? (0.72 + state.rms * 0.56) : (state.hasAudio ? 0.80 : 0.58);
      var flowTime = t * (state.playing ? (1.0 + state.mid * 0.45) : 0.45);
      var bassScale = 1.0 + state.bass * bassWeight * 0.62;
      var midScale = 1.0 + state.mid * midWeight * 0.38;

      for (var i = 0; i < POINTS; i++) {
        var u = i / (POINTS - 1);
        // Graceful natural taper toward both horizontal edges
        var edge = Math.sin(Math.PI * u);
        var taper = Math.pow(edge, 1.75);
        var audioEnv = state.currentCurve[i] || 0;
        var burst = sampleBurstBoost(u);
        var sculpted = sampleSculptedEnvelope(u, flowTime, peakDefs, speed);

        var hNorm;
        if (!state.hasAudio) {
          hNorm = (0.06 + sculpted * 0.72) * ampScale * rmsAmp;
        } else {
          // Real audio contour sculpts the graceful Gaussian wave crests
          var audioMix = 0.24 + audioEnv * 0.76;
          hNorm = (audioMix * (0.28 + sculpted * 0.74) * bassScale * midScale + burst * 0.26) * ampScale * rmsAmp;
        }

        layerTmp[i] = Math.min(maxH, Math.max(0.8, hNorm * maxH * taper));
      }
      // Spatial 5-tap filter guarantees silky-smooth curvature
      smoothArray5Tap(layerTmp, outArr);
    }

    function computeAllLayers(w, h, t) {
      var maxH = h * 0.40; // Controlled vertical expansion — elegant, never bulky
      for (var l = 0; l < LAYER_SPECS.length; l++) {
        var sp = LAYER_SPECS[l];
        computeLayerEnvelope(sp.peaks, sp.speed, sp.ampScale, sp.bassWeight, sp.midWeight, maxH, t, layerH[l]);
        if (sp.bilateral && sp.lowerPeaks) {
          computeLayerEnvelope(sp.lowerPeaks, sp.speed * 0.92, sp.ampScale * 0.74, sp.bassWeight * 0.9, sp.midWeight * 0.9, maxH, t, heroLowerH);
        }
      }
    }

    // True Catmull-Rom to Cubic Bezier spline path builder (silky, zero polygonal kinks)
    function traceCatmullRomPath(ptsY, w, closeToMidY) {
      var n = POINTS;
      var stepX = w / (n - 1);
      ctx.beginPath();
      if (closeToMidY !== undefined) {
        ctx.moveTo(0, closeToMidY);
        ctx.lineTo(0, ptsY[0]);
      } else {
        ctx.moveTo(0, ptsY[0]);
      }

      for (var i = 0; i < n - 1; i++) {
        var x0 = Math.max(0, i - 1) * stepX;
        var y0 = ptsY[Math.max(0, i - 1)];
        var x1 = i * stepX;
        var y1 = ptsY[i];
        var x2 = (i + 1) * stepX;
        var y2 = ptsY[i + 1];
        var x3 = Math.min(n - 1, i + 2) * stepX;
        var y3 = ptsY[Math.min(n - 1, i + 2)];

        var cp1x = x1 + (x2 - x0) / 6;
        var cp1y = y1 + (y2 - y0) / 6;
        var cp2x = x2 - (x3 - x1) / 6;
        var cp2y = y2 - (y3 - y1) / 6;
        ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, x2, y2);
      }

      if (closeToMidY !== undefined) {
        ctx.lineTo(w, closeToMidY);
        ctx.closePath();
      }
    }

    function strokeSculptedCurve(ptsY, w, strokeStyle, lineWidth) {
      traceCatmullRomPath(ptsY, w);
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = lineWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }

    function drawSculptedSurface(heights, dir, spec, w, h, t, isEnh, isHeroLower) {
      var midY = h * 0.5;
      var energyLift = state.playing ? (state.rms * 0.26 + state.transientEnergy * 0.22) : 0.06;
      var maxPeak = 0;
      for (var i = 0; i < POINTS; i++) {
        if (heights[i] > maxPeak) maxPeak = heights[i];
        crestY[i] = midY + dir * heights[i];
      }

      // 1. Translucent volumetric gradient fill anchored cleanly to central axis
      traceCatmullRomPath(crestY, w, midY);
      var peakY = midY + dir * Math.max(16, maxPeak);
      var fillGrad = ctx.createLinearGradient(0, midY, 0, peakY);

      if (spec.role === 'bgTrace') {
        fillGrad.addColorStop(0.00, 'rgba(98, 91, 255, 0.14)');
        fillGrad.addColorStop(0.55, 'rgba(167, 139, 250, 0.09)');
        fillGrad.addColorStop(1.00, 'rgba(98, 91, 255, 0.01)');
      } else if (spec.role === 'primaryHero') {
        var heroAlpha = isHeroLower ? 0.22 : 0.30;
        fillGrad.addColorStop(0.00, 'rgba(8, 123, 255, ' + (heroAlpha + energyLift * 0.12).toFixed(3) + ')');
        fillGrad.addColorStop(0.45, isEnh ? 'rgba(0, 185, 255, 0.22)' : 'rgba(8, 123, 255, 0.20)');
        fillGrad.addColorStop(0.82, 'rgba(0, 200, 255, ' + (0.15 + energyLift * 0.10).toFixed(3) + ')');
        fillGrad.addColorStop(1.00, 'rgba(230, 245, 255, 0.05)');
      } else {
        // Secondary translucent layers: Electric Blue with subtle Indigo depth
        fillGrad.addColorStop(0.00, 'rgba(8, 123, 255, ' + (0.16 + energyLift * 0.08).toFixed(3) + ')');
        fillGrad.addColorStop(0.55, 'rgba(98, 91, 255, 0.12)');
        fillGrad.addColorStop(0.88, 'rgba(0, 200, 255, 0.08)');
        fillGrad.addColorStop(1.00, 'rgba(8, 123, 255, 0.01)');
      }
      ctx.fillStyle = fillGrad;
      ctx.fill();

      // 2. Subtle internal flowing mesh contours (high-frequency micro-movement)
      var meshCount = isHeroLower ? Math.max(2, spec.meshLines - 1) : spec.meshLines;
      var highShimmer = state.playing ? (0.35 + state.high * 1.45) : 0.18;
      for (var m = 1; m <= meshCount; m++) {
        var frac = m / (meshCount + 1);
        for (var p = 0; p < POINTS; p++) {
          var u = p / (POINTS - 1);
          var ripple = Math.sin(u * Math.PI * (5.2 + m * 1.4) - t * (1.0 + m * 0.18) + m * 1.3) * highShimmer;
          var weight = heights[p] / Math.max(12, maxPeak);
          contourY[p] = midY + dir * Math.max(0.4, heights[p] * Math.pow(frac, 0.94) + ripple * weight);
        }

        var mAlpha = (spec.role === 'primaryHero' ? 0.12 : 0.075) + frac * 0.09 + (state.playing ? state.high * 0.10 : 0);
        var mColor;
        if (spec.role === 'bgTrace') {
          mColor = 'rgba(167, 139, 250, ' + Math.min(0.22, mAlpha).toFixed(3) + ')';
        } else if (spec.role === 'primaryHero' && (m === meshCount || isEnh)) {
          mColor = 'rgba(0, 200, 255, ' + Math.min(0.36, mAlpha).toFixed(3) + ')';
        } else {
          mColor = 'rgba(8, 123, 255, ' + Math.min(0.30, mAlpha).toFixed(3) + ')';
        }
        strokeSculptedCurve(contourY, w, mColor, 0.55 + frac * 0.25);
      }

      // 3. Clean luminous edge + restrained additive halo (zero shadowBlur)
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      var haloAlpha = (spec.role === 'primaryHero' ? (isHeroLower ? 0.13 : 0.18) : (spec.role === 'bgTrace' ? 0.06 : 0.10)) + energyLift * 0.10;
      var haloGrad = ctx.createLinearGradient(0, 0, w, 0);
      haloGrad.addColorStop(0.00, 'rgba(8, 123, 255, 0)');
      haloGrad.addColorStop(0.20, 'rgba(8, 123, 255, ' + (haloAlpha * 0.85).toFixed(3) + ')');
      haloGrad.addColorStop(0.50, 'rgba(0, 200, 255, ' + haloAlpha.toFixed(3) + ')');
      haloGrad.addColorStop(0.80, spec.role === 'bgTrace'
        ? ('rgba(167, 139, 250, ' + (haloAlpha * 0.80).toFixed(3) + ')')
        : ('rgba(8, 123, 255, ' + (haloAlpha * 0.85).toFixed(3) + ')'));
      haloGrad.addColorStop(1.00, 'rgba(8, 123, 255, 0)');
      strokeSculptedCurve(crestY, w, haloGrad, isHeroLower ? spec.haloWidth * 0.8 : spec.haloWidth);

      var edgeAlpha = Math.min(0.92, (spec.role === 'primaryHero' ? (isHeroLower ? 0.64 : 0.82) : (spec.role === 'bgTrace' ? 0.30 : 0.52)) + energyLift * 0.28);
      var edgeGrad = ctx.createLinearGradient(0, 0, w, 0);
      edgeGrad.addColorStop(0.00, 'rgba(8, 123, 255, 0.04)');
      edgeGrad.addColorStop(0.22, isEnh
        ? ('rgba(0, 200, 255, ' + edgeAlpha.toFixed(3) + ')')
        : ('rgba(8, 123, 255, ' + edgeAlpha.toFixed(3) + ')'));
      edgeGrad.addColorStop(0.50, spec.role === 'primaryHero' && !isHeroLower
        ? ('rgba(230, 245, 255, ' + Math.min(0.94, edgeAlpha).toFixed(3) + ')')
        : ('rgba(0, 200, 255, ' + edgeAlpha.toFixed(3) + ')'));
      edgeGrad.addColorStop(0.78, spec.role === 'bgTrace'
        ? ('rgba(167, 139, 250, ' + (edgeAlpha * 0.85).toFixed(3) + ')')
        : ('rgba(0, 200, 255, ' + (edgeAlpha * 0.90).toFixed(3) + ')'));
      edgeGrad.addColorStop(1.00, 'rgba(8, 123, 255, 0.04)');
      strokeSculptedCurve(crestY, w, edgeGrad, isHeroLower ? spec.edgeWidth * 0.82 : spec.edgeWidth);

      ctx.restore();
    }

    function drawRefinedCentralAxis(w, h, t, dt, isEnh) {
      var midY = h * 0.5;
      var energy = state.playing ? (0.28 + state.rms * 0.45 + state.transientEnergy * 0.35) : 0.22;
      if (!prefersReducedMotion()) {
        state.axisPulseU = (state.axisPulseU + dt * (state.playing ? (0.22 + state.mid * 0.28) : 0.07)) % 1.0;
      }

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // Delicate, restrained horizontal sheen (NOT a thick glowing bar)
      var bandH = 6 + state.bass * 6 + state.transientEnergy * 4;
      var bandGrad = ctx.createLinearGradient(0, midY - bandH, 0, midY + bandH);
      bandGrad.addColorStop(0.00, 'rgba(8, 123, 255, 0)');
      bandGrad.addColorStop(0.45, 'rgba(8, 123, 255, ' + (0.06 + energy * 0.07).toFixed(3) + ')');
      bandGrad.addColorStop(0.50, 'rgba(0, 200, 255, ' + (0.12 + energy * 0.11).toFixed(3) + ')');
      bandGrad.addColorStop(0.55, 'rgba(8, 123, 255, ' + (0.06 + energy * 0.07).toFixed(3) + ')');
      bandGrad.addColorStop(1.00, 'rgba(8, 123, 255, 0)');
      ctx.fillStyle = bandGrad;
      ctx.fillRect(0, midY - bandH, w, bandH * 2);

      // Elegant thin horizontal centerline (1.1px) with subtle Cyan & Ice White highlights
      var axisGrad = ctx.createLinearGradient(0, 0, w, 0);
      axisGrad.addColorStop(0.00, 'rgba(8, 123, 255, 0.05)');
      axisGrad.addColorStop(0.16, 'rgba(8, 123, 255, 0.45)');
      axisGrad.addColorStop(0.40, 'rgba(0, 200, 255, 0.72)');
      axisGrad.addColorStop(0.50, 'rgba(230, 245, 255, ' + Math.min(0.90, 0.62 + energy * 0.28).toFixed(3) + ')');
      axisGrad.addColorStop(0.60, 'rgba(0, 200, 255, 0.72)');
      axisGrad.addColorStop(0.84, 'rgba(8, 123, 255, 0.45)');
      axisGrad.addColorStop(1.00, 'rgba(8, 123, 255, 0.05)');

      ctx.strokeStyle = axisGrad;
      ctx.lineWidth = isEnh ? 1.25 : 1.10;
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(w, midY);
      ctx.stroke();

      // Restrained travelling energy pulse along the centerline
      var focusU = (state.hasAudio && state.progress > 0.02 && state.progress < 0.98)
        ? state.progress
        : state.axisPulseU;
      var px = focusU * w;
      var rx = Math.max(36, w * (0.11 + state.bass * 0.06));
      var ry = Math.max(5.5, 6.5 + state.rms * 4.5 + state.transientEnergy * 3.5);

      ctx.save();
      ctx.translate(px, midY);
      ctx.scale(rx / ry, 1);
      var pulseGrad = ctx.createRadialGradient(0, 0, 0.5, 0, 0, ry);
      var pAlpha = Math.min(0.45, 0.18 + state.rms * 0.22 + state.transientEnergy * 0.22);
      pulseGrad.addColorStop(0.00, 'rgba(230, 245, 255, ' + pAlpha.toFixed(3) + ')');
      pulseGrad.addColorStop(0.40, 'rgba(0, 200, 255, ' + (pAlpha * 0.48).toFixed(3) + ')');
      pulseGrad.addColorStop(1.00, 'rgba(8, 123, 255, 0)');
      ctx.fillStyle = pulseGrad;
      ctx.beginPath();
      ctx.arc(0, 0, ry, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.restore();
    }

    function drawLightScattering(w, h, t, dt, isEnh) {
      if (prefersReducedMotion()) return;
      var midY = h * 0.5;
      var speedMult = state.playing ? (1.05 + state.high * 1.8 + state.transientEnergy * 1.1) : 0.38;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (var i = 0; i < state.scatter.length; i++) {
        var sc = state.scatter[i];
        sc.u = (sc.u + dt * sc.speed * speedMult) % 1.0;

        var idx = Math.min(POINTS - 1, Math.floor(sc.u * (POINTS - 1)));
        var refHeight = sc.dir < 0 ? layerH[3][idx] : heroLowerH[idx];
        var px = sc.u * w;
        var py = midY + sc.dir * (refHeight * sc.heightFrac + Math.sin(t * 1.5 + sc.phase) * 2.5);

        var edgeFade = Math.sin(Math.PI * sc.u);
        var audioLift = state.hasAudio ? (0.38 + (state.currentCurve[idx] || 0) * 0.65) : 0.58;
        var alpha = sc.bright * edgeFade * audioLift * (state.playing ? (0.68 + state.high * 0.72) : 0.45);
        if (alpha < 0.04) continue;

        ctx.fillStyle = (i % 3 === 0 || isEnh)
          ? ('rgba(230, 245, 255, ' + Math.min(0.72, alpha).toFixed(3) + ')')
          : ('rgba(0, 200, 255, ' + Math.min(0.65, alpha).toFixed(3) + ')');
        ctx.beginPath();
        ctx.arc(px, py, sc.radius * (1 + state.high * 0.22), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    function renderFrame(ts) {
      if (state.destroyed) return false;

      var isHidden = (typeof document !== 'undefined' && document.hidden) ||
        (canvas.isConnected === false) ||
        (canvas.offsetParent === null && typeof window !== 'undefined' && typeof window.getComputedStyle === 'function' && window.getComputedStyle(canvas).display === 'none');
      if (isHidden) {
        return false;
      }

      syncSize();
      var w = state.width;
      var h = state.height;
      var dt = state.lastTs ? Math.min(0.05, Math.max(0.004, (ts - state.lastTs) / 1000)) : 0.016;
      state.lastTs = ts;

      if (!prefersReducedMotion()) {
        var phaseRate = state.playing ? (1.15 + state.rms * 0.85 + state.mid * 0.35) : (state.hasAudio ? 0.14 : 0.42);
        state.phase += dt * phaseRate;
      }

      for (var p = 0; p < POINTS; p++) {
        state.currentCurve[p] += (state.targetCurve[p] - state.currentCurve[p]) * 0.12;
      }

      readAudioEnergy(dt);
      updateBursts(dt);
      computeAllLayers(w, h, state.phase);

      var isEnh = state.enhancedMode;
      var t = state.phase;

      ctx.save();
      ctx.scale(state.dpr, state.dpr);

      // 1. Official Deep Navy (#050A18) atmospheric background gradient
      var bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0.00, PALETTE.bgEdge);
      bg.addColorStop(0.28, PALETTE.bgDeep);
      bg.addColorStop(0.50, PALETTE.bgCenter);
      bg.addColorStop(0.72, PALETTE.bgDeep);
      bg.addColorStop(1.00, PALETTE.bgEdge);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      var ambR = Math.max(w * 0.40, 150);
      var amb = ctx.createRadialGradient(w * 0.5, h * 0.5, 4, w * 0.5, h * 0.5, ambR);
      amb.addColorStop(0.00, isEnh ? 'rgba(0, 200, 255, 0.075)' : 'rgba(8, 123, 255, 0.085)');
      amb.addColorStop(0.58, 'rgba(98, 91, 255, 0.032)');
      amb.addColorStop(1.00, 'rgba(5, 10, 24, 0)');
      ctx.fillStyle = amb;
      ctx.fillRect(0, 0, w, h);

      // 2. Deliberate 4-layer hierarchy back-to-front:
      //    0: Subtle background depth trace
      //    1: Upper secondary translucent wave
      //    2: Lower secondary translucent wave
      //    3: Dominant primary sculpted liquid hero wave (graceful lower counter-trough + dominant upper crest)
      drawSculptedSurface(layerH[0], LAYER_SPECS[0].dir, LAYER_SPECS[0], w, h, t, isEnh, false);
      drawSculptedSurface(layerH[1], LAYER_SPECS[1].dir, LAYER_SPECS[1], w, h, t, isEnh, false);
      drawSculptedSurface(layerH[2], LAYER_SPECS[2].dir, LAYER_SPECS[2], w, h, t, isEnh, false);
      drawSculptedSurface(heroLowerH, 1, LAYER_SPECS[3], w, h, t, isEnh, true);
      drawSculptedSurface(layerH[3], -1, LAYER_SPECS[3], w, h, t, isEnh, false);

      // 3. Refined thin horizontal luminous energy axis
      drawRefinedCentralAxis(w, h, t, dt, isEnh);

      // 4. Restrained light scattering reflections
      drawLightScattering(w, h, t, dt, isEnh);

      // 5. Loading shimmer while decoding audio
      if (state.loading) {
        var sweepX = ((t * 0.6) % 1.3 - 0.15) * w;
        var sweep = ctx.createLinearGradient(sweepX - 75, 0, sweepX + 75, 0);
        sweep.addColorStop(0, 'rgba(8, 123, 255, 0)');
        sweep.addColorStop(0.5, 'rgba(0, 200, 255, 0.16)');
        sweep.addColorStop(1, 'rgba(8, 123, 255, 0)');
        ctx.fillStyle = sweep;
        ctx.fillRect(0, 0, w, h);
      }

      // 6. Subtle Playback Progress & Playhead
      if (state.hasAudio && state.progress > 0 && state.progress <= 1) {
        var playX = state.progress * w;
        ctx.fillStyle = isEnh ? 'rgba(0, 200, 255, 0.05)' : 'rgba(8, 123, 255, 0.055)';
        ctx.fillRect(0, 0, playX, h);

        ctx.strokeStyle = 'rgba(230, 245, 255, 0.84)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(playX, 6);
        ctx.lineTo(playX, h - 6);
        ctx.stroke();
      }

      // 7. Hover scrub guide
      if (state.hoverX >= 0 && state.hoverX <= w && state.hasAudio) {
        ctx.strokeStyle = 'rgba(230, 245, 255, 0.20)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(state.hoverX, 4);
        ctx.lineTo(state.hoverX, h - 4);
        ctx.stroke();
      }

      ctx.restore();
      return true;
    }

    function rafTick(ts) {
      state.rafId = null;
      if (state.destroyed) return;
      var drew = renderFrame(ts);
      if (drew && !state.destroyed && !prefersReducedMotion() && typeof requestAnimationFrame === 'function') {
        state.rafId = requestAnimationFrame(rafTick);
      }
    }

    function startLoop() {
      if (state.destroyed || state.rafId) return;
      if (prefersReducedMotion()) {
        renderFrame(Date.now());
        return;
      }
      if (typeof requestAnimationFrame === 'function') {
        state.rafId = requestAnimationFrame(rafTick);
      }
    }

    function stopLoop() {
      if (state.rafId && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(state.rafId);
      }
      state.rafId = null;
    }

    function onVisibilityChange() {
      if (typeof document !== 'undefined' && document.hidden) stopLoop();
      else startLoop();
    }

    function getNormalizedPointerX(clientX, rect) {
      var z = 1;
      if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
        var cur = canvas;
        while (cur && cur.nodeType === 1) {
          try {
            var cs = window.getComputedStyle(cur);
            var cz = cs && cs.zoom ? parseFloat(cs.zoom) : 1;
            if (isFinite(cz) && cz > 0 && cz !== 1) z *= cz;
          } catch (e) {}
          cur = cur.parentElement;
        }
      }
      var nx = clientX;
      if (z !== 1 && canvas && canvas.offsetWidth > 0) {
        if (Math.abs(rect.width - canvas.offsetWidth) < Math.abs(rect.width - canvas.offsetWidth * z)) {
          nx = clientX / z;
        }
      }
      return nx - rect.left;
    }

    function onMouseMove(e) {
      if (!canvas.getBoundingClientRect) return;
      var r = canvas.getBoundingClientRect();
      state.hoverX = getNormalizedPointerX(e.clientX, r);
      if (prefersReducedMotion()) renderFrame(Date.now());
    }

    function onMouseLeave() {
      state.hoverX = -1;
      if (prefersReducedMotion()) renderFrame(Date.now());
    }

    function onClick(e) {
      if (!state.hasAudio || !state.onSeek || !canvas.getBoundingClientRect) return;
      var r = canvas.getBoundingClientRect();
      if (r.width <= 0) return;
      var ratio = Math.max(0, Math.min(1, getNormalizedPointerX(e.clientX, r) / r.width));
      state.progress = ratio;
      state.onSeek(ratio);
      if (prefersReducedMotion()) renderFrame(Date.now());
    }

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }
    if (typeof canvas.addEventListener === 'function') {
      canvas.addEventListener('mousemove', onMouseMove);
      canvas.addEventListener('mouseleave', onMouseLeave);
      canvas.addEventListener('click', onClick);
    }
    if (typeof ResizeObserver === 'function') {
      try {
        state.resizeObserver = new ResizeObserver(function () {
          syncSize();
          var nowTs = typeof performance !== 'undefined' ? performance.now() : Date.now();
          renderFrame(nowTs);
          if (!state.rafId && !prefersReducedMotion()) startLoop();
        });
        state.resizeObserver.observe(canvas);
      } catch (e) {}
    }

    syncSize();
    // Synchronous Frame 0 paint so visualization is live from the very first visible frame
    renderFrame(typeof performance !== 'undefined' ? performance.now() : Date.now());
    startLoop();

    var instance = {
      update: function (patch) {
        if (!patch || state.destroyed) return;
        if (patch.peaks !== undefined) {
          state.peaks = patch.peaks;
          state.hasAudio = !!(patch.peaks && patch.peaks.length);
          state.targetCurve = state.hasAudio ? resampleAndSmoothPeaks(patch.peaks, POINTS) : new Float32Array(POINTS);
        }
        if (patch.loading !== undefined) state.loading = !!patch.loading;
        if (patch.playing !== undefined) state.playing = !!patch.playing;
        if (patch.enhancedMode !== undefined) state.enhancedMode = !!patch.enhancedMode;
        if (patch.progress !== undefined) state.progress = Math.max(0, Math.min(1, Number(patch.progress) || 0));
        if (patch.duration !== undefined) state.duration = Number(patch.duration) || 0;
        if (patch.analyser !== undefined) state.analyser = patch.analyser || null;
        if (patch.onSeek !== undefined) state.onSeek = patch.onSeek;
        if (!state.rafId) startLoop();
      },
      setMode: function (mode) {
        instance.update({ enhancedMode: mode === 'enhanced' || mode === true });
      },
      setPlaying: function (playing) {
        instance.update({ playing: !!playing });
      },
      setAnalyser: function (analyser) {
        instance.update({ analyser: analyser });
      },
      setProgress: function (ratio) {
        instance.update({ progress: ratio });
      },
      renderOnce: function (mockTs) {
        renderFrame(typeof mockTs === 'number' ? mockTs : Date.now());
      },
      pause: stopLoop,
      resume: startLoop,
      getState: function () {
        return {
          engine: 'Luminous Liquid Audio Wave',
          palette: PALETTE,
          hasAudio: state.hasAudio,
          playing: state.playing,
          enhancedMode: state.enhancedMode,
          progress: state.progress,
          bass: state.bass,
          mid: state.mid,
          high: state.high,
          rms: state.rms,
          transientEnergy: state.transientEnergy,
          activeBursts: state.bursts.length,
          width: state.width,
          height: state.height,
          destroyed: state.destroyed
        };
      },
      destroy: function () {
        state.destroyed = true;
        stopLoop();
        if (state.resizeObserver) {
          try { state.resizeObserver.disconnect(); } catch (e) {}
          state.resizeObserver = null;
        }
        if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
          document.removeEventListener('visibilitychange', onVisibilityChange);
        }
        if (typeof canvas.removeEventListener === 'function') {
          canvas.removeEventListener('mousemove', onMouseMove);
          canvas.removeEventListener('mouseleave', onMouseLeave);
          canvas.removeEventListener('click', onClick);
        }
      }
    };

    return instance;
  }

  // ── Automatic Audio Tools (.sfx-au__wave-wrap) Integration ────────────────
  var sharedState = {
    lastPeaks: null,
    lastDuration: 0,
    isPlaying: false,
    analyser: null,
    mainWave: null,
    mainWrap: null,
    panelObserver: null,
    timeTimer: null,
    audioHooked: false
  };

  function extractFastPeaks(audioBuffer, count) {
    if (!audioBuffer || typeof audioBuffer.getChannelData !== 'function') return null;
    var n = count || 140;
    var ch = audioBuffer.getChannelData(0);
    var step = Math.max(1, Math.floor(ch.length / n));
    var stride = step > 64 ? Math.max(1, Math.floor(step / 64)) : 1;
    var peaks = new Float32Array(n);
    for (var i = 0; i < n; i++) {
      var start = i * step;
      var end = Math.min(ch.length, start + step);
      var max = 0;
      for (var j = start; j < end; j += stride) {
        var raw = ch[j];
        var v = raw < 0 ? -raw : raw;
        if (v > max) max = v;
      }
      peaks[i] = max;
    }
    return peaks;
  }

  function installWebAudioTap() {
    if (sharedState.audioHooked || typeof window === 'undefined') return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || !AC.prototype) return;
    sharedState.audioHooked = true;

    if (typeof AC.prototype.decodeAudioData === 'function' && !AC.prototype.decodeAudioData.__sfxFluidTapped) {
      var origDecode = AC.prototype.decodeAudioData;
      var wrappedDecode = function (ab, okCb, errCb) {
        var onDecoded = function (decoded) {
          try {
            if (decoded && decoded.length > 0) {
              var peaks = extractFastPeaks(decoded, 140);
              sharedState.lastPeaks = peaks;
              sharedState.lastDuration = decoded.duration || 0;
              if (sharedState.mainWave) {
                sharedState.mainWave.update({ peaks: peaks, duration: sharedState.lastDuration, loading: false });
              }
            }
          } catch (e) {}
        };
        var wrappedOk = typeof okCb === 'function'
          ? function (d) { onDecoded(d); return okCb(d); }
          : undefined;
        var ret = wrappedOk ? origDecode.call(this, ab, wrappedOk, errCb) : origDecode.call(this, ab);
        if (ret && typeof ret.then === 'function') {
          ret.then(onDecoded, function () {});
        }
        return ret;
      };
      wrappedDecode.__sfxFluidTapped = true;
      AC.prototype.decodeAudioData = wrappedDecode;
    }

    if (typeof window.AudioBufferSourceNode === 'function' && window.AudioBufferSourceNode.prototype) {
      var ABSN = window.AudioBufferSourceNode.prototype;
      if (typeof ABSN.start === 'function' && !ABSN.start.__sfxFluidTapped) {
        var origStart = ABSN.start;
        var wrappedStart = function () {
          try {
            var ctx = this.context;
            if (ctx && typeof ctx.createAnalyser === 'function' && !(ctx instanceof (window.OfflineAudioContext || window.webkitOfflineAudioContext || Function))) {
              if (!sharedState.analyser || sharedState.analyser.context !== ctx) {
                sharedState.analyser = ctx.createAnalyser();
                sharedState.analyser.fftSize = 256;
                sharedState.analyser.smoothingTimeConstant = 0.80;
              }
              try { this.connect(sharedState.analyser); } catch (eC) {}
              if (this.buffer && this.buffer.length > 0 && !sharedState.lastPeaks) {
                sharedState.lastPeaks = extractFastPeaks(this.buffer, 140);
                sharedState.lastDuration = this.buffer.duration || 0;
              }
              sharedState.isPlaying = true;
              if (sharedState.mainWave) {
                sharedState.mainWave.update({
                  peaks: sharedState.lastPeaks,
                  playing: true,
                  analyser: sharedState.analyser,
                  duration: sharedState.lastDuration
                });
              }
              if (typeof this.addEventListener === 'function') {
                this.addEventListener('ended', function () {
                  if (sharedState.isPlaying) {
                    sharedState.isPlaying = false;
                    if (sharedState.mainWave) sharedState.mainWave.update({ playing: false });
                  }
                });
              }
            }
          } catch (e) {}
          return origStart.apply(this, arguments);
        };
        wrappedStart.__sfxFluidTapped = true;
        ABSN.start = wrappedStart;
      }
      if (typeof ABSN.stop === 'function' && !ABSN.stop.__sfxFluidTapped) {
        var origStop = ABSN.stop;
        var wrappedStop = function () {
          sharedState.isPlaying = false;
          if (sharedState.mainWave) sharedState.mainWave.update({ playing: false });
          return origStop.apply(this, arguments);
        };
        wrappedStop.__sfxFluidTapped = true;
        ABSN.stop = wrappedStop;
      }
    }
  }

  function parseTimePair(text) {
    if (!text) return null;
    var m = String(text).match(/(\d+):(\d+(?:\.\d+)?)\s*\/\s*(\d+):(\d+(?:\.\d+)?)/);
    if (!m) return null;
    var cur = parseInt(m[1], 10) * 60 + parseFloat(m[2]);
    var tot = parseInt(m[3], 10) * 60 + parseFloat(m[4]);
    if (!isFinite(cur) || !isFinite(tot) || tot <= 0) return null;
    return Math.max(0, Math.min(1, cur / tot));
  }

  function observePanelVisibility(panel) {
    if (!panel || sharedState.panelObserver || typeof MutationObserver !== 'function') return;
    try {
      sharedState.panelObserver = new MutationObserver(function () {
        if (panel.classList && panel.classList.contains('is-open')) {
          attachToMainAudioTools();
          if (sharedState.mainWave) {
            sharedState.mainWave.renderOnce(typeof performance !== 'undefined' ? performance.now() : Date.now());
            sharedState.mainWave.resume();
          }
        }
      });
      sharedState.panelObserver.observe(panel, { attributes: true, attributeFilter: ['class'] });
    } catch (e) {}
  }

  function attachToMainAudioTools() {
    if (typeof document === 'undefined') return false;
    var panel = document.getElementById('sfx-audio-tools');
    if (!panel) return false;
    observePanelVisibility(panel);
    var wrap = panel.querySelector('.sfx-au__wave-wrap');
    if (!wrap) return false;

    if (sharedState.mainWrap === wrap && sharedState.mainWave && !sharedState.mainWave.getState().destroyed) {
      wrap.__sfxFluidWaveInstance = sharedState.mainWave;
      sharedState.mainWave.renderOnce(typeof performance !== 'undefined' ? performance.now() : Date.now());
      sharedState.mainWave.resume();
      return true;
    }

    if (sharedState.mainWave) {
      try { sharedState.mainWave.destroy(); } catch (e) {}
      sharedState.mainWave = null;
    }

    wrap.classList.add('has-fluid-wave');
    var overlay = wrap.querySelector('.sfx-fluid-wave-overlay');
    if (!overlay) {
      overlay = document.createElement('canvas');
      overlay.className = 'sfx-fluid-wave-overlay';
      wrap.insertBefore(overlay, wrap.firstChild);
    }

    sharedState.mainWrap = wrap;
    sharedState.mainWave = createFluidWave(overlay, {});
    wrap.__sfxFluidWaveInstance = sharedState.mainWave;
    if (sharedState.lastPeaks && sharedState.mainWave) {
      sharedState.mainWave.update({
        peaks: sharedState.lastPeaks,
        duration: sharedState.lastDuration,
        playing: sharedState.isPlaying,
        analyser: sharedState.analyser
      });
    }
    if (sharedState.mainWave) {
      sharedState.mainWave.renderOnce(typeof performance !== 'undefined' ? performance.now() : Date.now());
    }

    if (!sharedState.timeTimer && typeof setInterval === 'function') {
      sharedState.timeTimer = setInterval(function () {
        if (!sharedState.mainWave || !sharedState.mainWrap || !sharedState.mainWrap.isConnected) return;
        var p = document.getElementById('sfx-audio-tools');
        if (!p) return;
        var timeEl = p.querySelector('.sfx-au__time');
        if (timeEl) {
          var ratio = parseTimePair(timeEl.textContent);
          if (ratio !== null) {
            sharedState.mainWave.update({ progress: ratio });
          }
        }
      }, 100);
      if (sharedState.timeTimer && typeof sharedState.timeTimer.unref === 'function') {
        sharedState.timeTimer.unref();
      }
    }

    return true;
  }

  function syncMainWave(patch) {
    if (!sharedState.mainWave) attachToMainAudioTools();
    if (sharedState.mainWave && patch) {
      sharedState.mainWave.update(patch);
      sharedState.mainWave.renderOnce(typeof performance !== 'undefined' ? performance.now() : Date.now());
    }
  }

  function bootMainIntegration() {
    installWebAudioTap();
    attachToMainAudioTools();
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('sfx-audio-tools-ready', function () {
        attachToMainAudioTools();
      });
    }
  }

  var api = {
    version: '3.1',
    engine: 'Luminous Liquid Audio Wave',
    ENGINE_NAME: 'Luminous Liquid Audio Wave',
    palette: PALETTE,
    create: createFluidWave,
    resampleAndSmoothPeaks: resampleAndSmoothPeaks,
    attachToMainAudioTools: attachToMainAudioTools,
    syncMainWave: syncMainWave,
    extractFastPeaks: extractFastPeaks
  };

  global.__sfxFluidWaveform = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bootMainIntegration);
    } else {
      bootMainIntegration();
    }
  }
})(typeof window !== 'undefined' ? window : global);
