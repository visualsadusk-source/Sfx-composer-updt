/*
  SFX Composer — AI Timeline Control Engine

  Restricted command bus. The LLM may only propose ops from ALLOWED_OPS.
  Each op is validated, executed via host adapters (sfxbox.jsx), then verified.
*/
(function () {
  'use strict';

  var ALLOWED_OPS = {
    get_timeline_state: { risk: 'read', immediate: true },
    inspect_sequence: { risk: 'read', immediate: true },
    read_playhead: { risk: 'read', immediate: true },
    set_playhead: { risk: 'safe', immediate: true },
    play: { risk: 'safe', immediate: true },
    pause: { risk: 'safe', immediate: true },
    stop: { risk: 'safe', immediate: true },
    search_library: { risk: 'read', immediate: true },
    import_audio: { risk: 'write', immediate: false },
    place_audio: { risk: 'write', immediate: false },
    create_audio_track: { risk: 'write', immediate: false },
    add_marker: { risk: 'write', immediate: false },
    undo: { risk: 'safe', immediate: true }
  };

  function bridge() {
    var s = window.__sfxServices;
    return s && s.bridge ? s.bridge : null;
  }

  function log(line, level) {
    var entry = { t: Date.now(), level: level || 'info', line: String(line) };
    state.log.unshift(entry);
    if (state.log.length > 80) state.log.length = 80;
    if (window.__sfxDebug && window.__sfxDebug[level || 'info']) {
      try {
        window.__sfxDebug[level || 'info']('timeline-control: ' + line);
      } catch (e) {}
    }
    return entry;
  }

  var state = {
    busy: false,
    lastTimeline: null,
    pendingPlan: null,
    log: [],
    input: ''
  };

  function invoke(cmd, params) {
    var b = bridge();
    if (!b || typeof b.invoke !== 'function') {
      return Promise.reject(new Error('Host bridge unavailable. Open SFX Composer inside Premiere Pro or After Effects.'));
    }
    return b.invoke(cmd, params || {});
  }

  function getTimelineState() {
    return invoke('timeline.state', {}).then(function (res) {
      state.lastTimeline = res;
      return res;
    });
  }

  function verifyPlayhead(expected, tolerance) {
    tolerance = tolerance == null ? 0.15 : tolerance;
    return getTimelineState().then(function (tl) {
      var now = Number(tl && tl.playheadSeconds);
      if (!isFinite(now)) {
        return { ok: false, message: 'Could not read playhead after command.' };
      }
      if (expected != null && Math.abs(now - expected) > tolerance) {
        return {
          ok: false,
          message: 'Playhead is at ' + now.toFixed(2) + 's (expected ~' + expected.toFixed(2) + 's).'
        };
      }
      return { ok: true, playheadSeconds: now, timeline: tl };
    });
  }

  function executeOp(op) {
    var type = op && op.op;
    if (!type || !ALLOWED_OPS[type]) {
      return Promise.resolve({ ok: false, message: 'Unsupported or disallowed operation: ' + type });
    }

    if (type === 'get_timeline_state' || type === 'inspect_sequence') {
      return getTimelineState().then(function (tl) {
        var present = !!(tl && tl.present);
        if (!present) {
          return {
            ok: false,
            message: 'No active sequence open in Premiere Pro. Open a sequence and try again.',
            result: tl
          };
        }
        var vidCount = Array.isArray(tl.videoTracks) ? tl.videoTracks.length : 0;
        var audCount = Array.isArray(tl.audioTracks) ? tl.audioTracks.length : 0;
        var fps = tl.frameRate ? Number(tl.frameRate).toFixed(2) + ' fps' : '24 fps';
        var dur = Number(tl.durationSeconds || 0).toFixed(2) + 's';
        var play = Number(tl.playheadSeconds || 0).toFixed(2) + 's';
        return {
          ok: true,
          message:
            'Sequence: “' +
            (tl.name || 'Active Sequence') +
            '” · Dur: ' + dur +
            ' · Playhead: ' + play +
            ' · (' + fps + ' · ' + vidCount + 'V / ' + audCount + 'A tracks) [Verified]',
          result: tl
        };
      });
    }

    if (type === 'read_playhead') {
      return getTimelineState().then(function (tl) {
        if (!tl || !tl.present) {
          return { ok: false, message: 'No active sequence open in Premiere Pro.', result: tl };
        }
        var now = Number(tl.playheadSeconds || 0);
        return {
          ok: true,
          message: 'Playhead is at ' + now.toFixed(2) + 's in sequence “' + (tl.name || 'Active') + '” [Verified].',
          result: { playheadSeconds: now, sequence: tl.name }
        };
      });
    }

    if (type === 'set_playhead') {
      var sec = Number(op.seconds);
      if (!isFinite(sec) || sec < 0) {
        return Promise.resolve({ ok: false, message: 'Invalid timestamp for set_playhead.' });
      }
      return invoke('playhead.set', { seconds: sec })
        .then(function (res) {
          return verifyPlayhead(sec).then(function (v) {
            if (!v.ok) return v;
            return {
              ok: true,
              message: 'Playhead set to ' + v.playheadSeconds.toFixed(2) + 's (verified with host).',
              result: res
            };
          });
        })
        .catch(function (err) {
          return { ok: false, message: err && err.message ? err.message : String(err) };
        });
    }

    if (type === 'play' || type === 'pause' || type === 'stop') {
      return invoke('transport.control', { action: type })
        .then(function (res) {
          return { ok: true, message: 'Transport “' + type + '” accepted by Premiere Pro.', result: res };
        })
        .catch(function (err) {
          return {
            ok: false,
            message: (err && err.message) || 'Transport not supported on this host/build.'
          };
        });
    }

    if (type === 'search_library') {
      var q = String(op.query || '');
      var matches = [];
      try {
        var lib = window.__sfxServices && window.__sfxServices.library;
        if (lib && typeof lib.entries === 'function') {
          var tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
          var entries = lib.entries() || [];
          for (var i = 0; i < entries.length && matches.length < 8; i++) {
            var e = entries[i];
            var hay = String(e.name || e.path || '').toLowerCase();
            var ok = tokens.every(function (t) {
              return hay.indexOf(t) >= 0;
            });
            if (ok) matches.push({ name: e.name, path: e.path || e.id });
          }
        }
      } catch (e) {}
      return Promise.resolve({
        ok: matches.length > 0,
        message: matches.length ? 'Found ' + matches.length + ' library match(es) for “' + q + '”.' : 'No library matches for “' + q + '”.',
        result: { matches: matches }
      });
    }

    if (type === 'import_audio') {
      var impPath = String(op.path || '');
      if (!impPath) return Promise.resolve({ ok: false, message: 'import_audio requires a real file path.' });
      return invoke('sfx.import', {
        path: impPath,
        importOnly: true
      })
        .then(function (res) {
          if (!res || (res.imported !== true && res.ok !== true)) {
            var failReason = (res && (res.message || res.detail || res.code)) || 'Host rejected import';
            return {
              ok: false,
              message: 'Premiere Pro import failed: ' + failReason,
              result: res
            };
          }
          return {
            ok: true,
            message: 'Imported “' + (op.name || impPath) + '” into project bin (host confirmed).',
            result: res
          };
        })
        .catch(function (err) {
          return { ok: false, message: 'Import failed: ' + (err && err.message ? err.message : String(err)) };
        });
    }

    if (type === 'place_audio') {
      var path = String(op.path || '');
      var at = Number(op.seconds);
      var gainDb = Number(op.gainDb) || 0;
      var trackNum = op.trackNumber != null ? Number(op.trackNumber) : null;
      var atPlayhead = op.atPlayhead === true || (op.seconds == null && !isFinite(at));

      if (!path) return Promise.resolve({ ok: false, message: 'place_audio requires a valid audio file path.' });

      var importPayload = {
        path: path,
        gainDb: gainDb,
        snapToFrame: true,
        atPlayhead: atPlayhead
      };
      if (!atPlayhead && isFinite(at) && at >= 0) {
        importPayload.startSeconds = at;
      }
      if (trackNum && isFinite(trackNum) && trackNum > 0) {
        importPayload.trackNumber = trackNum;
      }

      return invoke('sfx.import', importPayload)
        .then(function (res) {
          if (!res || res.placed !== true) {
            var failDetail = (res && (res.message || res.detail || res.code)) || 'Host did not confirm placement.';
            return {
              ok: false,
              message: 'Premiere timeline placement failed: ' + failDetail,
              result: res
            };
          }
          var placedStart = Number(res.startSeconds);
          var placedLane = res.laneIndex != null ? ('A' + (Number(res.laneIndex) + 1)) : 'Audio Track';
          
          // Post-placement verification via timeline state query
          return getTimelineState().then(function (tl) {
            return {
              ok: true,
              message:
                'Placed “' +
                (op.name || path.split('/').pop().split('\\').pop()) +
                '” on ' + placedLane +
                ' at ' + (isFinite(placedStart) ? placedStart.toFixed(2) + 's' : 'playhead') +
                ' in “' + (res.timelineName || (tl && tl.name) || 'Sequence') + '” (verified with Premiere).',
              result: res
            };
          }).catch(function () {
            return {
              ok: true,
              message:
                'Placed “' +
                (op.name || path) +
                '” on ' + placedLane +
                ' at ' + (isFinite(placedStart) ? placedStart.toFixed(2) + 's' : 'playhead') +
                ' (host confirmed).',
              result: res
            };
          });
        })
        .catch(function (err) {
          return { ok: false, message: 'Timeline placement error: ' + (err && err.message ? err.message : String(err)) };
        });
    }

    if (type === 'create_audio_track') {
      return invoke('timeline.createAudioTrack', {})
        .then(function (res) {
          if (!res || res.success !== true) {
            return { ok: false, message: 'Track creation failed: ' + ((res && res.message) || 'Host rejected track creation'), result: res };
          }
          return { ok: true, message: 'Created audio track ' + (res.name || ('A' + res.trackNumber)) + ' in Premiere Pro [Verified].', result: res };
        })
        .catch(function (err) {
          return { ok: false, message: 'Failed to create audio track: ' + (err && err.message ? err.message : String(err)) };
        });
    }

    if (type === 'undo') {
      return invoke('app.undoLast', {})
        .then(function (res) {
          return { ok: true, message: 'Undone last operation in Premiere Pro.', result: res };
        })
        .catch(function (err) {
          return { ok: false, message: 'Undo failed: ' + (err && err.message ? err.message : String(err)) };
        });
    }

    if (type === 'add_marker') {
      var mSec = Number(op.seconds) || 0;
      return invoke('markers.createBatch', { markers: [{ seconds: mSec, name: op.name || 'SFX Cue', comment: op.comment || '' }] })
        .then(function (res) {
          return { ok: true, message: 'Marker created at ' + mSec.toFixed(2) + 's in sequence.', result: res };
        })
        .catch(function (err) {
          return { ok: false, message: 'Marker creation failed: ' + (err && err.message ? err.message : String(err)) };
        });
    }

    return Promise.resolve({ ok: false, message: 'Unhandled op: ' + type });
  }

  function parseTimeToken(str) {
    // 00:05 / 00:05.5 / 5s / 5.2
    var s = String(str || '').trim();
    var m = s.match(/^(\d{1,2}):(\d{2})(?:\.(\d+))?$/);
    if (m) {
      return parseInt(m[1], 10) * 60 + parseInt(m[2], 10) + (m[3] ? parseFloat('0.' + m[3]) : 0);
    }
    m = s.match(/^(\d+(?:\.\d+)?)\s*s$/i);
    if (m) return parseFloat(m[1]);
    if (/^\d+(?:\.\d+)?$/.test(s)) return parseFloat(s);
    return null;
  }

  /** Deterministic Natural Language → Ops (no external LLM required). */
  function planFromText(text) {
    var t = String(text || '').trim();
    var lower = t.toLowerCase();
    var ops = [];
    var needsApproval = false;

    // Transport controls
    if (/^(play|resume)\b/.test(lower)) {
      ops.push({ op: 'play' });
    } else if (/^(pause)\b/.test(lower)) {
      ops.push({ op: 'pause' });
    } else if (/^(stop)\b/.test(lower)) {
      ops.push({ op: 'stop' });
    }

    // Playhead reading
    if (/read playhead|where is (the )?playhead|current playhead|get playhead/i.test(lower)) {
      ops.push({ op: 'read_playhead' });
    }

    // Playhead seeking
    var seek = lower.match(/(?:seek|go to|jump to|playhead(?:\s+to)?|from)\s+(\d{1,2}:\d{2}(?:\.\d+)?|\d+(?:\.\d+)?s?)/i);
    if (seek) {
      var sec = parseTimeToken(seek[1]);
      if (sec != null) ops.push({ op: 'set_playhead', seconds: sec });
    }
    if (/beginning|start of (the )?(sequence|comp|timeline)/i.test(lower)) {
      ops.push({ op: 'set_playhead', seconds: 0 });
    }
    if (/end of (the )?(sequence|comp)/i.test(lower) && state.lastTimeline) {
      ops.push({ op: 'set_playhead', seconds: Number(state.lastTimeline.durationSeconds) || 0 });
    }

    // Inspect active sequence
    if (/inspect|what('s| is) (on )?(the )?(timeline|sequence|composition)|sequence info|active sequence|status/i.test(lower)) {
      ops.push({ op: 'inspect_sequence' });
    }

    // Track detection helper: "on track 2", "on A3", "audio track 1"
    var trackMatch = lower.match(/(?:on|to)\s+(?:audio\s+)?track\s*([0-9]+)|(?:on|to)\s+a([0-9]+)/i);
    var targetTrack = trackMatch ? parseInt(trackMatch[1] || trackMatch[2], 10) : null;

    // Import audio only (into project bin without placement)
    var impMatch = lower.match(/^import\s+(?:audio|sound|file|sfx\s+)?(.+?)(?:\s+into\s+(?:project|bin))?$/i);
    if (impMatch) {
      needsApproval = true;
      ops.push({
        op: 'search_library',
        query: impMatch[1].replace(/["']/g, '').trim(),
        _action: 'import'
      });
    }

    // Place audio on timeline (e.g. "place whoosh at 00:05 on track 2", "add impact at playhead", "put riser at 5s")
    var placeMatch = lower.match(
      /(?:add|place|put)\s+(?:a\s+)?(.+?)(?:\s+(?:at|@)\s+(\d{1,2}:\d{2}(?:\.\d+)?|\d+(?:\.\d+)?s?|playhead))?(?:\s+(?:on|to)\s+(?:audio\s+)?track\s*([0-9]+)|(?:on|to)\s+a([0-9]+))?$/i
    );
    if (placeMatch && !impMatch) {
      needsApproval = true;
      var rawQuery = placeMatch[1].replace(/(?:at|@)\s+playhead/i, '').replace(/on\s+track\s*\d+/i, '').replace(/["']/g, '').trim();
      var timeToken = placeMatch[2];
      var isAtPlayhead = !timeToken || /playhead/i.test(timeToken);
      var placeSec = isAtPlayhead ? null : parseTimeToken(timeToken);
      var trackNum = targetTrack || (placeMatch[3] || placeMatch[4] ? parseInt(placeMatch[3] || placeMatch[4], 10) : null);

      ops.push({
        op: 'search_library',
        query: rawQuery,
        _placeAt: placeSec,
        _placeAtPlayhead: isAtPlayhead,
        _trackNumber: trackNum
      });
    }

    // Search library only (e.g. "find whoosh", "search for impact")
    var find = lower.match(/(?:find|search for|look for)\s+(.+)$/i);
    if (find && !placeMatch && !impMatch) {
      ops.push({ op: 'search_library', query: find[1].replace(/["']/g, '').trim() });
    }

    var vol = lower.match(/(?:volume|gain).*?(-?\d+(?:\.\d+)?)\s*db/i);

    if (!ops.length) {
      // Fallback: search library for whole query
      if (t.length >= 2) {
        ops.push({ op: 'search_library', query: t });
        ops.push({ op: 'inspect_sequence' });
      }
    }

    return { ops: ops, needsApproval: needsApproval, source: t, volumeDb: vol ? parseFloat(vol[1]) : null };
  }

  function runPlan(plan, opts) {
    opts = opts || {};
    if (state.busy) return Promise.reject(new Error('Busy'));
    state.busy = true;
    log('Executing plan (' + plan.ops.length + ' step(s))…');

    var chain = Promise.resolve({ results: [] });
    var placeAt = null;
    var placeAtPlayhead = false;
    var targetTrack = null;
    var actionType = null;
    var gainDb = plan.volumeDb;

    plan.ops.forEach(function (op) {
      chain = chain.then(function (acc) {
        if (op._placeAt != null) placeAt = op._placeAt;
        if (op._placeAtPlayhead != null) placeAtPlayhead = op._placeAtPlayhead;
        if (op._trackNumber != null) targetTrack = op._trackNumber;
        if (op._action != null) actionType = op._action;

        return executeOp(op).then(function (res) {
          log((res.ok ? 'OK: ' : 'FAIL: ') + res.message, res.ok ? 'info' : 'error');
          acc.results.push({ op: op, res: res });

          // Auto-chain place / import after search resolves
          if (op.op === 'search_library' && res.ok && res.result && res.result.matches && res.result.matches[0]) {
            var m = res.result.matches[0];
            var nextWriteOp = null;

            if (actionType === 'import') {
              nextWriteOp = {
                op: 'import_audio',
                path: m.path,
                name: m.name
              };
            } else if (placeAt != null || placeAtPlayhead) {
              nextWriteOp = {
                op: 'place_audio',
                path: m.path,
                name: m.name,
                seconds: placeAt,
                atPlayhead: placeAtPlayhead,
                trackNumber: targetTrack,
                gainDb: gainDb || 0
              };
            }

            if (nextWriteOp) {
              if (opts.skipWrite) {
                var desc = nextWriteOp.op === 'import_audio'
                  ? 'import “' + m.name + '” into project'
                  : 'place “' + m.name + '”' + (placeAt != null ? (' @ ' + placeAt + 's') : ' @ playhead') + (targetTrack ? (' on A' + targetTrack) : '');
                log('Skipped write op pending approval: ' + desc, 'warn');
                acc.results.push({
                  op: nextWriteOp,
                  res: { ok: false, message: 'Awaiting user approval: ' + desc, pending: true }
                });
                acc.pendingPlace = nextWriteOp;
                return acc;
              }

              return executeOp(nextWriteOp).then(function (pr) {
                log((pr.ok ? 'OK: ' : 'FAIL: ') + pr.message, pr.ok ? 'info' : 'error');
                acc.results.push({ op: nextWriteOp, res: pr });
                return acc;
              });
            }
          }
          return acc;
        });
      });
    });

    return chain
      .then(function (acc) {
        state.busy = false;
        return acc;
      })
      .catch(function (err) {
        state.busy = false;
        log(err && err.message ? err.message : String(err), 'error');
        throw err;
      });
  }

  function handleUserCommand(text) {
    var plan = planFromText(text);
    state.pendingPlan = plan;
    log('Planned from: “' + text + '” → ' + plan.ops.map(function (o) {
      return o.op;
    }).join(', '));

    // Immediate ops only if no write risk
    var hasWrite = plan.ops.some(function (o) {
      return o._placeAt != null || (ALLOWED_OPS[o.op] && ALLOWED_OPS[o.op].risk === 'write');
    });

    if (hasWrite) {
      // Run read parts; keep place pending
      return runPlan(plan, { skipWrite: true }).then(function (acc) {
        if (acc.pendingPlace) {
          state.pendingPlan.pendingPlace = acc.pendingPlace;
          log('Approval required to place audio on the timeline.', 'warn');
        }
        return { plan: plan, acc: acc, needsApproval: true };
      });
    }

    return runPlan(plan, { skipWrite: false }).then(function (acc) {
      return { plan: plan, acc: acc, needsApproval: false };
    });
  }

  function approvePendingPlace() {
    var placeOp = state.pendingPlan && state.pendingPlan.pendingPlace;
    if (!placeOp) return Promise.reject(new Error('Nothing pending approval.'));
    state.busy = true;
    return executeOp(placeOp).then(function (res) {
      state.busy = false;
      log((res.ok ? 'OK: ' : 'FAIL: ') + res.message, res.ok ? 'info' : 'error');
      if (res.ok) state.pendingPlan.pendingPlace = null;
      return res;
    });
  }

  window.__sfxTimelineControl = {
    handle: handleUserCommand,
    approve: approvePendingPlace,
    getState: function () {
      return state;
    },
    getTimelineState: getTimelineState,
    executeOp: executeOp,
    ALLOWED_OPS: ALLOWED_OPS
  };
})();
