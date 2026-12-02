/*
  SFX Composer — Scene Sound Designer (End-to-End Local-First Engine)

  Workflow:
    1. Read active Premiere Pro sequence (or AE comp) via host `comp.analysis`
    2. Extract sequence timing, resolution, frame rate, video/audio tracks, clips, and gaps
    3. Segment timeline into scenes based on cuts and audio opportunities
    4. Formulate contextual prompt with sequence intelligence
    5. Ollama LLM generates structured sound design events (JSON)
    6. Two-tier sound library engine matches events to verified local SFX assets
    7. Visual Event Editor provides selection checkboxes, time editing, sound preview & replacement
    8. User approves: safe sequential placement into host timeline via `sfx.import`
*/
(function () {
  'use strict';

  var RUN_PREFIX = 'scene-ai-';
  var MAX_CANDIDATES = 6;
  var DEFAULT_SCENE_SEC = 5;

  var ICON = {
    film:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 12h18M3 8h4M3 16h4M17 8h4M17 16h4"/></svg>',
    back:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
    spark:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"/></svg>',
    check:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
    cross:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
    swap:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 16V4M7 4L3 8M7 4l4 4M17 8v12M17 20l4-4M17 20l-4-4"/></svg>'
  };

  var panel = null;
  var bodyEl = null;
  var diskAssetsCache = null;

  var state = {
    busy: false,
    phase: 'idle', // idle | analyzing | planning | ready | applying | error
    message: '',
    comp: null,
    scenes: [],
    plan: null, // { scenes: [{id,start,end,description,events:[]}] }
    replacingEventId: null,
    searchFilter: '',
    cancelled: false,
    host: {
      checking: true,
      bridge: false,
      hostKind: '', // premiere | aftereffects | ''
      preferredHost: '',
      hasTimeline: false,
      timelineName: '',
      timelineKind: '',
      sequences: [],
      error: '',
      detail: ''
    },
    ae: {
      checking: true,
      bridge: false,
      hostKind: '',
      hasComp: false,
      compName: '',
      error: '',
      detail: ''
    },
    ollama: {
      checking: true,
      installed: false,
      running: false,
      models: [],
      modelNames: [],
      version: '',
      error: '',
      detail: '',
      status: 'unknown',
      hasVisionModel: false,
      inferenceStatus: 'idle',
      inferenceError: ''
    },
    connectionsReady: false
  };

  function logDev() {
    try {
      var args = ['[SceneAI]'].concat([].slice.call(arguments));
      if (window.__sfxDebug && typeof window.__sfxDebug.info === 'function') {
        window.__sfxDebug.info(args.join(' '));
      } else if (typeof console !== 'undefined' && console.log) {
        console.log.apply(console, args);
      }
    } catch (e) {}
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function fmtTime(sec) {
    sec = Math.max(0, Number(sec) || 0);
    var m = Math.floor(sec / 60);
    var s = Math.floor(sec % 60);
    var f = Math.floor((sec - Math.floor(sec)) * 100);
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s + '.' + (f < 10 ? '0' : '') + f;
  }

  function services() {
    return window.__sfxServices || null;
  }

  function bridge() {
    var s = services();
    return s && s.bridge ? s.bridge : null;
  }

  function library() {
    var s = services();
    return s && s.library ? s.library : null;
  }

  function audio() {
    var s = services();
    return s && s.audio ? s.audio : null;
  }

  function localAI() {
    return window.__localAIManager || null;
  }

  /* ------------------------------------------------------------------ *
   * Library Search & Asset Resolution
   * ------------------------------------------------------------------ */
  function getLibraryAssets() {
    var lib = library();
    if (lib) {
      if (typeof lib.allEntries === 'function') {
        try {
          var all = lib.allEntries();
          if (Array.isArray(all) && all.length > 0) return all;
        } catch (e) {}
      }
      if (typeof lib.entries === 'function') {
        try {
          var ent = lib.entries();
          if (Array.isArray(ent) && ent.length > 0) return ent;
        } catch (e2) {}
      }
      if (Array.isArray(lib.assets) && lib.assets.length > 0) {
        return lib.assets;
      }
    }

    if (diskAssetsCache && diskAssetsCache.length > 0) {
      return diskAssetsCache;
    }

    try {
      if (typeof window !== 'undefined' && window.require) {
        var fs = window.require('fs');
        var path = window.require('path');
        var appData = (typeof process !== 'undefined' && process.env && process.env.APPDATA) || 'C:/Users/visua/AppData/Roaming';
        var indexPath = path.join(appData, 'SFX Composer', 'library-index.json');
        if (fs.existsSync(indexPath)) {
          var raw = fs.readFileSync(indexPath, 'utf8');
          var parsed = JSON.parse(raw);
          if (parsed && parsed.data && Array.isArray(parsed.data.assets)) {
            diskAssetsCache = parsed.data.assets;
            return diskAssetsCache;
          }
        }
      }
    } catch (e3) {}

    return [];
  }

  function tokenize(text) {
    return String(text || '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(function (t) {
        return t.length >= 2 && !/^[0-9]+$/.test(t);
      });
  }

  function stripExt(name) {
    return String(name || '').replace(/\.(wav|mp3|aif|aiff|flac|ogg|m4a|aac|wma)$/i, '');
  }

  function searchLibrary(query, limit) {
    limit = limit || MAX_CANDIDATES;
    var assets = getLibraryAssets();
    if (!assets || !assets.length) return [];

    var qTokens = tokenize(query);
    if (!qTokens.length) return [];

    var scored = [];
    for (var i = 0; i < assets.length; i++) {
      var e = assets[i];
      var name = stripExt(e.name || e.fileName || '');
      var path = e.path || e.id || '';
      var folder = '';
      try {
        folder = String(path).replace(/\\/g, '/').split('/').slice(-3, -1).join(' ');
      } catch (err) {}
      var hay = tokenize(name + ' ' + folder + ' ' + ((e.tags || (e.metadata && e.metadata.tags)) || []).join(' '));
      var score = 0;
      for (var t = 0; t < qTokens.length; t++) {
        var qt = qTokens[t];
        for (var h = 0; h < hay.length; h++) {
          if (hay[h] === qt) score += 3;
          else if (hay[h].indexOf(qt) === 0 || qt.indexOf(hay[h]) === 0) score += 1.5;
          else if (hay[h].indexOf(qt) >= 0) score += 0.5;
        }
      }
      if (score > 0) {
        scored.push({
          score: score,
          path: path,
          name: e.name || name,
          id: e.id || path,
          duration: e.durationSeconds || e.duration || 1.0
        });
      }
    }
    scored.sort(function (a, b) {
      return b.score - a.score;
    });

    var seen = Object.create(null);
    var out = [];
    for (var j = 0; j < scored.length && out.length < limit; j++) {
      var norm = String(scored[j].path).replace(/\\/g, '/').toLowerCase();
      if (seen[norm]) continue;
      seen[norm] = true;
      out.push(scored[j]);
    }
    return out;
  }

  function resolveEventToAsset(ev, hints) {
    // Score against combined contextual fields: search_query, suggested_sound, description, event_type
    var combinedQuery = [ev.search_query, ev.suggested_sound, ev.description, ev.event_type]
      .filter(Boolean)
      .join(' ');
    var targetDur = Number(ev.duration) || 0;

    function rankWithDuration(list) {
      if (!list || !list.length) return [];
      if (targetDur <= 0) return list;
      return list.slice().sort(function (a, b) {
        var durDiffA = Math.abs((Number(a.duration) || targetDur) - targetDur);
        var durDiffB = Math.abs((Number(b.duration) || targetDur) - targetDur);
        var bonusA = durDiffA <= 1.5 ? 1.5 : 0;
        var bonusB = durDiffB <= 1.5 ? 1.5 : 0;
        return (b.score + bonusB) - (a.score + bonusA);
      });
    }

    // 1. Try searchLibrary with specific search_query
    if (ev.search_query) {
      var byQuery = rankWithDuration(searchLibrary(ev.search_query, 6));
      if (byQuery && byQuery.length) {
        return { primary: byQuery[0], candidates: byQuery.slice(0, 4) };
      }
    }

    // 2. Try searchLibrary with suggested_sound
    if (ev.suggested_sound) {
      var bySound = rankWithDuration(searchLibrary(ev.suggested_sound, 6));
      if (bySound && bySound.length) {
        return { primary: bySound[0], candidates: bySound.slice(0, 4) };
      }
    }

    // 3. Try combined contextual query (description + event_type)
    if (combinedQuery) {
      var byCtx = rankWithDuration(searchLibrary(combinedQuery, 6));
      if (byCtx && byCtx.length) {
        return { primary: byCtx[0], candidates: byCtx.slice(0, 4) };
      }
    }

    // 4. Try hints if matched
    var name = String(ev.suggested_sound || ev.soundName || ev.query || '').toLowerCase();
    for (var i = 0; i < (hints || []).length; i++) {
      for (var j = 0; j < hints[i].matches.length; j++) {
        var m = hints[i].matches[j];
        if (String(m.name).toLowerCase().indexOf(name) >= 0 || name.indexOf(String(m.name).toLowerCase()) >= 0) {
          return { primary: m, candidates: [m] };
        }
      }
    }

    // 5. Try role/event_type category match (no unrelated generic whoosh/impact fallback)
    var role = String(ev.event_type || ev.role || '').toLowerCase();
    if (role) {
      var byRole = rankWithDuration(searchLibrary(role, 4));
      if (byRole && byRole.length) {
        return { primary: byRole[0], candidates: byRole };
      }
    }

    return null;
  }

  /* ------------------------------------------------------------------ *
   * Scene Segmentation
   * ------------------------------------------------------------------ */
  function segmentScenes(comp) {
    var duration = Math.max(0.1, Number(comp.durationSeconds) || 0);
    var layers = [];

    // 1. Video tracks / clips
    (comp.videoTracks || []).forEach(function (track) {
      if (!track || !Array.isArray(track.clips)) return;
      track.clips.forEach(function (clip) {
        if (!clip) return;
        var inSec = Number(clip.startSeconds) || 0;
        var dur = Number(clip.durationSeconds) || 0;
        var outSec = Number(clip.endSeconds) || (inSec + dur);
        layers.push({
          name: clip.name || 'Video Clip',
          inPoint: inSec,
          outPoint: outSec > inSec ? outSec : inSec + 0.5,
          hasVideo: true,
          hasAudio: false
        });
      });
    });

    // 2. Audio tracks / clips (detect dialogue, music, sfx)
    var dialogueSpans = [];
    var musicSpans = [];
    (comp.audioTracks || []).forEach(function (track) {
      if (!track || !Array.isArray(track.clips)) return;
      track.clips.forEach(function (clip) {
        if (!clip) return;
        var inSec = Number(clip.startSeconds) || 0;
        var dur = Number(clip.durationSeconds) || 0;
        var outSec = Number(clip.endSeconds) || (inSec + dur);
        var sub = clip.subtype || 'audio';
        if (sub === 'dialogue') dialogueSpans.push({ start: inSec, end: outSec });
        if (sub === 'music') musicSpans.push({ start: inSec, end: outSec });
        layers.push({
          name: clip.name || 'Audio Clip',
          inPoint: inSec,
          outPoint: outSec > inSec ? outSec : inSec + 0.5,
          hasVideo: false,
          hasAudio: true,
          subtype: sub
        });
      });
    });

    // 3. AE composition layers fallback
    if (!layers.length && Array.isArray(comp.layers)) {
      layers = comp.layers.filter(function (L) {
        return L && L.enabled !== false && !L.isCamera && !L.isLight;
      });
    }

    // Collect cut points from clip in-points and track boundaries
    var cuts = { 0: true };
    layers.forEach(function (L) {
      var t = Number(L.inPoint);
      if (t > 0.05 && t < duration - 0.05) cuts[Math.round(t * 100) / 100] = true;
    });

    var cutList = Object.keys(cuts)
      .map(Number)
      .sort(function (a, b) {
        return a - b;
      });

    // If few cuts, segment every DEFAULT_SCENE_SEC (5s)
    if (cutList.length < 2) {
      cutList = [];
      for (var t = 0; t < duration; t += DEFAULT_SCENE_SEC) cutList.push(t);
    }
    if (cutList[0] !== 0) cutList.unshift(0);
    cutList.push(duration);

    // Merge tiny fragments (< 0.8s)
    var merged = [0];
    for (var i = 1; i < cutList.length - 1; i++) {
      if (cutList[i] - merged[merged.length - 1] >= 0.8) merged.push(cutList[i]);
    }
    merged.push(duration);

    var scenes = [];
    for (var s = 0; s < merged.length - 1; s++) {
      var start = merged[s];
      var end = merged[s + 1];
      if (end - start < 0.25) continue;
      var active = layers.filter(function (L) {
        return Number(L.inPoint) < end && Number(L.outPoint) > start;
      });
      var names = active
        .map(function (L) {
          return L.name;
        })
        .slice(0, 10);
      var hasVideo = active.some(function (L) {
        return L.hasVideo;
      });
      var hasAudio = active.some(function (L) {
        return L.hasAudio;
      });
      var hasDlg = dialogueSpans.some(function (d) {
        return d.start < end && d.end > start;
      });
      var hasMus = musicSpans.some(function (m) {
        return m.start < end && m.end > start;
      });

      var desc = names.length ? names.slice(0, 3).join(', ') : 'Scene ' + (s + 1);
      scenes.push({
        id: 's' + (s + 1),
        start: start,
        end: end,
        duration: end - start,
        layerNames: names,
        hasVideo: hasVideo,
        hasAudio: hasAudio,
        hasDialogue: hasDlg,
        hasMusic: hasMus,
        description: desc
      });
    }

    if (scenes.length > 20) {
      var step = Math.ceil(scenes.length / 20);
      scenes = scenes.filter(function (_, idx) {
        return idx % step === 0;
      });
    }
    return scenes;
  }

  /* ------------------------------------------------------------------ *
   * Contextual Keyword Gathering & Prompt Generation
   * ------------------------------------------------------------------ */
  function extractContextQueries(comp, scenes) {
    var rawText = (comp.name || '') + ' ';
    scenes.forEach(function (sc) {
      rawText += sc.layerNames.join(' ') + ' ';
    });
    var tokens = tokenize(rawText);
    var candidates = [];
    var stopWords = { mp4: 1, mov: 1, wav: 1, aif: 1, clip: 1, video: 1, audio: 1, track: 1, sequence: 1, untitled: 1 };

    tokens.forEach(function (t) {
      if (!stopWords[t] && t.length >= 3 && candidates.indexOf(t) === -1) {
        candidates.push(t);
      }
    });

    var baseCategories = ['foley', 'door', 'water', 'footsteps', 'whoosh', 'impact', 'ambience', 'transition', 'room tone'];
    baseCategories.forEach(function (c) {
      if (candidates.indexOf(c) === -1) candidates.push(c);
    });

    return candidates.slice(0, 12);
  }

  function gatherHints(scenes, comp) {
    var hints = [];
    var queries = extractContextQueries(comp, scenes);
    queries.forEach(function (q) {
      var matches = searchLibrary(q, 4);
      if (matches.length) {
        hints.push({ query: q, matches: matches });
      }
    });
    return hints;
  }

  function buildPlannerPrompt(comp, scenes, hints) {
    var sceneBlock = scenes
      .map(function (sc, i) {
        var cues = [];
        if (sc.hasVideo) cues.push('video cut');
        if (sc.hasDialogue) cues.push('contains dialogue (keep clear)');
        if (sc.hasMusic) cues.push('contains music');
        if (!sc.hasAudio) cues.push('silent (needs sound design)');
        return (
          (i + 1) +
          '. Scene ' + sc.id.toUpperCase() + ' [' + fmtTime(sc.start) + ' – ' + fmtTime(sc.end) + '] (' +
          sc.duration.toFixed(2) + 's) clips: ' + (sc.layerNames.join(' | ') || 'visual action') +
          ' [' + cues.join(', ') + ']'
        );
      })
      .join('\n');

    var hintSample = hints
      .map(function (h) {
        return '- ' + h.query + ': ' + h.matches.map(function (m) { return m.name; }).slice(0, 3).join(', ');
      })
      .slice(0, 8)
      .join('\n');

    var userCtx = state.sceneContext ? ('USER SCENE DESCRIPTION:\n' + String(state.sceneContext).trim() + '\n\n') : '';
    return (
      'You are a Lead Film & Video Sound Designer creating a sound design plan for a video sequence in Adobe Premiere Pro.\n' +
      'SEQUENCE NAME: "' + (comp.name || 'Untitled Sequence') + '"\n' +
      'DURATION: ' + (comp.durationSeconds || 0).toFixed(2) + 's, FPS: ' + (comp.frameRate || 24) + ', RES: ' + (comp.width || 1920) + 'x' + (comp.height || 1080) + '\n\n' +
      userCtx +
      'SCENES & TIMELINE STRUCTURE:\n' +
      sceneBlock + '\n\n' +
      'AVAILABLE LOCAL SFX CATEGORIES:\n' +
      hintSample + '\n\n' +
      'INSTRUCTIONS:\n' +
      'For each scene, design 1 to 3 realistic, impactful sound events (foley, ambience, impact, whoosh, transition).\n' +
      'Every event must contain:\n' +
      '- "timestamp": float (exact timeline second in sequence where sound starts)\n' +
      '- "duration": float (sound duration in seconds)\n' +
      '- "event_type": string ("foley" | "impact" | "whoosh" | "transition" | "ambience" | "ui")\n' +
      '- "description": string (visual action description)\n' +
      '- "suggested_sound": string (descriptive sound title)\n' +
      '- "search_query": string (2-4 search keywords to find this sound in the local SFX library)\n' +
      '- "confidence": float (0.80 to 0.98)\n' +
      '- "gainDb": float (-12 to +3 dB)\n\n' +
      'Return STRICT JSON ONLY matching this format:\n' +
      '{\n' +
      '  "scenes": [\n' +
      '    {\n' +
      '      "id": "s1",\n' +
      '      "description": "Angela in bathroom",\n' +
      '      "events": [\n' +
      '        {\n' +
      '          "timestamp": 0.5,\n' +
      '          "duration": 1.5,\n' +
      '          "event_type": "foley",\n' +
      '          "description": "Bathroom door opens and closes",\n' +
      '          "suggested_sound": "Door Close Wood",\n' +
      '          "search_query": "door handle close",\n' +
      '          "confidence": 0.92,\n' +
      '          "gainDb": -3\n' +
      '        }\n' +
      '      ]\n' +
      '    }\n' +
      '  ]\n' +
      '}'
    );
  }

  function parsePlan(raw, scenes, hints) {
    var data = null;
    try {
      var cleaned = String(raw || '').trim();
      var fenceStart = cleaned.indexOf('```');
      if (fenceStart >= 0) {
        var jsonMarker = cleaned.indexOf('\n', fenceStart);
        var fenceEnd = cleaned.lastIndexOf('```');
        if (fenceEnd > jsonMarker) {
          cleaned = cleaned.slice(jsonMarker + 1, fenceEnd);
        }
      }
      var a = cleaned.indexOf('{');
      var b = cleaned.lastIndexOf('}');
      if (a >= 0 && b > a) cleaned = cleaned.slice(a, b + 1);
      cleaned = cleaned.replace(/\/\/.*$/gm, '');
      cleaned = cleaned.replace(/,\s*([}\]])/g, '$1');
      data = JSON.parse(cleaned);
    } catch (e) {
      logDev('parsePlan JSON syntax error:', e && e.message ? e.message : String(e));
      return null;
    }

    if (!data) return null;

    // Handle root events array schema
    if (Array.isArray(data.events) && !Array.isArray(data.scenes)) {
      var grouped = Object.create(null);
      data.events.forEach(function (ev) {
        var t = Number(ev.timestamp != null ? ev.timestamp : ev.startSeconds) || 0;
        var matchedSc = scenes.find(function (sc) { return t >= sc.start && t < sc.end; }) || scenes[0];
        if (matchedSc) {
          grouped[matchedSc.id] = grouped[matchedSc.id] || [];
          grouped[matchedSc.id].push(ev);
        }
      });
      data.scenes = scenes.map(function (sc) {
        return {
          id: sc.id,
          description: sc.description,
          events: grouped[sc.id] || []
        };
      });
    }

    if (!Array.isArray(data.scenes)) return null;

    var outScenes = scenes.map(function (sc) {
      var ai = data.scenes.find(function (s) {
        return s.id === sc.id || String(s.id).replace(/\D/g, '') === String(sc.id).replace(/\D/g, '');
      }) || data.scenes[scenes.indexOf(sc)];

      var rawEvents = (ai && ai.events) || [];
      var events = [];

      for (var e = 0; e < rawEvents.length && events.length < 4; e++) {
        var ev = rawEvents[e] || {};
        var matchRes = resolveEventToAsset(ev, hints);
        if (!matchRes || !matchRes.primary || !matchRes.primary.path) continue;

        var primary = matchRes.primary;
        var absTime = ev.timestamp != null ? Number(ev.timestamp) : (sc.start + (Number(ev.offsetSeconds) || 0));
        if (absTime < sc.start) absTime = sc.start;
        if (absTime > sc.end) absTime = Math.max(sc.start, sc.end - 0.2);

        var conf = Number(ev.confidence);
        if (!isFinite(conf) || conf <= 0) conf = 0.90;

        events.push({
          id: sc.id + '-e' + (events.length + 1),
          path: primary.path,
          name: primary.name,
          description: String(ev.description || ev.suggested_sound || primary.name),
          role: String(ev.event_type || ev.role || 'transition').toLowerCase(),
          suggested_sound: String(ev.suggested_sound || primary.name),
          search_query: String(ev.search_query || ''),
          offsetSeconds: absTime - sc.start,
          absSeconds: absTime,
          duration: Number(ev.duration) || primary.duration || 1.0,
          gainDb: Math.max(-24, Math.min(12, Number(ev.gainDb) || 0)),
          confidence: Math.min(0.99, Math.max(0.70, conf)),
          included: true,
          candidates: matchRes.candidates || [primary]
        });
      }

      return {
        id: sc.id,
        start: sc.start,
        end: sc.end,
        duration: sc.duration,
        description: (ai && ai.description) || sc.description,
        layerNames: sc.layerNames,
        events: events
      };
    });

    return { scenes: outScenes, generatedAt: Date.now() };
  }

  /* ------------------------------------------------------------------ *
   * Host Connection & Analysis Execution
   * ------------------------------------------------------------------ */
  function ollamaBaseUrl() {
    var ai = localAI();
    if (ai && typeof ai.getOllamaUrl === 'function') return ai.getOllamaUrl();
    return 'http://localhost:11434';
  }

  function checkOllamaStatus() {
    var base = ollamaBaseUrl().replace(/\/$/, '');
    var url = base + '/api/tags';
    logDev('Ollama check →', url);

    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = setTimeout(function () {
      try {
        if (controller) controller.abort();
      } catch (e) {}
    }, 4000);

    return fetch(url, { method: 'GET', signal: controller ? controller.signal : undefined })
      .then(function (res) {
        clearTimeout(timer);
        if (!res.ok) return { running: false, models: [] };
        return res.json().then(function (data) {
          return { running: true, models: (data && data.models) || [] };
        });
      })
      .catch(function (err) {
        clearTimeout(timer);
        return { running: false, models: [], error: err.message };
      })
      .then(function (remote) {
        var models = remote.models || [];
        var names = models.map(function (m) { return m && m.name ? String(m.name) : ''; }).filter(Boolean);
        var hasVision = names.some(function (n) { return /vision|llava|moondream|minicpm/i.test(n); });

        var status = 'unknown';
        var error = '';
        var detail = '';

        if (remote.running) {
          if (!names.length) {
            status = 'no-models';
            error = 'Ollama is running but has no models installed.';
            detail = 'Run in terminal: ollama pull llama3.2';
          } else {
            status = 'ready';
            detail = 'Server online · ' + names.length + ' model(s): ' + names.slice(0, 3).join(', ');
          }
        } else {
          status = 'not-running';
          error = 'Ollama is not running on ' + base;
          detail = 'Start Ollama app or run "ollama serve" in terminal.';
        }

        state.ollama.checking = false;
        state.ollama.running = !!remote.running;
        state.ollama.models = models;
        state.ollama.modelNames = names;
        state.ollama.hasVisionModel = hasVision;
        state.ollama.status = status;
        state.ollama.error = error;
        state.ollama.detail = detail;

        return state.ollama;
      });
  }

  function hostLabel(kind) {
    if (kind === 'premiere') return 'Premiere Pro';
    if (kind === 'aftereffects') return 'After Effects';
    return 'Adobe Premiere Pro';
  }

  function timelineWord(kind, hostKind) {
    if (kind === 'sequence' || hostKind === 'premiere') return 'sequence';
    return 'composition';
  }

  var analysisRequestId = 100000;
  function invokeAnalysis(fallbackBridge) {
    var cep = window.__adobe_cep__;
    if (!cep || typeof cep.evalScript !== 'function') {
      return fallbackBridge.invoke('comp.analysis', {});
    }
    var id = analysisRequestId++;
    var request = JSON.stringify({ id: id, command: 'comp.analysis', params: {}, v: 1 });
    var script = 'SFXBox.dispatch(' + JSON.stringify(request) + ')';
    return new Promise(function (resolve, reject) {
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        reject(new Error('Timeline analysis did not respond within 30 seconds.'));
      }, 30000);
      cep.evalScript(script, function (reply) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        var text = String(reply || '');
        var magic = '@@SFXBOX_REPLY@@';
        if (text.indexOf(magic) !== 0) {
          reject(new Error('Invalid host reply: ' + text.slice(0, 160)));
          return;
        }
        try {
          var envelope = JSON.parse(text.slice(magic.length));
          if (!envelope.ok) {
            reject(new Error((envelope.error && envelope.error.message) || 'comp.analysis failed.'));
            return;
          }
          resolve(envelope.result);
        } catch (e) {
          reject(new Error('Malformed JSON: ' + e.message));
        }
      });
    });
  }

  function checkHostStatus() {
    logDev('Host bridge check…');
    var b = bridge();
    if (!b || typeof b.invoke !== 'function') {
      state.host = {
        checking: false,
        bridge: false,
        hostKind: 'premiere',
        hasTimeline: false,
        timelineName: '',
        timelineKind: 'sequence',
        sequences: [],
        error: 'Host bridge is not available.',
        detail: 'Open Adobe Premiere Pro and open Window → Extensions → SFX Composer.'
      };
      state.ae = Object.assign({}, state.host);
      return Promise.resolve(state.host);
    }

    return b.invoke('system.handshake', { nonce: 'scene-ai-' + Date.now() })
      .catch(function (err) {
        return { __error: err };
      })
      .then(function (hs) {
        if (hs && hs.__error) {
          state.host = {
            checking: false,
            bridge: false,
            hostKind: 'premiere',
            hasTimeline: false,
            timelineName: '',
            timelineKind: 'sequence',
            sequences: [],
            error: 'Could not connect to host scripting bridge.',
            detail: (hs.__error && hs.__error.message) || 'Is Premiere Pro running with SFX Composer?'
          };
          state.ae = Object.assign({}, state.host);
          return state.host;
        }

        var hostKind = (hs && (hs.hostKind || hs.host)) || 'premiere';
        return invokeAnalysis(b)
          .then(function (analysis) {
            var present = !!(analysis && analysis.present);
            var kind = (analysis && analysis.kind) || (hostKind === 'premiere' ? 'sequence' : 'composition');
            var word = timelineWord(kind, hostKind);
            state.host = {
              checking: false,
              bridge: true,
              hostKind: hostKind || (analysis && analysis.host) || 'premiere',
              hasTimeline: present,
              timelineName: present ? (analysis.name || '') : '',
              timelineKind: kind,
              sequences: (analysis && analysis.sequences) || [],
              error: present ? '' : 'No active ' + word + ' open.',
              detail: present
                ? 'Connected to ' + hostLabel(hostKind) + ' · Active ' + word + ': “' + (analysis.name || 'Untitled') + '”'
                : 'Bridge connected to ' + hostLabel(hostKind) + ', but no active ' + word + ' is open.'
            };
            if (present) state.comp = analysis;
            state.ae = Object.assign({}, state.host);
            logDev('Host status ok:', state.host.hostKind, 'name:', state.host.timelineName);
            return state.host;
          })
          .catch(function (err) {
            var msg = err && err.message ? err.message : String(err);
            state.host = {
              checking: false,
              bridge: true,
              hostKind: hostKind,
              hasTimeline: false,
              timelineName: '',
              timelineKind: hostKind === 'premiere' ? 'sequence' : 'composition',
              sequences: [],
              error: 'Timeline query failed.',
              detail: msg
            };
            state.ae = Object.assign({}, state.host);
            return state.host;
          });
      });
  }

  function refreshConnections() {
    state.host.checking = true;
    state.ollama.checking = true;
    state.connectionsReady = false;
    render();

    return Promise.all([checkHostStatus(), checkOllamaStatus()])
      .then(function () {
        state.connectionsReady = true;
        render();
      })
      .catch(function () {
        state.connectionsReady = true;
        render();
      });
  }

  function canAnalyzeComposition() {
    return !!(state.host.bridge && state.host.hasTimeline && !state.busy);
  }

  function canUseLocalAI() {
    return state.ollama.status === 'ready' && state.ollama.modelNames.length > 0;
  }

  /* ------------------------------------------------------------------ *
   * Pipeline Execution
   * ------------------------------------------------------------------ */
  function finishWithHeuristic() {
    var scenes = state.scenes.map(function (sc) {
      var contextWords = sc.layerNames.join(' ') || (state.comp && state.comp.name) || 'foley impact whoosh';
      var matches = searchLibrary(contextWords, 3);
      if (!matches.length) matches = searchLibrary('whoosh impact foley', 3);

      var events = matches.slice(0, 2).map(function (m, idx) {
        var off = idx === 0 ? 0.2 : Math.min(1.0, sc.duration * 0.4);
        return {
          id: sc.id + '-e' + (idx + 1),
          path: m.path,
          name: m.name,
          description: 'Library sound matched for ' + sc.description,
          role: idx === 0 ? 'foley' : 'impact',
          suggested_sound: m.name,
          search_query: contextWords,
          offsetSeconds: off,
          absSeconds: sc.start + off,
          duration: m.duration || 1.0,
          gainDb: idx === 0 ? -3 : 0,
          confidence: 0.82,
          included: true,
          candidates: matches
        };
      });

      return {
        id: sc.id,
        start: sc.start,
        end: sc.end,
        duration: sc.duration,
        description: sc.description,
        layerNames: sc.layerNames,
        events: events
      };
    });

    state.plan = {
      scenes: scenes,
      generatedAt: Date.now(),
      warning: 'Local AI unavailable — plan generated using library keyword matching.'
    };
    state.phase = 'ready';
    state.message = state.plan.warning;
    state.busy = false;
    render();
  }

  function runPipeline() {
    if (state.busy) return;

    if (!state.host.bridge) {
      state.phase = 'error';
      state.message = 'Adobe host bridge is not connected. Open Premiere Pro with SFX Composer.';
      render();
      return;
    }
    if (!state.host.hasTimeline) {
      var w = timelineWord(state.host.timelineKind, state.host.hostKind);
      state.phase = 'error';
      state.message = 'No active ' + w + ' in ' + hostLabel(state.host.hostKind) + '. Open a ' + w + ', then press Analyze.';
      render();
      return;
    }

    state.busy = true;
    state.cancelled = false;
    state.phase = 'analyzing';
    state.message = 'Reading active sequence “' + (state.host.timelineName || 'Untitled Sequence') + '” from ' + hostLabel(state.host.hostKind) + '…';
    state.plan = null;
    render();

    var b = bridge();
    invokeAnalysis(b)
      .then(function (comp) {
        if (state.cancelled) throw new Error('Cancelled.');
        state.comp = comp;
        state.scenes = segmentScenes(comp);
        state.message = 'Analyzed ' + state.scenes.length + ' scenes in “' + (comp.name || 'Sequence') + '” (' + fmtTime(comp.durationSeconds) + '). Querying sound library…';
        render();

        var hints = gatherHints(state.scenes, comp);
        var ai = localAI();

        if (!canUseLocalAI() || !ai || typeof ai.generate !== 'function') {
          logDev('Local AI offline or not ready — using heuristic fallback');
          state.ollama.inferenceStatus = 'failed';
          state.ollama.inferenceError = 'Ollama model not ready';
          finishWithHeuristic();
          return;
        }

        var configuredModel = (ai && typeof ai.getStatus === 'function' && ai.getStatus() && ai.getStatus().model) || '';
        var targetModel = (configuredModel && state.ollama.modelNames.indexOf(configuredModel) !== -1)
          ? configuredModel
          : ((state.ollama.modelNames && state.ollama.modelNames[0]) || configuredModel || 'llama3.2:latest');
        state.ollama.inferenceStatus = 'running';
        state.phase = 'planning';
        state.message = 'Generating scene sound design plan with ' + targetModel + '…';
        render();

        var prompt = buildPlannerPrompt(state.comp, state.scenes, hints);

        function runOllamaAttempt(attemptNum) {
          return ai.generate(prompt, {
            model: targetModel,
            format: 'json',
            temperature: attemptNum > 1 ? 0.1 : 0.2,
            timeoutMs: 90000
          }).then(function (raw) {
            if (state.cancelled) throw new Error('Cancelled.');
            var plan = parsePlan(raw, state.scenes, hints);
            if (!plan || !plan.scenes.some(function (sc) { return sc.events.length > 0; })) {
              if (attemptNum < 2) {
                logDev('AI plan returned 0 matched events — retrying once with lower temperature');
                return runOllamaAttempt(attemptNum + 1);
              }
              return null;
            }
            return plan;
          }).catch(function (err) {
            if (state.cancelled) throw err;
            if (attemptNum < 2) {
              logDev('Ollama attempt 1 failed, retrying:', err.message);
              return runOllamaAttempt(attemptNum + 1);
            }
            throw err;
          });
        }

        return runOllamaAttempt(1)
          .then(function (plan) {
            if (!plan) {
              logDev('AI plan returned 0 matched events — falling back to heuristic');
              state.ollama.inferenceStatus = 'failed';
              state.ollama.inferenceError = 'Model returned 0 matched sound events';
              finishWithHeuristic();
              return;
            }

            state.ollama.inferenceStatus = 'success';
            state.plan = plan;
            state.phase = 'ready';
            state.message = 'Plan ready (AI-generated with ' + targetModel + ') — review events, then Approve & Add to ' + hostLabel(state.host.hostKind) + '.';
            state.busy = false;
            render();
          })
          .catch(function (err) {
            logDev('Ollama inference threw:', err.message);
            state.ollama.inferenceStatus = 'failed';
            state.ollama.inferenceError = err.message;
            finishWithHeuristic();
          });
      })
      .catch(function (err) {
        state.busy = false;
        state.phase = 'error';
        state.message = err.message || String(err);
        render();
      });
  }

  /* ------------------------------------------------------------------ *
   * Plan Event Management & User Edits
   * ------------------------------------------------------------------ */
  function countSelectedEvents() {
    if (!state.plan || !Array.isArray(state.plan.scenes)) return 0;
    var count = 0;
    state.plan.scenes.forEach(function (sc) {
      (sc.events || []).forEach(function (ev) {
        if (ev.included) count++;
      });
    });
    return count;
  }

  function countTotalEvents() {
    if (!state.plan || !Array.isArray(state.plan.scenes)) return 0;
    var count = 0;
    state.plan.scenes.forEach(function (sc) {
      count += (sc.events || []).length;
    });
    return count;
  }

  function selectAllEvents(included) {
    if (!state.plan || !Array.isArray(state.plan.scenes)) return;
    state.plan.scenes.forEach(function (sc) {
      (sc.events || []).forEach(function (ev) {
        ev.included = !!included;
      });
    });
    render();
  }

  function removeEvent(scId, evId) {
    if (!state.plan) return;
    var sc = state.plan.scenes.find(function (s) { return s.id === scId; });
    if (sc) {
      sc.events = sc.events.filter(function (e) { return e.id !== evId; });
      render();
    }
  }

  function replaceEventSound(scId, evId, newAsset) {
    if (!state.plan || !newAsset) return;
    var sc = state.plan.scenes.find(function (s) { return s.id === scId; });
    if (sc) {
      var ev = sc.events.find(function (e) { return e.id === evId; });
      if (ev) {
        ev.path = newAsset.path;
        ev.name = newAsset.name;
        ev.duration = newAsset.duration || ev.duration;
        state.replacingEventId = null;
        render();
      }
    }
  }

  /* ------------------------------------------------------------------ *
   * Host Placement
   * ------------------------------------------------------------------ */
  function applyPlan() {
    if (!state.plan || state.busy) return;

    var events = [];
    state.plan.scenes.forEach(function (sc) {
      (sc.events || []).forEach(function (ev) {
        if (ev.included && ev.path) events.push(ev);
      });
    });

    // Prevent duplicate stacked placement at identical timestamp
    var seen = Object.create(null);
    events = events.filter(function (ev) {
      var key = String(ev.path) + '@' + Math.round((Number(ev.absSeconds) || 0) * 100);
      if (seen[key]) return false;
      seen[key] = true;
      return true;
    });

    if (!events.length) {
      state.message = 'No events selected to place. Check at least one event above.';
      render();
      return;
    }

    var b = bridge();
    if (!b) {
      state.message = 'Host bridge unavailable.';
      render();
      return;
    }

    state.busy = true;
    state.phase = 'applying';
    state.message = 'Placing ' + events.length + ' sound(s) into ' + hostLabel(state.host.hostKind) + ' sequence…';
    render();

    var runId = RUN_PREFIX + Date.now().toString(36);
    var chain = Promise.resolve({ ok: 0, fail: 0 });

    events.forEach(function (ev) {
      chain = chain.then(function (acc) {
        if (state.cancelled) return acc;
        return b.invoke('sfx.import', {
          path: ev.path,
          startSeconds: ev.absSeconds,
          atPlayhead: false,
          snapToFrame: true,
          gainDb: ev.gainDb || 0,
          runId: runId,
          preventDuplicate: true
        })
          .then(function (res) {
            if (res && res.placed) {
              acc.ok += 1;
              try {
                if (window.__sfxAnalytics && window.__sfxAnalytics.track) {
                  window.__sfxAnalytics.track('sound_imported', {
                    path: ev.path,
                    name: ev.name,
                    placed: true
                  });
                }
              } catch (e) {}
            } else if (res && res.duplicate) {
              logDev('Skipped duplicate placement:', ev.path);
            } else {
              acc.fail += 1;
            }
            state.message = 'Placed ' + acc.ok + ' / ' + events.length + '…';
            render();
            return acc;
          })
          .catch(function () {
            acc.fail += 1;
            return acc;
          });
      });
    });

    chain.then(function (acc) {
      state.busy = false;
      state.phase = 'ready';
      state.message =
        'Done: Successfully placed ' + acc.ok + ' sound(s) into ' + hostLabel(state.host.hostKind) +
        (acc.fail ? ' (' + acc.fail + ' failed)' : '') +
        '. Use Edit > Undo in ' + hostLabel(state.host.hostKind) + ' if needed.';
      render();
    });
  }

  /* ------------------------------------------------------------------ *
   * UI Rendering
   * ------------------------------------------------------------------ */
  function previewPath(path) {
    var a = audio();
    if (a && typeof a.playNow === 'function') {
      try {
        a.playNow({ path: path, id: path });
      } catch (e) {}
    }
  }

  function statusDotClass(ok, checking, warn) {
    if (checking) return 'is-checking';
    if (ok) return 'is-ok';
    if (warn) return 'is-warn';
    return 'is-bad';
  }

  function renderConnectionCard(title, opts) {
    var card = el('div', 'sfx-sd__conn');
    var head = el('div', 'sfx-sd__conn-head');
    var dot = el('span', 'sfx-sd__dot ' + statusDotClass(opts.ok, opts.checking, opts.warn));
    head.appendChild(dot);
    head.appendChild(el('strong', '', title));
    head.appendChild(el('span', 'sfx-sd__conn-state', opts.checking ? 'Checking…' : opts.stateLabel));
    card.appendChild(head);
    if (opts.detail) card.appendChild(el('div', 'sfx-sd__conn-detail', opts.detail));
    if (opts.error && !opts.ok) card.appendChild(el('div', 'sfx-sd__conn-error', opts.error));
    if (opts.actions && opts.actions.length) {
      var row = el('div', 'sfx-sd__conn-actions');
      opts.actions.forEach(function (a) {
        var b = el('button', 'sfx-sd__btn sfx-sd__btn--small', a.label);
        b.type = 'button';
        b.addEventListener('click', a.onClick);
        row.appendChild(b);
      });
      card.appendChild(row);
    }
    return card;
  }

  function render() {
    if (!bodyEl) return;
    bodyEl.innerHTML = '';

    var totalEvents = countTotalEvents();
    var selectedEvents = countSelectedEvents();
    var h = state.host;
    var hostOk = h.bridge && h.hasTimeline;
    var hostWarn = h.bridge && !h.hasTimeline;
    var word = timelineWord(h.timelineKind, h.hostKind);

    // 1. Connection Cards
    var connWrap = el('div', 'sfx-sd__connections');
    connWrap.appendChild(
      renderConnectionCard(hostLabel(h.hostKind), {
        checking: h.checking,
        ok: hostOk,
        warn: hostWarn,
        stateLabel: h.checking ? 'Checking…' : !h.bridge ? 'Disconnected' : h.hasTimeline ? 'Connected' : 'No ' + word,
        detail: h.detail || '',
        error: h.error,
        actions: [{ label: 'Retry', onClick: refreshConnections }]
      })
    );

    var o = state.ollama;
    var oOk = o.status === 'ready' && o.inferenceStatus !== 'failed';
    var oWarn = o.status !== 'ready' || o.inferenceStatus === 'failed';
    var oDetail = 'Server: ' + (o.running ? 'Connected' : 'Offline') +
      ' · Model: ' + (o.modelNames[0] || 'None') +
      ' · Inference: ' + (o.inferenceStatus === 'success' ? 'Successful' : o.inferenceStatus === 'running' ? 'Running…' : o.inferenceStatus === 'failed' ? 'Failed' : 'Ready');

    connWrap.appendChild(
      renderConnectionCard('Ollama Local AI', {
        checking: o.checking,
        ok: oOk,
        warn: oWarn,
        stateLabel: o.checking ? 'Checking…' : o.status === 'ready' ? (o.inferenceStatus === 'success' ? 'AI Ready (Inference OK)' : 'Ready') : 'Unavailable',
        detail: oDetail,
        error: o.error || o.inferenceError,
        actions: [{ label: 'Retry', onClick: refreshConnections }]
      })
    );
    bodyEl.appendChild(connWrap);

    // 2. Vision & Analysis Mode Banner
    var modeBanner = el('div', 'sfx-sd__appstrip');
    var bannerText = 'Active Sequence: “' + (h.timelineName || 'Untitled Sequence') + '” · ' + hostLabel(h.hostKind);
    if (!o.hasVisionModel) {
      bannerText += ' · Analysis Mode: Structural Timeline Intelligence (Clips, cuts, names & audio gaps). Visual pixel vision is inactive because a vision model (e.g. llama3.2-vision) is not currently installed.';
    } else {
      bannerText += ' · Vision Model Active: Frame transition analysis enabled.';
    }
    modeBanner.appendChild(el('div', 'sfx-sd__appstrip-text', bannerText));
    bodyEl.appendChild(modeBanner);

    // 3. Main Action Toolbar
    var toolbar = el('div', 'sfx-sd__toolbar');
    var analyzeBtn = el('button', 'sfx-sd__btn sfx-sd__btn--primary');
    analyzeBtn.type = 'button';
    analyzeBtn.disabled = state.busy || !canAnalyzeComposition();
    analyzeBtn.textContent = state.plan ? 'Regenerate Plan' : (h.hostKind === 'premiere' ? 'Analyze Sequence' : 'Analyze Composition');
    analyzeBtn.addEventListener('click', runPipeline);
    toolbar.appendChild(analyzeBtn);

    if (state.busy) {
      var cancel = el('button', 'sfx-sd__btn', 'Cancel');
      cancel.type = 'button';
      cancel.addEventListener('click', function () {
        state.cancelled = true;
        state.busy = false;
        state.phase = 'idle';
        state.message = 'Cancelled.';
        render();
      });
      toolbar.appendChild(cancel);
    }

    if (state.plan && !state.busy) {
      if (totalEvents > 0) {
        var apply = el('button', 'sfx-sd__btn sfx-sd__btn--accent');
        apply.type = 'button';
        apply.disabled = selectedEvents === 0;
        apply.textContent = 'Approve & Add to ' + hostLabel(h.hostKind) + (selectedEvents > 0 ? ' (' + selectedEvents + ')' : '');
        apply.title = selectedEvents > 0 ? 'Place ' + selectedEvents + ' selected sounds into ' + hostLabel(h.hostKind) : 'Select at least one sound event to place';
        apply.addEventListener('click', applyPlan);
        toolbar.appendChild(apply);
      }
    }
    bodyEl.appendChild(toolbar);

    // 4. Status Message
    if (state.message) {
      var status = el('div', 'sfx-sd__status' + (state.phase === 'error' ? ' is-error' : ''));
      status.textContent = state.message;
      bodyEl.appendChild(status);
    }

    // 5. AI Timeline Control (Collapsible / Compact)
    (function renderAiControl() {
      var tc = window.__sfxTimelineControl;
      var box = el('div', 'sfx-sd__ai-control');
      box.appendChild(el('h3', 'sfx-sd__h', 'AI Timeline Control'));
      var row = el('div', 'sfx-sd__ai-row');
      var input = document.createElement('input');
      input.type = 'text';
      input.className = 'sfx-sd__ai-input';
      input.placeholder = 'e.g. Seek to 00:05 · Play · Pause · Inspect · Find whoosh';
      input.value = (tc && tc.getState().input) || '';
      row.appendChild(input);

      var go = el('button', 'sfx-sd__btn sfx-sd__btn--primary', 'Run');
      go.type = 'button';
      go.addEventListener('click', function () {
        if (!tc) return;
        var textCmd = input.value.trim();
        if (!textCmd) return;
        tc.getState().input = textCmd;
        state.message = 'Running command…';
        render();
        tc.handle(textCmd)
          .then(function (result) {
            state.message = result.needsApproval ? 'Plan ready — approve to place audio.' : 'Command finished.';
            render();
          })
          .catch(function (err) {
            state.message = err.message || String(err);
            render();
          });
      });
      row.appendChild(go);
      box.appendChild(row);

      var quick = el('div', 'sfx-sd__ai-quick');
      [['Playhead 0', 'Seek to 00:00'], ['Play', 'Play'], ['Pause', 'Pause'], ['Inspect', 'Inspect sequence']].forEach(function (pair) {
        var b = el('button', 'sfx-sd__btn sfx-sd__btn--small', pair[0]);
        b.type = 'button';
        b.addEventListener('click', function () {
          input.value = pair[1];
          go.click();
        });
        quick.appendChild(b);
      });
      box.appendChild(quick);

      if (tc) {
        var st = tc.getState();
        if (st.pendingPlan && st.pendingPlan.pendingPlace) {
          var pend = st.pendingPlan.pendingPlace;
          var approveBox = el('div', 'sfx-sd__status', 'Pending approval: Place “' + (pend.name || pend.path) + '” at ' + (pend.seconds != null ? Number(pend.seconds).toFixed(2) + 's' : 'playhead'));
          box.appendChild(approveBox);
          var ap = el('button', 'sfx-sd__btn sfx-sd__btn--accent', 'Approve & Place');
          ap.type = 'button';
          ap.addEventListener('click', function () {
            tc.approve().then(function (res) {
              state.message = res.message || 'Operation confirmed.';
              render();
            });
          });
          box.appendChild(ap);
        }
      }
      bodyEl.appendChild(box);
    })();

    // 6. Sequence Summary
    if (state.comp && state.comp.present) {
      var sum = el('div', 'sfx-sd__summary');
      sum.appendChild(
        el(
          'div',
          '',
          hostLabel(h.hostKind) + ' · Sequence: “' + (state.comp.name || 'Untitled Sequence') + '” · ' +
          fmtTime(state.comp.durationSeconds) + ' · ' + Math.round(state.comp.frameRate || 24) + ' fps' +
          (state.comp.width ? ' · ' + state.comp.width + '×' + state.comp.height : '') +
          ' · ' + ((state.comp.videoTracks || []).length) + 'V / ' + ((state.comp.audioTracks || []).length) + 'A tracks'
        )
      );
      bodyEl.appendChild(sum);
    }

    // 7. Visual Event Editor
    if (state.plan) {
      if (totalEvents === 0) {
        var emptyCard = el('div', 'sfx-sd__empty');
        emptyCard.appendChild(el('h3', '', 'No sound events generated'));
        emptyCard.appendChild(el('p', '', 'The analysis finished, but no suitable sound events were generated for this sequence. Try clicking "Regenerate Plan" to re-analyze.'));
        bodyEl.appendChild(emptyCard);
        return;
      }

      // Batch selection bar
      var batchBar = el('div', 'sfx-sd__batch-bar');
      batchBar.appendChild(el('span', 'sfx-sd__batch-count', selectedEvents + ' of ' + totalEvents + ' sound events selected'));
      var selectAllBtn = el('button', 'sfx-sd__btn sfx-sd__btn--small', 'Select All');
      selectAllBtn.type = 'button';
      selectAllBtn.addEventListener('click', function () { selectAllEvents(true); });
      batchBar.appendChild(selectAllBtn);

      var deselectAllBtn = el('button', 'sfx-sd__btn sfx-sd__btn--small', 'Deselect All');
      deselectAllBtn.type = 'button';
      deselectAllBtn.addEventListener('click', function () { selectAllEvents(false); });
      batchBar.appendChild(deselectAllBtn);
      bodyEl.appendChild(batchBar);

      // Render Scenes & Events
      state.plan.scenes.forEach(function (sc) {
        var card = el('div', 'sfx-sd__scene');
        var head = el('div', 'sfx-sd__scene-head');
        head.appendChild(el('strong', '', sc.id.toUpperCase() + ' · ' + fmtTime(sc.start) + ' – ' + fmtTime(sc.end)));
        head.appendChild(el('span', 'sfx-sd__scene-desc', sc.description || ''));
        card.appendChild(head);

        if (sc.layerNames && sc.layerNames.length) {
          card.appendChild(el('div', 'sfx-sd__layers', 'Clips: ' + sc.layerNames.slice(0, 6).join(', ')));
        }

        if (!sc.events.length) {
          card.appendChild(el('div', 'sfx-sd__muted', 'No sound design events in this scene segment.'));
        } else {
          sc.events.forEach(function (ev) {
            var row = el('div', 'sfx-sd__event' + (ev.included ? '' : ' is-off'));

            // Checkbox
            var check = document.createElement('input');
            check.type = 'checkbox';
            check.checked = !!ev.included;
            check.addEventListener('change', function () {
              ev.included = check.checked;
              render();
            });
            row.appendChild(check);

            // Time & Meta
            var meta = el('div', 'sfx-sd__event-meta');
            var topRow = el('div', 'sfx-sd__event-top');

            // Role badge
            var roleBadge = el('span', 'sfx-sd__role-badge sfx-sd__role-badge--' + (ev.role || 'foley'), ev.role || 'sfx');
            topRow.appendChild(roleBadge);

            // Name
            topRow.appendChild(el('span', 'sfx-sd__event-name', ev.name));

            // Confidence
            if (ev.confidence) {
              var pct = Math.round(ev.confidence * 100);
              topRow.appendChild(el('span', 'sfx-sd__confidence-pill', pct + '% match'));
            }
            meta.appendChild(topRow);

            // Subtitle
            var subText = fmtTime(ev.absSeconds) + ' (' + ev.duration.toFixed(1) + 's) · ' + ev.description;
            meta.appendChild(el('div', 'sfx-sd__event-sub', subText));
            row.appendChild(meta);

            // Preview button
            var prev = el('button', 'sfx-sd__icon-btn');
            prev.type = 'button';
            prev.title = 'Preview sound';
            prev.innerHTML = ICON.play;
            prev.addEventListener('click', function () {
              previewPath(ev.path);
            });
            row.appendChild(prev);

            // Replace sound button
            var replaceBtn = el('button', 'sfx-sd__icon-btn');
            replaceBtn.type = 'button';
            replaceBtn.title = 'Replace with alternative sound';
            replaceBtn.innerHTML = ICON.swap;
            replaceBtn.addEventListener('click', function () {
              state.replacingEventId = state.replacingEventId === ev.id ? null : ev.id;
              state.searchFilter = '';
              render();
            });
            row.appendChild(replaceBtn);

            // Gain slider
            var gain = document.createElement('input');
            gain.type = 'range';
            gain.min = '-18';
            gain.max = '6';
            gain.step = '1';
            gain.value = String(ev.gainDb || 0);
            gain.title = 'Gain: ' + (ev.gainDb || 0) + ' dB';
            gain.addEventListener('input', function () {
              ev.gainDb = Number(gain.value);
              gain.title = 'Gain: ' + ev.gainDb + ' dB';
            });
            row.appendChild(gain);

            // Delete event button
            var delBtn = el('button', 'sfx-sd__icon-btn sfx-sd__icon-btn--del');
            delBtn.type = 'button';
            delBtn.title = 'Remove event';
            delBtn.innerHTML = ICON.cross;
            delBtn.addEventListener('click', function () {
              removeEvent(sc.id, ev.id);
            });
            row.appendChild(delBtn);

            card.appendChild(row);

            // Sound Replacement Dropdown / Picker
            if (state.replacingEventId === ev.id) {
              var picker = el('div', 'sfx-sd__replacement-picker');
              var pickerHead = el('div', 'sfx-sd__picker-head', 'Select alternative sound from library:');
              picker.appendChild(pickerHead);

              var searchInp = document.createElement('input');
              searchInp.type = 'text';
              searchInp.className = 'sfx-sd__picker-search';
              searchInp.placeholder = 'Search library for sounds…';
              searchInp.value = state.searchFilter;
              searchInp.addEventListener('input', function () {
                state.searchFilter = searchInp.value;
                render();
              });
              picker.appendChild(searchInp);

              var candidateList = (state.searchFilter && state.searchFilter.length >= 2)
                ? searchLibrary(state.searchFilter, 6)
                : (ev.candidates || []);

              if (!candidateList.length) {
                picker.appendChild(el('div', 'sfx-sd__muted', 'No matching sounds found.'));
              } else {
                candidateList.forEach(function (cand) {
                  var candRow = el('div', 'sfx-sd__candidate-row');
                  candRow.appendChild(el('span', 'sfx-sd__candidate-name', cand.name));

                  var pBtn = el('button', 'sfx-sd__btn sfx-sd__btn--small', 'Preview');
                  pBtn.type = 'button';
                  pBtn.addEventListener('click', function (e) {
                    e.stopPropagation();
                    previewPath(cand.path);
                  });
                  candRow.appendChild(pBtn);

                  var pickBtn = el('button', 'sfx-sd__btn sfx-sd__btn--small sfx-sd__btn--primary', 'Use Sound');
                  pickBtn.type = 'button';
                  pickBtn.addEventListener('click', function () {
                    replaceEventSound(sc.id, ev.id, cand);
                  });
                  candRow.appendChild(pickBtn);

                  picker.appendChild(candRow);
                });
              }
              card.appendChild(picker);
            }
          });
        }
        bodyEl.appendChild(card);
      });
    } else {
      // Idle Empty State
      if (!state.busy && state.phase === 'idle') {
        var empty = el('div', 'sfx-sd__empty');
        empty.appendChild(el('h2', '', 'Design sound for sequence “' + (h.timelineName || 'Untitled Sequence') + '”'));
        empty.appendChild(
          el(
            'p',
            '',
            'Click "Analyze Sequence" to inspect video cuts, dialogue, and audio opportunities. Ollama local AI will generate a tailored sound design plan matched to your verified local sound library.'
          )
        );
        bodyEl.appendChild(empty);
      }
    }
  }

  function setOpen(opening) {
    if (!panel) build();
    if (opening) {
      panel.classList.add('is-open');
      render();
      refreshConnections();
    } else {
      panel.classList.remove('is-open');
    }
    if (window.__sfxHeaderMenu && window.__sfxHeaderMenu.refresh) {
      try {
        window.__sfxHeaderMenu.refresh();
      } catch (e) {}
    }
  }

  function build() {
    if (panel) return;
    panel = el('div', 'sfx-sd');
    panel.id = 'sfx-scene-designer';

    var header = el('div', 'sfx-sd__header');
    var back = el('button', 'sfx-sd__back');
    back.type = 'button';
    back.innerHTML = ICON.back + '<span>Back</span>';
    back.addEventListener('click', function () {
      setOpen(false);
    });
    header.appendChild(back);
    var title = el('div', 'sfx-sd__title');
    title.innerHTML = ICON.film + '<span>Scene Sound Designer</span>';
    header.appendChild(title);
    panel.appendChild(header);

    bodyEl = el('div', 'sfx-sd__body');
    panel.appendChild(bodyEl);
    document.body.appendChild(panel);

    window.__sfxSceneDesigner = {
      isOpen: function () {
        return panel && panel.classList.contains('is-open');
      },
      setOpen: function (open) {
        if (open && typeof window !== 'undefined' && window.__sfxAuth && typeof window.__sfxAuth.registerModule === 'function') {
          window.__sfxAuth.registerModule('viz-flow');
        }
        return setOpen(open);
      },
      getState: function () {
        return state;
      },
      runPipeline: runPipeline,
      applyPlan: applyPlan
    };
    if (typeof window !== 'undefined' && window.__sfxAuth && typeof window.__sfxAuth.registerModule === 'function') {
      window.__sfxAuth.registerModule('viz-flow');
    }
  }

  function start() {
    build();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
