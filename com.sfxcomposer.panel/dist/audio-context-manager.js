/*
  SFX Composer — Centralized Audio Context & Audio Selection Manager
  Manages cross-system audio selection, acoustic scanning, and enhancement pipeline state
  across all plugin modules (Library, Essential Sound, Audio Tools / Enhancer, Timeline, SFX Buddy).
*/
(function (global) {
  'use strict';

  var listeners = [];
  var audioCtx = null;
  var pendingDecode = null;
  var activeScanToken = 0;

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
    if (audioCtx && audioCtx.state === 'closed') {
      audioCtx = null;
    }
    if (!audioCtx) {
      var AC = global.AudioContext || global.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      try { audioCtx.resume(); } catch (e) {}
    }
    return audioCtx;
  }

  function dispose() {
    pendingDecode = null;
    state.buffer = null;
    state.enhancedBuffer = null;
    if (audioCtx && typeof audioCtx.close === 'function' && audioCtx.state !== 'closed') {
      try { audioCtx.close(); } catch (e) {}
    }
    audioCtx = null;
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('beforeunload', dispose);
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

  var lastExistsPath = '';
  var lastExistsVal = false;
  var lastExistsAt = 0;
  var MAX_DECODE_BYTES = 128 * 1024 * 1024; // 128 MB OOM guard for CEP renderer

  function hasValidAudio() {
    if (state.buffer) return true;
    if (state.filePath) {
      var now = Date.now();
      if (state.filePath === lastExistsPath && (now - lastExistsAt) < 2500) {
        return lastExistsVal;
      }
      var req = getNodeRequire();
      if (req) {
        try {
          var fs = req('fs');
          lastExistsPath = state.filePath;
          lastExistsVal = fs.existsSync(state.filePath);
          lastExistsAt = now;
          return lastExistsVal;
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

  function readFileAsync(fs, filePath) {
    if (fs.promises && typeof fs.promises.readFile === 'function') {
      return fs.promises.readFile(filePath);
    }
    return new Promise(function (resolve, reject) {
      fs.readFile(filePath, function (err, data) {
        if (err) reject(err);
        else resolve(data);
      });
    });
  }

  function decodeBufferWithCtx(ctx, ab) {
    return new Promise(function (resolve, reject) {
      ctx.decodeAudioData(ab, function (decoded) {
        if (!decoded || decoded.length <= 0 || decoded.numberOfChannels <= 0) {
          reject(new Error('Decoded audio buffer is empty or corrupted.'));
          return;
        }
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
  }

  function statFileAsync(fs, filePath) {
    if (fs.promises && typeof fs.promises.stat === 'function') {
      return fs.promises.stat(filePath);
    }
    return new Promise(function (resolve, reject) {
      fs.stat(filePath, function (err, st) {
        if (err) reject(err);
        else resolve(st);
      });
    });
  }

  function resolveAudioBuffer() {
    if (state.buffer) {
      return Promise.resolve(state.buffer);
    }

    if (!state.filePath) {
      return Promise.reject(new Error('No audio file path or buffer in active selection.'));
    }

    var cacheKey = state.audioId + '|' + state.filePath;
    if (pendingDecode && pendingDecode.key === cacheKey) {
      return pendingDecode.promise;
    }

    var ctx = getAudioCtx();
    if (!ctx) return Promise.reject(new Error('Web Audio Context is not available.'));

    var req = getNodeRequire();
    var p;
    if (req) {
      var fs = req('fs');
      p = statFileAsync(fs, state.filePath).then(function (st) {
        if (st && st.size > MAX_DECODE_BYTES) {
          throw new Error('Audio file exceeds in-memory decode limit (' + Math.round(st.size / (1024 * 1024)) + ' MB > 128 MB). Use Python/offline enhance or a shorter clip.');
        }
        return readFileAsync(fs, state.filePath);
      }).then(function (buf) {
        if (!buf || buf.length === 0) {
          throw new Error('Audio file is empty: ' + state.filePath);
        }
        var ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
        return decodeBufferWithCtx(ctx, ab);
      }).catch(function (err) {
        if (err && err.code === 'ENOENT') {
          state.selectionStatus = 'invalid';
          state.error = 'File does not exist: ' + state.filePath;
          notify('selection-invalid', { error: state.error });
          throw new Error(state.error);
        }
        throw err;
      });
    } else {
      p = fetch(state.filePath)
        .then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status + ' loading ' + state.filePath);
          return res.arrayBuffer();
        })
        .then(function (ab) {
          return decodeBufferWithCtx(ctx, ab);
        });
    }

    pendingDecode = {
      key: cacheKey,
      promise: p.then(function (res) {
        if (pendingDecode && pendingDecode.key === cacheKey) pendingDecode = null;
        return res;
      }, function (err) {
        if (pendingDecode && pendingDecode.key === cacheKey) pendingDecode = null;
        throw err;
      })
    };
    return pendingDecode.promise;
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
    var chData = [];
    for (var ch = 0; ch < numCh; ch++) {
      chData.push(audioBuffer.getChannelData(ch));
    }
    var pcm16 = new Int16Array(buffer, 44, len * numCh);
    var outIdx = 0;
    for (var i = 0; i < len; i++) {
      for (var c = 0; c < numCh; c++) {
        var s = chData[c][i];
        if (s > 1) s = 1;
        else if (s < -1) s = -1;
        pcm16[outIdx++] = s < 0 ? (s * 0x8000) | 0 : (s * 0x7fff) | 0;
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
      if (fs.promises && typeof fs.promises.writeFile === 'function') {
        return fs.promises.writeFile(outPath, Buffer.from(wavBytes)).then(function () { return outPath; });
      }
      return new Promise(function (resolve, reject) {
        fs.writeFile(outPath, Buffer.from(wavBytes), function (err) {
          if (err) reject(err);
          else resolve(outPath);
        });
      });
    });
  }

  // ── Acoustic Scanning Engine (Chunked Non-Blocking) ──────────────────
  function scanAudio(options) {
    options = options || {};
    var myToken = ++activeScanToken;
    state.processingStatus = 'scanning';
    state.error = '';
    notify('scan-started', { audioId: state.audioId });

    return resolveAudioBuffer().then(function (buf) {
      if (myToken !== activeScanToken) {
        throw new Error('Scan cancelled by newer selection.');
      }
      var channels = buf ? buf.numberOfChannels : 0;
      var length = buf ? buf.length : 0;
      var sr = buf ? buf.sampleRate : 0;
      if (!channels || !length || !sr) {
        throw new Error('Cannot scan empty or corrupted audio buffer.');
      }
      var ch0 = buf.getChannelData(0);
      var blockSize = Math.max(1, Math.floor(sr * 0.05));
      var numBlocks = Math.max(1, Math.floor(length / blockSize));
      var blockEnergies = new Array(numBlocks);
      var peakLinear = 0;
      var clipCount = 0;
      var totalSquareSum = 0;
      var bIdx = 0;
      var BLOCKS_PER_CHUNK = 48; // ~2.4s of audio (~115k samples) -> <8ms per chunk

      return new Promise(function (resolve, reject) {
        function processChunk() {
          if (myToken !== activeScanToken) {
            reject(new Error('Scan cancelled by newer selection.'));
            return;
          }
          var endB = Math.min(numBlocks, bIdx + BLOCKS_PER_CHUNK);
          for (; bIdx < endB; bIdx += 1) {
            var bStart = bIdx * blockSize;
            var bEnd = (bIdx === numBlocks - 1) ? length : Math.min(length, bStart + blockSize);
            var bSum = 0;
            for (var s = bStart; s < bEnd; s += 1) {
              var val = ch0[s];
              var absVal = val < 0 ? -val : val;
              if (absVal > peakLinear) peakLinear = absVal;
              if (absVal >= 0.99) clipCount += 1;
              bSum += val * val;
            }
            var countInBlock = Math.max(1, bEnd - bStart);
            blockEnergies[bIdx] = Math.sqrt(bSum / countInBlock);
            totalSquareSum += bSum;
          }

          if (typeof options.onProgress === 'function') {
            try { options.onProgress(bIdx / numBlocks); } catch (eP) {}
          }

          if (bIdx < numBlocks) {
            setTimeout(processChunk, 0);
            return;
          }

          var peakDb = peakLinear > 1e-7 ? 20 * Math.log10(peakLinear) : -96.0;
          var overallRms = Math.sqrt(totalSquareSum / length);
          var rmsDb = overallRms > 1e-7 ? 20 * Math.log10(overallRms) : -96.0;

          blockEnergies.sort(function (a, b) { return a - b; });
          var noiseP10 = blockEnergies[Math.floor(blockEnergies.length * 0.10)] || 1e-6;
          var noiseFloorDb = 20 * Math.log10(Math.max(1e-7, noiseP10));

          var signalP90 = blockEnergies[Math.floor(blockEnergies.length * 0.90)] || 1e-5;
          var signalDb = 20 * Math.log10(Math.max(1e-7, signalP90));
          var snrDb = Math.max(0, signalDb - noiseFloorDb);

          var lowFreqHum = noiseFloorDb > -45 && snrDb < 20;
          var reverbLevel = 'Low';
          if (snrDb < 14 && noiseFloorDb > -40) {
            reverbLevel = 'High';
          } else if (snrDb < 22 && noiseFloorDb > -50) {
            reverbLevel = 'Moderate';
          }

          var clarityScore = Math.max(10, Math.min(100, Math.round((snrDb / 35) * 100)));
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
          resolve(scanData);
        }

        processChunk();
      });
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
    getAudioCtx: getAudioCtx,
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
    notify: notify,
    dispose: dispose
  };

  global.__sfxAudioContext = manager;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = manager;
  }
})(typeof window !== 'undefined' ? window : global);
