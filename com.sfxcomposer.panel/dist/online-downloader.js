/*
  SFX Composer — Online Downloader Module
  Legitimate, standalone online media and audio download manager.
  Integrates seamlessly with SFX Composer's design system and host bridge.
*/

(function () {
  'use strict';

  var STORAGE_KEY_DIR = 'sfxDownloaderDestDir';
  var STORAGE_KEY_HISTORY = 'sfxDownloaderHistory.v1';
  var STORAGE_KEY_OPTS = 'sfxDownloaderOptions.v1';

  var ICON = {
    cloudDownload:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242M12 12v9M8 17l4 4 4-4"/></svg>',
    back:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>',
    paste:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/></svg>',
    clear:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
    folder:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>',
    folderOpen:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/><polygon points="2 10 22 10 19 21 5 21 2 10"/></svg>',
    history:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
    terminal:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>',
    copy:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    check:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
    alert:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
    play:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"/></svg>',
    trash:
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>'
  };

  function getNodeRequire() {
    try {
      if (typeof window !== 'undefined' && window.cep_node && typeof window.cep_node.require === 'function') {
        return window.cep_node.require;
      }
      if (typeof window !== 'undefined' && typeof window.require === 'function') {
        return window.require;
      }
      if (typeof require === 'function') {
        return require;
      }
    } catch (e) {}
    return null;
  }

  var req = getNodeRequire();
  var nodeFs = req ? req('fs') : null;
  var nodePath = req ? req('path') : null;
  var nodeOs = req ? req('os') : null;
  var nodeCp = req ? req('child_process') : null;

  // Locate binary paths
  function findBinaries() {
    var ytdlpPath = '';
    var ffmpegPath = '';

    if (nodeOs && nodePath && nodeFs) {
      var home = nodeOs.homedir();
      var candidateYtdlp = [
        nodePath.join(home, '.flex_gui_bin', 'yt-dlp.exe'),
        'C:\\Users\\visua\\.flex_gui_bin\\yt-dlp.exe',
        'yt-dlp.exe',
        'yt-dlp'
      ];
      var candidateFfmpeg = [
        nodePath.join(home, '.flex_gui_bin', 'ffmpeg.exe'),
        'C:\\Users\\visua\\.flex_gui_bin\\ffmpeg.exe',
        'ffmpeg.exe',
        'ffmpeg'
      ];

      for (var i = 0; i < candidateYtdlp.length; i++) {
        var p = candidateYtdlp[i];
        try {
          if (nodeFs.existsSync(p)) {
            ytdlpPath = p;
            break;
          }
        } catch (e) {}
      }

      for (var j = 0; j < candidateFfmpeg.length; j++) {
        var fp = candidateFfmpeg[j];
        try {
          if (nodeFs.existsSync(fp)) {
            ffmpegPath = fp;
            break;
          }
        } catch (e) {}
      }
    }

    return { ytdlp: ytdlpPath || 'yt-dlp', ffmpeg: ffmpegPath || 'ffmpeg' };
  }

  function getDefaultDownloadDir() {
    try {
      var saved = localStorage.getItem(STORAGE_KEY_DIR);
      if (saved && typeof saved === 'string' && saved.trim()) return saved.trim();
    } catch (e) {}

    if (nodeOs && nodePath) {
      var dir = nodePath.join(nodeOs.homedir(), 'Downloads', 'SFX Composer Downloads');
      try {
        if (nodeFs && !nodeFs.existsSync(dir)) {
          nodeFs.mkdirSync(dir, { recursive: true });
        }
      } catch (e) {}
      return dir;
    }
    return 'C:\\Downloads\\SFX Composer Downloads';
  }

  // State
  var state = {
    isOpen: false,
    url: '',
    platform: null,
    quality: 'best',
    destDir: getDefaultDownloadDir(),
    forceExactResolution: false,
    downloadSection: false,
    startTime: '00:00:00',
    endTime: '00:01:00',
    isDownloading: false,
    downloadProgress: 0,
    downloadSpeed: '',
    downloadEta: '',
    downloadTotalSize: '',
    downloadFilename: '',
    statusText: 'Ready',
    lastResult: null, // { ok: bool, path: str, name: str, size: str, error: str }
    logs: [],
    showLogs: false,
    showHistory: false,
    history: []
  };

  var panel = null;
  var currentProcess = null;

  // Platform detection definitions
  var PLATFORMS = [
    { id: 'youtube', name: 'YouTube', dotClass: 'is-youtube', regex: /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/i, note: 'Supported: Video & Audio streams (Public)' },
    { id: 'vimeo', name: 'Vimeo', dotClass: 'is-vimeo', regex: /vimeo\.com\/(?:video\/)?([0-9]+)/i, note: 'Supported: Public Vimeo Video' },
    { id: 'soundcloud', name: 'SoundCloud', dotClass: 'is-soundcloud', regex: /soundcloud\.com\/[\w-]+\/[\w-]+/i, note: 'Supported: High-Quality Audio Stream' },
    { id: 'tiktok', name: 'TikTok', dotClass: 'is-tiktok', regex: /tiktok\.com\/@[\w.-]+\/video\/(\d+)/i, note: 'Supported: Short-form Media' },
    { id: 'instagram', name: 'Instagram', dotClass: 'is-instagram', regex: /instagram\.com\/(?:p|reel|tv)\/([a-zA-Z0-9_-]+)/i, note: 'Supported: Reels & Posts' },
    { id: 'twitter', name: 'Twitter / X', dotClass: 'is-twitter', regex: /(?:twitter\.com|x\.com)\/\w+\/status\/(\d+)/i, note: 'Supported: Video & Audio Clips' },
    { id: 'direct', name: 'Direct Media', dotClass: 'is-direct', regex: /\.(mp4|m4v|mkv|webm|mov|avi|mp3|wav|m4a|aac|flac|ogg)(?:\?.*)?$/i, note: 'Supported: Direct Media Stream' }
  ];

  function detectPlatform(url) {
    var raw = String(url || '').trim();
    if (!raw) return null;
    for (var i = 0; i < PLATFORMS.length; i++) {
      if (PLATFORMS[i].regex.test(raw)) {
        return PLATFORMS[i];
      }
    }
    if (/^https?:\/\//i.test(raw)) {
      return { id: 'web', name: 'Web Source', dotClass: 'is-direct', note: 'Supported: Extraction pipeline active' };
    }
    return null;
  }

  function appendLog(msg) {
    var time = new Date().toTimeString().split(' ')[0];
    var line = '[' + time + '] ' + msg;
    state.logs.push(line);
    if (state.logs.length > 500) state.logs.shift();
    updateLogsUI();
  }

  function updateLogsUI() {
    if (!panel) return;
    var logBox = panel.querySelector('.sfx-dl__log-view');
    if (logBox) {
      logBox.textContent = state.logs.join('\n');
      logBox.scrollTop = logBox.scrollHeight;
    }
  }

  function loadHistory() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY_HISTORY);
      if (raw) {
        var arr = JSON.parse(raw);
        if (Array.isArray(arr)) state.history = arr;
      }
    } catch (e) {}
  }

  function saveHistory() {
    try {
      localStorage.setItem(STORAGE_KEY_HISTORY, JSON.stringify(state.history.slice(0, 100)));
    } catch (e) {}
    updateHistoryUI();
  }

  function addToHistory(item) {
    state.history.unshift({
      id: 'dl-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      name: item.name || 'Downloaded Media',
      path: item.path || '',
      url: item.url || '',
      quality: item.quality || 'best',
      size: item.size || 'Unknown',
      timestamp: Date.now()
    });
    saveHistory();
  }

  // Native File and Bridge Integration
  function getServices() {
    return (typeof window !== 'undefined' && window.__sfxServices) ? window.__sfxServices : null;
  }

  function pickFolder(cb) {
    var services = getServices();
    if (services && services.bridge && typeof services.bridge.invoke === 'function') {
      services.bridge
        .invoke('fs.pickFolder', {
          prompt: 'Select Destination Folder for Downloads',
          startPath: state.destDir
        })
        .then(function (res) {
          if (res && res.path) cb(res.path);
        })
        .catch(function () {
          fallbackPickFolder(cb);
        });
      return;
    }
    fallbackPickFolder(cb);
  }

  function fallbackPickFolder(cb) {
    var input = document.createElement('input');
    input.type = 'file';
    input.webkitdirectory = true;
    input.style.display = 'none';
    document.body.appendChild(input);
    input.addEventListener('change', function () {
      var f = input.files && input.files[0];
      if (f && f.path) {
        var dir = nodePath ? nodePath.dirname(f.path) : f.path;
        cb(dir);
      }
      document.body.removeChild(input);
    });
    input.click();
  }

  function revealInExplorer(filePath) {
    if (!filePath) return;
    if (nodeCp) {
      try {
        nodeCp.exec('explorer.exe /select,"' + filePath + '"');
        return;
      } catch (e) {}
    }
    var services = getServices();
    if (services && services.bridge) {
      try { services.bridge.invoke('sfx.revealInFinder', { path: filePath }); } catch (e) {}
    }
  }

  function importToTimeline(filePath) {
    if (!filePath) {
      appendLog('Cannot import: no file path specified.');
      return;
    }
    if (nodeFs) {
      try {
        if (!nodeFs.existsSync(filePath)) {
          appendLog('Cannot import: file is missing on disk (' + filePath + ')');
          return;
        }
        var stat = nodeFs.statSync(filePath);
        if (!stat || stat.size <= 0) {
          appendLog('Cannot import: file is empty or corrupted (' + filePath + ')');
          return;
        }
      } catch (eFs) {
        appendLog('Cannot verify file before import: ' + eFs.message);
        return;
      }
    }
    var services = getServices();
    if (services && services.bridge) {
      services.bridge
        .invoke('asset.import', {
          path: filePath,
          mode: 'timeline',
          atPlayhead: true,
          snapToFrame: true,
          gainDb: 0
        })
        .then(function (res) {
          if (res && res.placed === false) {
            appendLog('Imported into Project panel: ' + filePath);
          } else {
            appendLog('Successfully imported to active timeline: ' + filePath);
          }
        })
        .catch(function (err) {
          appendLog('Could not place onto timeline: ' + (err && err.message ? err.message : String(err)));
        });
    } else {
      appendLog('Host bridge unavailable for timeline placement.');
    }
  }

  // ── Build User Interface ──
  function build() {
    if (panel) return;

    panel = document.createElement('div');
    panel.id = 'sfx-online-downloader';
    panel.className = 'sfx-dl';

    // Header
    var header = document.createElement('header');
    header.className = 'sfx-dl__header';

    var hLeft = document.createElement('div');
    hLeft.className = 'sfx-dl__header-left';

    var backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'sfx-dl__back';
    backBtn.innerHTML = ICON.back + '<span>Back</span>';
    backBtn.title = 'Back to SFX Library';
    backBtn.addEventListener('click', function () {
      setOpen(false);
    });
    hLeft.appendChild(backBtn);

    var titleWrap = document.createElement('div');
    titleWrap.className = 'sfx-dl__title-wrap';
    titleWrap.innerHTML =
      '<span class="sfx-dl__title">' +
      ICON.cloudDownload +
      ' Online Downloader</span>' +
      '<span class="sfx-dl__badge">PRO</span>';
    hLeft.appendChild(titleWrap);
    header.appendChild(hLeft);

    var hRight = document.createElement('div');
    hRight.className = 'sfx-dl__header-right';

    var folderQuickBtn = document.createElement('button');
    folderQuickBtn.type = 'button';
    folderQuickBtn.className = 'sfx-dl__header-btn';
    folderQuickBtn.innerHTML = ICON.folderOpen + '<span>Folder</span>';
    folderQuickBtn.title = 'Open downloads folder';
    folderQuickBtn.addEventListener('click', function () {
      revealInExplorer(state.destDir);
    });
    hRight.appendChild(folderQuickBtn);

    var histBtn = document.createElement('button');
    histBtn.type = 'button';
    histBtn.className = 'sfx-dl__header-btn';
    histBtn.innerHTML = ICON.history + '<span>Show All Downloads</span><span class="sfx-dl__count-pill">0</span>';
    histBtn.title = 'Show all downloads & history';
    histBtn.addEventListener('click', function () {
      state.showHistory = !state.showHistory;
      updateHistoryUI();
    });
    hRight.appendChild(histBtn);

    header.appendChild(hRight);
    panel.appendChild(header);

    // Body
    var body = document.createElement('div');
    body.className = 'sfx-dl__body';

    // 1. URL Card
    var urlCard = document.createElement('div');
    urlCard.className = 'sfx-dl__card';

    var urlLabel = document.createElement('div');
    urlLabel.className = 'sfx-dl__card-label';
    urlLabel.innerHTML = '<span>Media Source URL</span><span style="font-size:10px;color:var(--sfx-text-muted)">Supports 100+ public sources</span>';
    urlCard.appendChild(urlLabel);

    var urlRow = document.createElement('div');
    urlRow.className = 'sfx-dl__url-row';

    var urlIcon = document.createElement('div');
    urlIcon.className = 'sfx-dl__url-icon';
    urlIcon.innerHTML = ICON.cloudDownload;
    urlRow.appendChild(urlIcon);

    var urlInput = document.createElement('input');
    urlInput.type = 'text';
    urlInput.className = 'sfx-dl__url-input';
    urlInput.placeholder = 'Paste YouTube, Vimeo, SoundCloud, or direct video/audio link...';
    urlInput.value = state.url;
    urlInput.addEventListener('input', function () {
      state.url = urlInput.value.trim();
      state.platform = detectPlatform(state.url);
      updatePlatformUI();
      updatePrimaryBtnUI();
    });
    urlInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !state.isDownloading && state.url) {
        startDownload();
      }
    });
    urlRow.appendChild(urlInput);

    var pasteBtn = document.createElement('button');
    pasteBtn.type = 'button';
    pasteBtn.className = 'sfx-dl__paste-btn';
    pasteBtn.innerHTML = ICON.paste + '<span>Paste</span>';
    pasteBtn.title = 'Paste from clipboard';
    pasteBtn.addEventListener('click', function () {
      if (navigator.clipboard && navigator.clipboard.readText) {
        navigator.clipboard.readText().then(function (text) {
          if (text) {
            urlInput.value = text.trim();
            state.url = text.trim();
            state.platform = detectPlatform(state.url);
            updatePlatformUI();
            updatePrimaryBtnUI();
          }
        });
      }
    });
    urlRow.appendChild(pasteBtn);

    var clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'sfx-dl__icon-action';
    clearBtn.innerHTML = ICON.clear;
    clearBtn.title = 'Clear URL';
    clearBtn.addEventListener('click', function () {
      urlInput.value = '';
      state.url = '';
      state.platform = null;
      updatePlatformUI();
      updatePrimaryBtnUI();
    });
    urlRow.appendChild(clearBtn);

    urlCard.appendChild(urlRow);

    // Platform Strip
    var platStrip = document.createElement('div');
    platStrip.className = 'sfx-dl__platform-strip';
    platStrip.innerHTML =
      '<div class="sfx-dl__platform-badge">' +
      '<span class="sfx-dl__platform-dot"></span>' +
      '<span class="sfx-dl__platform-name">No URL entered</span>' +
      '</div>' +
      '<div class="sfx-dl__legal-note">Public & authorized content only</div>';
    urlCard.appendChild(platStrip);

    body.appendChild(urlCard);

    // 2. Settings Grid (Quality & Folder)
    var settingsCard = document.createElement('div');
    settingsCard.className = 'sfx-dl__card';

    var grid = document.createElement('div');
    grid.className = 'sfx-dl__grid';

    // Quality selector
    var qualityField = document.createElement('div');
    qualityField.className = 'sfx-dl__field';
    qualityField.innerHTML = '<label class="sfx-dl__field-label">Quality & Format</label>';

    var qSelect = document.createElement('select');
    qSelect.className = 'sfx-dl__select';
    var options = [
      { id: 'best', label: 'Best Available (Auto)' },
      { id: '2160p', label: '2160p / 4K Ultra HD' },
      { id: '1440p', label: '1440p / 2K Quad HD' },
      { id: '1080p', label: '1080p Full HD' },
      { id: '720p', label: '720p HD' },
      { id: '480p', label: '480p Standard' },
      { id: 'mp3', label: 'Audio MP3 (High Quality)' },
      { id: 'm4a', label: 'Audio M4A (AAC)' }
    ];
    options.forEach(function (opt) {
      var elOpt = document.createElement('option');
      elOpt.value = opt.id;
      elOpt.textContent = opt.label;
      if (opt.id === state.quality) elOpt.selected = true;
      qSelect.appendChild(elOpt);
    });
    qSelect.addEventListener('change', function () {
      state.quality = qSelect.value;
    });
    qualityField.appendChild(qSelect);
    grid.appendChild(qualityField);

    // Destination Folder Selector
    var folderField = document.createElement('div');
    folderField.className = 'sfx-dl__field';
    folderField.innerHTML = '<label class="sfx-dl__field-label">Save To Destination</label>';

    var fBox = document.createElement('div');
    fBox.className = 'sfx-dl__folder-box';

    var fPath = document.createElement('span');
    fPath.className = 'sfx-dl__folder-path';
    fPath.textContent = state.destDir;
    fPath.title = state.destDir;
    fBox.appendChild(fPath);

    var fBrowse = document.createElement('button');
    fBrowse.type = 'button';
    fBrowse.className = 'sfx-dl__folder-browse';
    fBrowse.textContent = 'Browse…';
    fBrowse.addEventListener('click', function () {
      pickFolder(function (newDir) {
        state.destDir = newDir;
        fPath.textContent = newDir;
        fPath.title = newDir;
        try { localStorage.setItem(STORAGE_KEY_DIR, newDir); } catch (e) {}
        appendLog('Destination folder changed: ' + newDir);
      });
    });
    fBox.appendChild(fBrowse);

    var fOpen = document.createElement('button');
    fOpen.type = 'button';
    fOpen.className = 'sfx-dl__folder-open';
    fOpen.innerHTML = ICON.folder;
    fOpen.title = 'Open in File Explorer';
    fOpen.addEventListener('click', function () {
      revealInExplorer(state.destDir);
    });
    fBox.appendChild(fOpen);

    folderField.appendChild(fBox);
    grid.appendChild(folderField);
    settingsCard.appendChild(grid);

    // Options Checkboxes
    var optRow = document.createElement('div');
    optRow.className = 'sfx-dl__options-row';

    var exactCbLabel = document.createElement('label');
    exactCbLabel.className = 'sfx-dl__checkbox-label';
    var exactInput = document.createElement('input');
    exactInput.type = 'checkbox';
    exactInput.id = 'sfx-dl-force-exact';
    exactInput.checked = state.forceExactResolution;
    exactInput.addEventListener('change', function () {
      state.forceExactResolution = exactInput.checked;
    });
    var exactSpan = document.createElement('span');
    exactSpan.textContent = 'Force Exact Resolution';
    exactCbLabel.appendChild(exactInput);
    exactCbLabel.appendChild(exactSpan);
    optRow.appendChild(exactCbLabel);

    var secCbLabel = document.createElement('label');
    secCbLabel.className = 'sfx-dl__checkbox-label';
    var secInput = document.createElement('input');
    secInput.type = 'checkbox';
    secInput.id = 'sfx-dl-section';
    secInput.checked = state.downloadSection;
    var secSpan = document.createElement('span');
    secSpan.textContent = 'Download Section (Clip)';
    secCbLabel.appendChild(secInput);
    secCbLabel.appendChild(secSpan);
    optRow.appendChild(secCbLabel);

    settingsCard.appendChild(optRow);

    // Section Trimming row (toggleable)
    var secWrap = document.createElement('div');
    secWrap.className = 'sfx-dl__section-clip-wrap' + (state.downloadSection ? ' is-visible' : '');

    var startGroup = document.createElement('div');
    startGroup.className = 'sfx-dl__time-group';
    var startLbl = document.createElement('label');
    startLbl.textContent = 'Start:';
    var startIn = document.createElement('input');
    startIn.type = 'text';
    startIn.className = 'sfx-dl__time-input sfx-dl__time-start';
    startIn.value = state.startTime || '00:00:00';
    startIn.placeholder = '00:00:00';
    startIn.addEventListener('change', function () { state.startTime = startIn.value.trim(); });
    startGroup.appendChild(startLbl);
    startGroup.appendChild(startIn);
    secWrap.appendChild(startGroup);

    var endGroup = document.createElement('div');
    endGroup.className = 'sfx-dl__time-group';
    var endLbl = document.createElement('label');
    endLbl.textContent = 'End:';
    var endIn = document.createElement('input');
    endIn.type = 'text';
    endIn.className = 'sfx-dl__time-input sfx-dl__time-end';
    endIn.value = state.endTime || '00:01:00';
    endIn.placeholder = '00:01:00';
    endIn.addEventListener('change', function () { state.endTime = endIn.value.trim(); });
    endGroup.appendChild(endLbl);
    endGroup.appendChild(endIn);
    secWrap.appendChild(endGroup);

    var q30 = document.createElement('button');
    q30.type = 'button';
    q30.className = 'sfx-dl__time-quick';
    q30.textContent = 'First 30s';
    q30.addEventListener('click', function () {
      startIn.value = '00:00:00';
      endIn.value = '00:00:30';
      state.startTime = startIn.value;
      state.endTime = endIn.value;
    });
    secWrap.appendChild(q30);

    var q60 = document.createElement('button');
    q60.type = 'button';
    q60.className = 'sfx-dl__time-quick';
    q60.textContent = 'First 60s';
    q60.addEventListener('click', function () {
      startIn.value = '00:00:00';
      endIn.value = '00:01:00';
      state.startTime = startIn.value;
      state.endTime = endIn.value;
    });
    secWrap.appendChild(q60);

    secInput.addEventListener('change', function () {
      state.downloadSection = secInput.checked;
      if (state.downloadSection) {
        secWrap.classList.add('is-visible');
      } else {
        secWrap.classList.remove('is-visible');
      }
    });

    settingsCard.appendChild(secWrap);
    body.appendChild(settingsCard);

    // 3. Primary Action Button
    var actionRow = document.createElement('div');
    actionRow.className = 'sfx-dl__action-bar';

    var dlBtn = document.createElement('button');
    dlBtn.type = 'button';
    dlBtn.className = 'sfx-dl__primary-btn';
    dlBtn.disabled = true;
    dlBtn.innerHTML = ICON.cloudDownload + '<span>Download Media</span>';
    dlBtn.addEventListener('click', startDownload);
    actionRow.appendChild(dlBtn);

    var cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'sfx-dl__cancel-btn';
    cancelBtn.innerHTML = ICON.clear + '<span>Cancel</span>';
    cancelBtn.addEventListener('click', cancelDownload);
    actionRow.appendChild(cancelBtn);

    body.appendChild(actionRow);

    // 4. Progress Card
    var progCard = document.createElement('div');
    progCard.className = 'sfx-dl__progress-card';
    progCard.innerHTML =
      '<div class="sfx-dl__prog-head">' +
      '<span class="sfx-dl__prog-title">Initializing…</span>' +
      '<span class="sfx-dl__prog-percent">0%</span>' +
      '</div>' +
      '<div class="sfx-dl__bar-track"><div class="sfx-dl__bar-fill"></div></div>' +
      '<div class="sfx-dl__prog-meta">' +
      '<span class="sfx-dl__prog-speed">Speed: --</span>' +
      '<span class="sfx-dl__prog-size">Size: --</span>' +
      '<span class="sfx-dl__prog-eta">ETA: --</span>' +
      '</div>';
    body.appendChild(progCard);

    // 5. Result Banner
    var resBanner = document.createElement('div');
    resBanner.className = 'sfx-dl__result-banner';
    resBanner.innerHTML =
      '<div class="sfx-dl__result-info">' +
      '<span class="sfx-dl__result-icon">' + ICON.check + '</span>' +
      '<div class="sfx-dl__result-text">' +
      '<span class="sfx-dl__result-heading">Download Complete</span>' +
      '<span class="sfx-dl__result-sub">Saved to destination folder</span>' +
      '</div>' +
      '</div>' +
      '<div class="sfx-dl__result-actions">' +
      '<button type="button" class="sfx-dl__btn-compact sfx-dl__btn-compact--primary sfx-dl__btn-import">Import to Timeline</button>' +
      '<button type="button" class="sfx-dl__btn-compact sfx-dl__btn-compact--quiet sfx-dl__btn-reveal">Show in Folder</button>' +
      '</div>';
    body.appendChild(resBanner);

    // 6. Logs Drawer
    var logsCard = document.createElement('div');
    logsCard.className = 'sfx-dl__logs-card';

    var logsHead = document.createElement('div');
    logsHead.className = 'sfx-dl__logs-head';

    var logsTitle = document.createElement('div');
    logsTitle.className = 'sfx-dl__logs-title';
    logsTitle.innerHTML = ICON.terminal + '<span>Download Logs</span>';
    logsHead.appendChild(logsTitle);

    var logsControls = document.createElement('div');
    logsControls.className = 'sfx-dl__logs-controls';

    var toggleLogBtn = document.createElement('button');
    toggleLogBtn.type = 'button';
    toggleLogBtn.className = 'sfx-dl__btn-compact sfx-dl__btn-compact--quiet';
    toggleLogBtn.textContent = 'Show Log';
    toggleLogBtn.addEventListener('click', function () {
      state.showLogs = !state.showLogs;
      var logView = panel.querySelector('.sfx-dl__log-view');
      if (state.showLogs) {
        logView.classList.add('is-expanded');
        toggleLogBtn.textContent = 'Hide Log';
      } else {
        logView.classList.remove('is-expanded');
        toggleLogBtn.textContent = 'Show Log';
      }
    });
    logsControls.appendChild(toggleLogBtn);

    var copyLogBtn = document.createElement('button');
    copyLogBtn.type = 'button';
    copyLogBtn.className = 'sfx-dl__btn-compact sfx-dl__btn-compact--quiet';
    copyLogBtn.innerHTML = ICON.copy + '<span>Copy Log</span>';
    copyLogBtn.addEventListener('click', function () {
      var text = state.logs.join('\n');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          copyLogBtn.innerHTML = ICON.check + '<span>Copied!</span>';
          setTimeout(function () {
            copyLogBtn.innerHTML = ICON.copy + '<span>Copy Log</span>';
          }, 1500);
        });
      }
    });
    logsControls.appendChild(copyLogBtn);

    logsHead.appendChild(logsControls);
    logsCard.appendChild(logsHead);

    var logView = document.createElement('div');
    logView.className = 'sfx-dl__log-view';
    logView.textContent = state.logs.join('\n');
    logsCard.appendChild(logView);

    body.appendChild(logsCard);
    panel.appendChild(body);

    // 7. History Drawer (Slide-Over)
    var histDrawer = document.createElement('div');
    histDrawer.className = 'sfx-dl__history-drawer';

    var histHead = document.createElement('div');
    histHead.className = 'sfx-dl__history-head';
    histHead.innerHTML =
      '<span>Download History</span>' +
      '<button type="button" class="sfx-dl__icon-action sfx-dl__history-close">' + ICON.clear + '</button>';
    histHead.querySelector('.sfx-dl__history-close').addEventListener('click', function () {
      state.showHistory = false;
      updateHistoryUI();
    });
    histDrawer.appendChild(histHead);

    var histList = document.createElement('div');
    histList.className = 'sfx-dl__history-list';
    histDrawer.appendChild(histList);

    panel.appendChild(histDrawer);

    // 8. Duplicate Prompt Modal
    var modalBackdrop = document.createElement('div');
    modalBackdrop.className = 'sfx-dl__modal-backdrop';
    modalBackdrop.innerHTML =
      '<div class="sfx-dl__modal">' +
      '<div class="sfx-dl__modal-title">File Already Exists</div>' +
      '<div class="sfx-dl__modal-msg">A file with this name already exists in your destination folder. What would you like to do?</div>' +
      '<div class="sfx-dl__modal-actions">' +
      '<button type="button" class="sfx-dl__btn-compact sfx-dl__btn-compact--quiet sfx-dl__modal-cancel">Cancel</button>' +
      '<button type="button" class="sfx-dl__btn-compact sfx-dl__btn-compact--quiet sfx-dl__modal-rename">Save As Copy</button>' +
      '<button type="button" class="sfx-dl__btn-compact sfx-dl__btn-compact--primary sfx-dl__modal-overwrite">Overwrite</button>' +
      '</div>' +
      '</div>';
    panel.appendChild(modalBackdrop);

    document.body.appendChild(panel);
    loadHistory();
    updateHistoryUI();
    appendLog('Online Downloader initialized. Ready for media input.');
  }

  // ── UI Update Helpers ──
  function updatePlatformUI() {
    if (!panel) return;
    var strip = panel.querySelector('.sfx-dl__platform-strip');
    if (!strip) return;

    var dot = strip.querySelector('.sfx-dl__platform-dot');
    var name = strip.querySelector('.sfx-dl__platform-name');
    var note = strip.querySelector('.sfx-dl__legal-note');

    dot.className = 'sfx-dl__platform-dot';
    if (state.platform) {
      dot.classList.add(state.platform.dotClass || 'is-direct');
      name.textContent = 'Detected: ' + state.platform.name;
      note.textContent = state.platform.note;
    } else if (state.url) {
      name.textContent = 'Generic Source Link';
      note.textContent = 'Will attempt direct extraction';
    } else {
      name.textContent = 'No URL entered';
      note.textContent = 'Public & authorized content only';
    }
  }

  function updatePrimaryBtnUI() {
    if (!panel) return;
    var btn = panel.querySelector('.sfx-dl__primary-btn');
    var cancelBtn = panel.querySelector('.sfx-dl__cancel-btn');
    if (btn) {
      btn.disabled = !state.url || state.isDownloading;
      if (state.isDownloading) {
        btn.innerHTML =
          '<svg class="sfx-spin" style="width:16px;height:16px;animation:sfx-rot 1s linear infinite;" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10" stroke-opacity="0.25"/><path d="M12 2a10 10 0 0 1 10 10"/></svg>' +
          '<span>Downloading ' + Math.round(state.downloadProgress) + '%…</span>';
      } else {
        btn.innerHTML = ICON.cloudDownload + '<span>Download Media</span>';
      }
    }
    if (cancelBtn) {
      if (state.isDownloading) cancelBtn.classList.add('is-visible');
      else cancelBtn.classList.remove('is-visible');
    }
  }

  function updateHistoryUI() {
    if (!panel) return;
    var countPill = panel.querySelector('.sfx-dl__count-pill');
    if (countPill) countPill.textContent = state.history.length;

    var drawer = panel.querySelector('.sfx-dl__history-drawer');
    if (drawer) {
      if (state.showHistory) drawer.classList.add('is-open');
      else drawer.classList.remove('is-open');
    }

    var list = panel.querySelector('.sfx-dl__history-list');
    if (!list) return;

    if (state.history.length === 0) {
      list.innerHTML = '<div class="sfx-dl__history-empty">No downloads yet. Downloaded files will appear here.</div>';
      return;
    }

    list.innerHTML = '';
    state.history.forEach(function (item, idx) {
      var row = document.createElement('div');
      row.className = 'sfx-dl__history-item';

      var timeStr = new Date(item.timestamp).toLocaleDateString() + ' ' + new Date(item.timestamp).toLocaleTimeString();
      row.innerHTML =
        '<div class="sfx-dl__history-filename" title="' + item.name + '">' + item.name + '</div>' +
        '<div class="sfx-dl__history-meta">' +
        '<span>' + (item.quality || 'Auto').toUpperCase() + ' · ' + (item.size || '') + '</span>' +
        '<span>' + timeStr + '</span>' +
        '</div>' +
        '<div class="sfx-dl__history-actions">' +
        '<button type="button" class="sfx-dl__btn-compact sfx-dl__btn-compact--primary sfx-dl__h-import">Import</button>' +
        '<button type="button" class="sfx-dl__btn-compact sfx-dl__btn-compact--quiet sfx-dl__h-folder">Folder</button>' +
        '<button type="button" class="sfx-dl__icon-action sfx-dl__h-delete" title="Remove from history">' + ICON.trash + '</button>' +
        '</div>';

      row.querySelector('.sfx-dl__h-import').addEventListener('click', function () {
        importToTimeline(item.path);
      });
      row.querySelector('.sfx-dl__h-folder').addEventListener('click', function () {
        revealInExplorer(item.path);
      });
      row.querySelector('.sfx-dl__h-delete').addEventListener('click', function () {
        state.history.splice(idx, 1);
        saveHistory();
      });

      list.appendChild(row);
    });
  }

  function showResult(success, msg, sub, filePath) {
    if (!panel) return;
    var banner = panel.querySelector('.sfx-dl__result-banner');
    if (!banner) return;

    banner.classList.remove('is-success', 'is-error');
    if (success) {
      banner.classList.add('is-success');
      banner.querySelector('.sfx-dl__result-icon').innerHTML = ICON.check;
      banner.querySelector('.sfx-dl__result-heading').textContent = msg || 'Download Successful';
      banner.querySelector('.sfx-dl__result-sub').textContent = sub || filePath || '';

      var importBtn = banner.querySelector('.sfx-dl__btn-import');
      var revealBtn = banner.querySelector('.sfx-dl__btn-reveal');
      importBtn.style.display = 'inline-flex';
      revealBtn.style.display = 'inline-flex';

      importBtn.onclick = function () { importToTimeline(filePath); };
      revealBtn.onclick = function () { revealInExplorer(filePath); };
    } else {
      banner.classList.add('is-error');
      banner.querySelector('.sfx-dl__result-icon').innerHTML = ICON.alert;
      banner.querySelector('.sfx-dl__result-heading').textContent = msg || 'Download Failed';
      banner.querySelector('.sfx-dl__result-sub').textContent = sub || 'Check the log for details.';

      banner.querySelector('.sfx-dl__btn-import').style.display = 'none';
      banner.querySelector('.sfx-dl__btn-reveal').style.display = 'none';
    }
  }

  function hideResult() {
    if (!panel) return;
    var banner = panel.querySelector('.sfx-dl__result-banner');
    if (banner) banner.classList.remove('is-success', 'is-error');
  }

  // ── Download Execution Logic ──
  function startDownload(options) {
    if (state.isDownloading || !state.url) return;

    var bins = findBinaries();
    appendLog('Starting download workflow for: ' + state.url);
    appendLog('Quality profile: ' + state.quality + (state.forceExactResolution ? ' (Exact resolution enforced)' : ''));
    appendLog('Destination directory: ' + state.destDir);

    hideResult();
    state.isDownloading = true;
    state.downloadProgress = 0;
    updatePrimaryBtnUI();

    var progCard = panel.querySelector('.sfx-dl__progress-card');
    if (progCard) progCard.classList.add('is-visible');

    var pTitle = panel.querySelector('.sfx-dl__prog-title');
    var pPercent = panel.querySelector('.sfx-dl__prog-percent');
    var pFill = panel.querySelector('.sfx-dl__bar-fill');
    var pSpeed = panel.querySelector('.sfx-dl__prog-speed');
    var pSize = panel.querySelector('.sfx-dl__prog-size');
    var pEta = panel.querySelector('.sfx-dl__prog-eta');

    pTitle.textContent = 'Analyzing media stream…';
    pPercent.textContent = '0%';
    pFill.style.width = '0%';
    pSpeed.textContent = 'Speed: --';
    pSize.textContent = 'Size: --';
    pEta.textContent = 'ETA: --';

    // Build yt-dlp arguments
    var args = [
      '--newline',
      '--no-playlist',
      '--ffmpeg-location', bins.ffmpeg,
      '-P', state.destDir,
      '-o', '%(title)s.%(ext)s'
    ];

    if (options && options.autoRename) {
      args.push('-o', '%(title)s (1).%(ext)s');
    }

    // Format selection
    if (state.quality === 'mp3') {
      args.push('-x', '--audio-format', 'mp3', '--audio-quality', '0');
    } else if (state.quality === 'm4a') {
      args.push('-x', '--audio-format', 'm4a');
    } else if (state.quality === 'best') {
      args.push('-f', 'bestvideo+bestaudio/best');
    } else {
      var height = parseInt(state.quality, 10);
      if (state.forceExactResolution) {
        args.push('-f', 'bestvideo[height=' + height + ']+bestaudio/best[height=' + height + ']');
      } else {
        args.push('-f', 'bestvideo[height<=' + height + ']+bestaudio/best[height<=' + height + ']');
      }
    }

    // Section clip
    if (state.downloadSection && state.startTime && state.endTime) {
      args.push('--download-sections', '*' + state.startTime + '-' + state.endTime);
      appendLog('Clipping section: ' + state.startTime + ' to ' + state.endTime);
    }

    args.push(state.url);

    if (!nodeCp) {
      appendLog('[ERROR] Node child_process is unavailable in this environment.');
      finishDownload(false, 'Environment Error', 'Node child_process module could not be loaded.');
      return;
    }

    var downloadedFile = '';
    var lastError = '';

    try {
      appendLog('Spawning engine: ' + bins.ytdlp + ' ' + args.slice(0, 8).join(' ') + ' ...');
      var proc = nodeCp.spawn(bins.ytdlp, args);
      currentProcess = proc;

      proc.stdout.on('data', function (chunk) {
        var str = chunk.toString();
        var lines = str.split(/\r?\n/);
        for (var i = 0; i < lines.length; i++) {
          var line = lines[i].trim();
          if (!line) continue;
          appendLog(line);

          // Parse progress
          // e.g. [download]  42.5% of ~ 15.30MiB at  3.45MiB/s ETA 00:03
          var m = line.match(/\[download\]\s+([\d\.]+)%\s+of\s+~?\s*([\d\.]+[KMGTP]?i?B)(?:\s+at\s+([\d\.]+[KMGTP]?i?B\/s))?(?:\s+ETA\s+(\d+:\d+(?::\d+)?))?/i);
          if (m) {
            var pct = parseFloat(m[1]);
            state.downloadProgress = pct;
            pPercent.textContent = Math.round(pct) + '%';
            pFill.style.width = pct + '%';
            pTitle.textContent = 'Downloading media…';
            if (m[2]) pSize.textContent = 'Size: ' + m[2];
            if (m[3]) pSpeed.textContent = 'Speed: ' + m[3];
            if (m[4]) pEta.textContent = 'ETA: ' + m[4];
            updatePrimaryBtnUI();
          }

          // Parse destination filename
          // e.g. [download] Destination: ... or [Merger] Merging formats into "..."
          var fnMatch = line.match(/Destination:\s*(.+)$/i) || line.match(/Merging formats into "(.+)"/i) || line.match(/\[download\]\s+(.+\.\w+)\s+has already been downloaded/i);
          if (fnMatch) {
            downloadedFile = fnMatch[1].replace(/["']/g, '').trim();
          }
        }
      });

      proc.stderr.on('data', function (chunk) {
        var errStr = chunk.toString();
        appendLog('[STDERR] ' + errStr.trim());
        lastError += errStr;
      });

      proc.on('close', function (code) {
        currentProcess = null;
        if (code === 0) {
          // Verify downloaded file on disk
          var finalPath = resolveDownloadedPath(downloadedFile);
          if (finalPath && nodeFs && nodeFs.existsSync(finalPath)) {
            var stats = nodeFs.statSync(finalPath);
            var sizeMb = (stats.size / (1024 * 1024)).toFixed(1) + ' MB';
            var baseName = nodePath.basename(finalPath);
            addToHistory({
              name: baseName,
              path: finalPath,
              url: state.url,
              quality: state.quality,
              size: sizeMb
            });
            finishDownload(true, 'Download Completed', baseName + ' (' + sizeMb + ')', finalPath);
          } else {
            // Find newest file in target folder
            var newest = findNewestFile(state.destDir);
            if (newest) {
              addToHistory({
                name: nodePath.basename(newest.path),
                path: newest.path,
                url: state.url,
                quality: state.quality,
                size: newest.size
              });
              finishDownload(true, 'Download Completed', nodePath.basename(newest.path) + ' (' + newest.size + ')', newest.path);
            } else {
              finishDownload(false, 'Verification Failed', 'File was not written to destination folder.');
            }
          }
        } else {
          // Check DRM / Platform restriction
          var userError = 'Download could not be completed.';
          if (/DRM|protected/i.test(lastError)) {
            userError = 'This media has platform DRM protection and cannot be downloaded.';
          } else if (/private|sign in|login|requires authentication/i.test(lastError)) {
            userError = 'This media is private or requires platform login.';
          } else if (/Exact resolution/i.test(lastError) || (state.forceExactResolution && /format/i.test(lastError))) {
            userError = 'The exact resolution requested is not available from this source.';
          }
          finishDownload(false, 'Download Failed', userError);
        }
      });

      proc.on('error', function (err) {
        currentProcess = null;
        appendLog('[SPAWN ERROR] ' + (err && err.message ? err.message : String(err)));
        finishDownload(false, 'Engine Error', 'Could not run yt-dlp binary.');
      });
    } catch (e) {
      currentProcess = null;
      appendLog('[EXCEPTION] ' + e.message);
      finishDownload(false, 'Error', e.message);
    }
  }

  function resolveDownloadedPath(filePath) {
    if (!filePath) return '';
    if (nodePath && nodePath.isAbsolute(filePath)) return filePath;
    if (nodePath) return nodePath.join(state.destDir, filePath);
    return filePath;
  }

  function findNewestFile(dir) {
    if (!nodeFs || !nodePath) return null;
    try {
      var files = nodeFs.readdirSync(dir);
      var newest = null;
      var maxMtime = 0;
      for (var i = 0; i < files.length; i++) {
        var fp = nodePath.join(dir, files[i]);
        var st = nodeFs.statSync(fp);
        if (st.isFile() && st.mtimeMs > maxMtime && (Date.now() - st.mtimeMs < 60000)) {
          maxMtime = st.mtimeMs;
          newest = { path: fp, size: (st.size / (1024 * 1024)).toFixed(1) + ' MB' };
        }
      }
      return newest;
    } catch (e) {
      return null;
    }
  }

  function cancelDownload() {
    if (currentProcess) {
      appendLog('Cancelling active download process…');
      try {
        currentProcess.kill('SIGINT');
      } catch (e) {}
      currentProcess = null;
    }
    finishDownload(false, 'Cancelled', 'Download was cancelled by user.');
  }

  function finishDownload(success, title, sub, filePath) {
    state.isDownloading = false;
    state.downloadProgress = success ? 100 : 0;
    updatePrimaryBtnUI();

    var progCard = panel.querySelector('.sfx-dl__progress-card');
    if (progCard) {
      if (success) {
        var pPercent = panel.querySelector('.sfx-dl__prog-percent');
        var pFill = panel.querySelector('.sfx-dl__bar-fill');
        pPercent.textContent = '100%';
        pFill.style.width = '100%';
        setTimeout(function () {
          progCard.classList.remove('is-visible');
        }, 1500);
      } else {
        progCard.classList.remove('is-visible');
      }
    }

    showResult(success, title, sub, filePath);
  }

  function setOpen(open) {
    build();
    state.isOpen = !!open;
    if (state.isOpen) {
      panel.classList.add('is-open');
      loadHistory();
      updateHistoryUI();
    } else {
      panel.classList.remove('is-open');
    }
  }

  // Global Export
  window.__sfxDownloader = {
    isOpen: function () {
      return !!(panel && panel.classList.contains('is-open'));
    },
    setOpen: setOpen,
    open: function () {
      setOpen(true);
    },
    close: function () {
      setOpen(false);
    },
    getState: function () {
      return Object.assign({}, state);
    },
    download: startDownload,
    cancel: cancelDownload,
    getHistory: function () {
      return state.history.slice();
    }
  };

  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('sfx-downloader-ready'));
    }
  } catch (e) {}
})();
