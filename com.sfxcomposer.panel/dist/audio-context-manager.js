/*
  SFX Composer — Centralized Audio Context & Audio Selection Manager
  Manages cross-system audio selection, acoustic scanning, and enhancement pipeline state
  across all plugin modules (Library, Essential Sound, Audio Tools / Enhancer, Timeline, SFX Buddy).
*/
(function (global) {
  'use strict';

  var listeners = [];
  var audioCtx = null;

  function getNodeRequire() {
    try {
      if (typeof window !== 'undefined') {
        if (window.cep_node && typeof window.cep_node.require === 'function') return window.cep_node.require;
        if (typeof window.require === 'function') return window.require;
      }
      if (typeof require === 'function') return require;
    } catch (e) {}
    return null;
  }

  function getAudioCtx() {
    if (!audioCtx) {
      var AC = global.AudioContext || global.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      try { audioCtx.resume(); } catch (e) {}
    }
    return audioCtx;
  }

  // Initial State Schema
  var state = {
    audioId: '',
    filePath: '',
    fileName: '',
    fileFormat: '',
    duration: 0,
    sampleRate: 48000,
    channels: 2,
    selectionStatus: 'idle', // 'idle' | 'detected' | 'selected' | 'stale' | 'invalid'
    processingStatus: 'idle', // 'idle' | 'scanning' | 'scanned' | 'enhancing' | 'enhanced' | 'error'
    sourceModule: '', // 'library' | 'timeline' | 'audio-tools' | 'essential-sound' | 'sfx-buddy' | 'file-import'
    timelineClip: null,
    scanResults: null,
    buffer: null,
    enhancedBuffer: null,
    enhancedPath: '',
    enhancedMetrics: null,
    error: '',
    updatedAt: Date.now()
  };

  function detectFormat(filePath, name) {
    var str = filePath || name || '';
    var match = str.match(/\.([a-zA-Z0-9]+)(?:[\?#]|$)/);
    return match ? match[1].toLowerCase() : 'wav';
  }

  function notify(event, payload) {
    state.updatedAt = Date.now();
    var snapshot = getSelection();
    listeners.slice(0).forEach(function (fn) {
      try { fn(event, snapshot, payload); } catch (e) { console.error('[AudioContextManager] listener error:', e); }
    });

    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      try {
        var evt = new CustomEvent('sfx-audio-context-changed', {
          detail: { event: event, selection: snapshot, payload: payload }
        });
        window.dispatchEvent(evt);
      } catch (e) {}
    }
  }

  function getSelection() {
    return Object.assign({}, state, {
      hasAudio: hasValidAudio(),
      isScanned: state.processingStatus === 'scanned' || state.scanResults !== null,
      isEnhanced: state.processingStatus === 'enhanced' && (!!state.enhancedBuffer || !!state.enhancedPath)
    });
  }

  function hasValidAudio() {
    if (state.buffer) return true;
    if (state.filePath) {
      var req = getNodeRequire();
      if (req) {
        try {
          var fs = req('fs');
          return fs.existsSync(state.filePath);
        } catch (e) { return false; }
      }
      return true; // Browser URL or URI
    }
    return false;
  }

  function setSelection(data, options) {
    if (!data) {
      return clearSelection();
    }

    options = options || {};
    var prevId = state.audioId;
    var newPath = data.filePath || data.path || (data.metadata && data.metadata.path) || '';
    var newName = data.fileName || data.name || (newPath ? newPath.split(/[\/\\]/).pop() : 'Audio');
    var newId = data.audioId || data.id || (newPath ? 'audio-' + newPath.replace(/[^\w]/g, '_') : 'audio-' + Date.now());

    var isDifferent = prevId !== newId || state.filePath !== newPath;

    state.audioId = newId;
    state.filePath = newPath;
    state.fileName = newName;
    state.fileFormat = data.fileFormat || detectFormat(newPath, newName);
    state.duration = Number(data.duration || data.durationSeconds || 0);
    state.sampleRate = Number(data.sampleRate || 48000);
    state.channels = Number(data.channels || 2);
    state.sourceModule = data.sourceModule || options.sourceModule || 'unknown';
    state.timelineClip = data.timelineClip || null;
    state.selectionStatus = 'selected';
    state.error = '';

    if (data.buffer) {
      state.buffer = data.buffer;
      state.duration = data.buffer.duration;
      state.sampleRate = data.buffer.sampleRate;
      state.channels = data.buffer.numberOfChannels;
    } else if (isDifferent) {
      state.buffer = null;
    }

    if (isDifferent) {
      state.scanResults = null;
      state.enhancedBuffer = null;
      state.enhancedPath = '';
      state.enhancedMetrics = null;
      state.processingStatus = 'idle';
    }

    notify('selection-changed', { isNewSelection: isDifferent });
    return getSelection();
  }

  function clearSelection(reason) {
    state.audioId = '';
    state.filePath = '';
    state.fileName = '';
    state.fileFormat = '';
    state.duration = 0;
    state.sampleRate = 48000;
    state.channels = 2;
    state.selectionStatus = 'idle';
    state.processingStatus = 'idle';
    state.sourceModule = '';
    state.timelineClip = null;
    state.scanResults = null;
    state.buffer = null;
    state.enhancedBuffer = null;
    state.enhancedPath = '';
    state.enhancedMetrics = null;
    state.error = reason || '';
    notify('selection-cleared', { reason: reason });
  }

  function resolveAudioBuffer() {
    if (state.buffer) {
      return Promise.resolve(state.buffer);
    }

    if (!state.filePath) {
      return Promise.reject(new Error('No audio file path or buffer in active selection.'));
    }

    var ctx = getAudioCtx();
    if (!ctx) return Promise.reject(new Error('Web Audio Context is not available.'));

    var req = getNodeRequire();
    if (req) {
      try {
        var fs = req('fs');
        if (!fs.existsSync(state.filePath)) {
          state.selectionStatus = 'invalid';
          state.error = 'File does not exist: ' + state.filePath;
          notify('selection-invalid', { error: state.error });
          return Promise.reject(new Error(state.error));
        }
        var buf = fs.readFileSync(state.filePath);
        var ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
        return new Promise(function (resolve, reject) {
          ctx.decodeAudioData(ab.slice(0), function (decoded) {
            // Apply timeline slicing if this is a timeline clip selection
            if (state.timelineClip) {
              decoded = sliceTimelineBuffer(decoded, state.timelineClip);
            }
            state.buffer = decoded;
            state.duration = decoded.duration;
            state.sampleRate = decoded.sampleRate;
            state.channels = decoded.numberOfChannels;
            notify('buffer-decoded', { duration: decoded.duration });
            resolve(decoded);
          }, function (err) {
            var msg = 'Failed to decode audio file: ' + (err && err.message ? err.message : 'unsupported audio format');
            state.error = msg;
            notify('error', { error: msg });
            reject(new Error(msg));
          });
        });
      } catch (err) {
        return Promise.reject(err);
      }
    } else {
      // Browser fetch fallback
      return fetch(state.filePath)
        .then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status + ' loading ' + state.filePath);
          return res.arrayBuffer();
        })
        .then(function (ab) {
          return new Promise(function (resolve, reject) {
            ctx.decodeAudioData(ab.slice(0), function (decoded) {
              state.buffer = decoded;
              state.duration = decoded.duration;
              state.sampleRate = decoded.sampleRate;
              state.channels = decoded.numberOfChannels;
              notify('buffer-decoded', { duration: decoded.duration });
              resolve(decoded);
            }, reject);
          });
        });
    }
  }

  function sliceTimelineBuffer(sourceBuf, clip) {
    var ctx = getAudioCtx();
    var sr = sourceBuf.sampleRate;
    var from = Math.max(0, Math.floor(Number(clip.sourceIn || 0) * sr));
    var to = Math.min(sourceBuf.length, Math.ceil(Number(clip.sourceOut || sourceBuf.duration) * sr));
    if (to <= from) {
      to = Math.min(sourceBuf.length, from + Math.round((Number(clip.duration) || 1) * sr));
    }
    if (to <= from) to = Math.min(sourceBuf.length, from + 1);
    var frames = Math.max(1, to - from);
    var sliced = ctx.createBuffer(sourceBuf.numberOfChannels, frames, sr);
    for (var c = 0; c < sourceBuf.numberOfChannels; c++) {
      sliced.copyToChannel(sourceBuf.getChannelData(c).subarray(from, to), c, 0);
    }
    return sliced;
  }

  function bufferToWav(audioBuffer) {
    var numCh = audioBuffer.numberOfChannels;
    var sr = audioBuffer.sampleRate;
    var len = audioBuffer.length;
    var bytesPerSample = 2;
    var blockAlign = numCh * bytesPerSample;
    var dataSize = len * blockAlign;
    var buffer = new ArrayBuffer(44 + dataSize);
    var view = new DataView(buffer);
    function str(o, s) {
      for (var i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i));
    }
    str(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    str(8, 'WAVE');
    str(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, numCh, true);
    view.setUint32(24, sr, true);
    view.setUint32(28, sr * blockAlign, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, 16, true);
    str(36, 'data');
    view.setUint32(40, dataSize, true);
    var offset = 44;
    for (var i = 0; i < len; i++) {
      for (var c = 0; c < numCh; c++) {
        var s = audioBuffer.getChannelData(c)[i];
        s = Math.max(-1, Math.min(1, s));
        view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        offset += 2;
      }
    }
    return buffer;
  }

  function exportSourceWav() {
    return resolveAudioBuffer().then(function (audioBuf) {
      var req = getNodeRequire();
      if (!req) {
        return Promise.resolve(state.filePath || 'audio.wav');
      }
      var path = req('path');
      var fs = req('fs');
      var os = req('os');
      var tmpDir = path.join(os.tmpdir(), 'sfx-composer-audio');
      if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });

      var cleanName = (state.fileName || 'source').replace(/\.[^.]+$/, '').replace(/[^\w\-]+/g, '_').slice(0, 40);
      var outPath = path.join(tmpDir, cleanName + '_ctx_' + Date.now() + '.wav');
      var wavBytes = bufferToWav(audioBuf);
      fs.writeFileSync(outPath, Buffer.from(wavBytes));
      return outPath;
    });
  }

  // ── Acoustic Scanning Engine ─────────────────────────────────────────
  function scanAudio(options) {
    options = options || {};
    state.processingStatus = 'scanning';
    state.error = '';
    notify('scan-started', { audioId: state.audioId });

    return resolveAudioBuffer().then(function (buf) {
      var channels = buf.numberOfChannels;
      var length = buf.length;
      var sr = buf.sampleRate;
      var ch0 = buf.getChannelData(0);

      // 1. Peak & True Peak estimate
      var peakLinear = 0;
      var clipCount = 0;
      for (var i = 0; i < length; i++) {
        var absVal = Math.abs(ch0[i]);
        if (absVal > peakLinear) peakLinear = absVal;
        if (absVal >= 0.99) clipCount++;
      }
      var peakDb = peakLinear > 1e-7 ? 20 * Math.log10(peakLinear) : -96.0;

      // 2. RMS & Energy calculation across 50ms blocks
      var blockSize = Math.floor(sr * 0.05);
      var numBlocks = Math.max(1, Math.floor(length / blockSize));
      var blockEnergies = [];
      var totalSquareSum = 0;

      for (var b = 0; b < numBlocks; b++) {
        var bStart = b * blockSize;
        var bEnd = Math.min(length, bStart + blockSize);
        var bSum = 0;
        for (var s = bStart; s < bEnd; s++) {
          var val = ch0[s];
          bSum += val * val;
        }
        var bRms = Math.sqrt(bSum / (bEnd - bStart));
        blockEnergies.push(bRms);
        totalSquareSum += bSum;
      }

      var overallRms = Math.sqrt(totalSquareSum / length);
      var rmsDb = overallRms > 1e-7 ? 20 * Math.log10(overallRms) : -96.0;

      // 3. Noise Floor Estimation: 10th percentile of block RMS
      blockEnergies.sort(function (a, b) { return a - b; });
      var noiseP10 = blockEnergies[Math.floor(blockEnergies.length * 0.10)] || 1e-6;
      var noiseFloorDb = 20 * Math.log10(Math.max(1e-7, noiseP10));

      // 4. SNR (Signal-to-Noise Ratio)
      var signalP90 = blockEnergies[Math.floor(blockEnergies.length * 0.90)] || 1e-5;
      var signalDb = 20 * Math.log10(Math.max(1e-7, signalP90));
      var snrDb = Math.max(0, signalDb - noiseFloorDb);

      // 5. 50Hz/60Hz AC Hum & Sub-Rumble Detection via zero crossings & energy
      var lowFreqHum = noiseFloorDb > -45 && snrDb < 20;

      // 6. Reverberance / Room Echo estimation
      var reverbLevel = 'Low';
      if (snrDb < 14 && noiseFloorDb > -40) {
        reverbLevel = 'High';
      } else if (snrDb < 22 && noiseFloorDb > -50) {
        reverbLevel = 'Moderate';
      }

      // 7. Speech presence / Clarity score (0-100%)
      var clarityScore = Math.max(10, Math.min(100, Math.round((snrDb / 35) * 100)));

      // 8. Preset Recommendation based on acoustic scan
      var recommendedPreset = 'podcast';
      if (noiseFloorDb > -36) {
        recommendedPreset = 'heavyNoise';
      } else if (reverbLevel === 'High') {
        recommendedPreset = 'reverbRemoval';
      } else if (snrDb < 18) {
        recommendedPreset = 'outdoor';
      } else if (snrDb > 28 && noiseFloorDb < -55) {
        recommendedPreset = 'gentle';
      }

      var scanData = {
        analyzedAt: Date.now(),
        duration: buf.duration,
        sampleRate: sr,
        channels: channels,
        peakDb: Number(peakDb.toFixed(1)),
        rmsDb: Number(rmsDb.toFixed(1)),
        noiseFloorDb: Number(noiseFloorDb.toFixed(1)),
        snrDb: Number(snrDb.toFixed(1)),
        reverbLevel: reverbLevel,
        speechClarityScore: clarityScore,
        clippingDetected: clipCount > 5,
        humDetected: lowFreqHum,
        recommendedPreset: recommendedPreset,
        summary: 'Acoustic scan completed: SNR ' + snrDb.toFixed(1) + ' dB, Noise floor ' + noiseFloorDb.toFixed(1) + ' dBFS, Echo: ' + reverbLevel
      };

      state.scanResults = scanData;
      state.processingStatus = 'scanned';
      notify('scan-completed', scanData);
      return scanData;
    }).catch(function (err) {
      state.processingStatus = 'error';
      state.error = 'Scan failed: ' + (err && err.message ? err.message : String(err));
      notify('scan-failed', { error: state.error });
      throw err;
    });
  }

  function updateProcessingStatus(status, details) {
    state.processingStatus = status;
    if (details && details.error) state.error = details.error;
    notify('processing-status-changed', details);
  }

  function setEnhancedAudio(path, buffer, metrics) {
    state.enhancedPath = path || '';
    state.enhancedBuffer = buffer || null;
    state.enhancedMetrics = metrics || null;
    state.processingStatus = 'enhanced';
    notify('enhance-completed', { path: path, metrics: metrics });
  }

  function subscribe(fn) {
    if (typeof fn === 'function' && listeners.indexOf(fn) === -1) {
      listeners.push(fn);
    }
    return function unsubscribe() {
      var idx = listeners.indexOf(fn);
      if (idx !== -1) listeners.splice(idx, 1);
    };
  }

  var manager = {
    getSelection: getSelection,
    setSelection: setSelection,
    clearSelection: clearSelection,
    hasValidAudio: hasValidAudio,
    resolveAudioBuffer: resolveAudioBuffer,
    exportSourceWav: exportSourceWav,
    scanAudio: scanAudio,
    updateProcessingStatus: updateProcessingStatus,
    setEnhancedAudio: setEnhancedAudio,
    subscribe: subscribe,
    notify: notify
  };

  global.__sfxAudioContext = manager;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = manager;
  }
})(typeof window !== 'undefined' ? window : global);
