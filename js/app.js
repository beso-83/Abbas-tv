(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const state = {
    channels: [],
    currentId: null,
    selectedMenuId: null,
    activeHls: null,
    recordings: new Map(),
    schedules: new Map(),
    snapshots: [],
    language: 'ar',
    menuTimer: null,
    toastTimer: null,
    rowTimers: new WeakMap(),
    audioContext: null
  };
  const video = $('#tvVideo');
  const menu = $('#channelMenu');
  const toast = $('#toast');

  const messages = {
    ar: {
      loaded: count => `تمت إضافة ${count} قناة.`,
      noChannels: 'لا توجد قنوات بعد. أضف قائمة أو رابط بث.',
      emptyList: 'لم يتم العثور على روابط صالحة في القائمة.',
      loading: 'جارٍ تحميل البث…',
      playing: 'يتم تشغيل القناة.',
      playError: 'تعذر تشغيل هذا المصدر في المتصفح. تحقق من الرابط والترميز وقيود CORS.',
      urlError: 'أدخل رابط HTTP أو HTTPS صالحاً.',
      recorderUnavailable: 'التسجيل غير مدعوم في هذا المتصفح.',
      formatUnavailable: 'صيغة التسجيل المختارة غير مدعومة في هذا المتصفح.',
      recording: 'بدأ التسجيل. اترك الصفحة مفتوحة حتى الإيقاف.',
      recordingError: 'تعذر بدء التسجيل. قد يمنع المصدر التقاط الوسائط أو قد لا يدعم المتصفح هذه الصيغة.',
      stopped: 'تم إيقاف التسجيل وحفظ الملف.',
      scheduleError: 'اختر قناة ووقت بدء صالحاً، ومدة بين دقيقة و24 ساعة.',
      scheduleAdded: 'تمت إضافة التسجيل إلى الجدولة المحلية.',
      scheduleStarted: 'حان وقت التسجيل المجدول.',
      snapshotError: 'تعذر التقاط الصورة؛ قد يمنع المصدر الوصول إلى إطار الفيديو (CORS).',
      snapshotSaved: 'تم التقاط الصورة وتنزيلها.',
      playlistCors: 'تعذر تحميل القائمة. تحقق من الرابط، وقد يمنع الخادم طلبات CORS.',
      xtreamCors: 'تعذر الاتصال. تحقق من بياناتك، واتصال الخادم، والسماح بطلبات CORS.',
      xtreamNoLive: 'لم يرجع الخادم قنوات مباشرة قابلة للتشغيل.',
      guideMissing: 'لا يوجد دليل برامج مرتبط بهذه القائمة. يمكن ربط مصدر EPG بصيغة XMLTV في إصدار خادمي.',
      settings: 'الجودة والصيغة يعتمدان على المصدر ودعم المتصفح. لا يستطيع تطبيق الويب تحويل تدفق إلى MPEG-TS أو MKV.',
      processClosed: 'أُغلق التسجيل.',
      copyError: 'لا يوجد مصدر بث نشط.',
      noAudio: 'تنبيه: مصدر البث لا يوفّر مساراً صوتياً قابلاً للتسجيل.',
      credential: 'يرجى إدخال عنوان الخادم واسم المستخدم وكلمة المرور.'
    },
    en: {
      loaded: count => `${count} channels added.`,
      noChannels: 'No channels yet. Add a playlist or stream URL.',
      emptyList: 'No valid stream URLs were found in the playlist.',
      loading: 'Loading stream…',
      playing: 'Channel is playing.',
      playError: 'Could not play this source in the browser. Check the URL, codec, and CORS restrictions.',
      urlError: 'Enter a valid HTTP or HTTPS URL.',
      recorderUnavailable: 'Recording is not supported by this browser.',
      formatUnavailable: 'The selected recording format is not supported by this browser.',
      recording: 'Recording started. Keep this page open until you stop it.',
      recordingError: 'Could not start recording. The source may block media capture or the browser may not support this format.',
      stopped: 'Recording stopped and file saved.',
      scheduleError: 'Choose a channel, valid start time, and duration from 1 minute to 24 hours.',
      scheduleAdded: 'Recording added to the local schedule.',
      scheduleStarted: 'Scheduled recording is starting.',
      snapshotError: 'Could not capture the image; the source may block video-frame access (CORS).',
      snapshotSaved: 'Snapshot captured and downloaded.',
      playlistCors: 'Could not load the playlist. Check the URL; the server may block CORS requests.',
      xtreamCors: 'Connection failed. Check credentials, server availability, and CORS permissions.',
      xtreamNoLive: 'The server did not return playable live channels.',
      guideMissing: 'No programme guide is linked to this playlist. An XMLTV/EPG source requires server-side integration.',
      settings: 'Quality and format depend on the source and browser. A web app cannot transcode streams to MPEG-TS or MKV.',
      processClosed: 'Recording stopped.',
      copyError: 'There is no active stream.',
      noAudio: 'Note: the stream does not expose an audio track for recording.',
      credential: 'Enter the server address, username, and password.'
    }
  };
  const msg = (key, ...args) => {
    const value = messages[state.language][key];
    return typeof value === 'function' ? value(...args) : value;
  };

  function notify(text) {
    toast.textContent = text;
    toast.classList.add('visible');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => toast.classList.remove('visible'), 3600);
  }

  function validHttpUrl(raw, base) {
    try {
      const url = new URL(raw, base);
      return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
    } catch {
      return null;
    }
  }

  function streamType(url) {
    try {
      const path = new URL(url).pathname.toLowerCase();
      if (path.endsWith('.m3u8')) return 'HLS / M3U8';
      if (path.endsWith('.ts')) return 'MPEG-TS stream';
      if (/\.(mp4|m4v|mov|webm|mp3|aac|ogg)$/.test(path)) return 'Direct media';
      return 'HTTP stream';
    } catch {
      return 'HTTP stream';
    }
  }

  function channelFromUrl(name, rawUrl, metadata = {}) {
    const url = validHttpUrl(rawUrl);
    if (!url) return null;
    return {
      id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
      name: (name || 'Channel').trim().slice(0, 140),
      url,
      logo: metadata.logo || '',
      group: metadata.group || '',
      source: metadata.source || streamType(url)
    };
  }

  function splitConcatenatedUrls(value) {
    return value.split(/(?=https?:\/\/)/i).filter(part => /^https?:\/\//i.test(part));
  }

  function parsePlaylist(text, baseUrl) {
    const source = text.replace(/^\uFEFF/, '').replace(/\r/g, '').replace(/#EXTINF:/gi, '\n#EXTINF:');
    const extinfPattern = /#EXTINF:([^\n]*)(?:\n|$)/gi;
    const matches = [...source.matchAll(extinfPattern)];
    const channels = [];
    const covered = new Set();
    const urlPattern = /https?:\/\/[^\s"'<>]+/gi;
    for (let index = 0; index < matches.length; index += 1) {
      const match = matches[index];
      const metadataUrls = [...match[1].matchAll(urlPattern)];
      const start = match.index + match[0].length;
      const end = index + 1 < matches.length ? matches[index + 1].index : source.length;
      const block = source.slice(start, end);
      const entries = [
        ...metadataUrls.map(entry => ({ ...entry, position: match.index + 8 + entry.index })),
        ...[...block.matchAll(urlPattern)].map(entry => ({ ...entry, position: start + entry.index }))
      ];
      const metadata = match[1].replace(urlPattern, '').trim();
      const comma = metadata.lastIndexOf(',');
      const name = comma >= 0 ? metadata.slice(comma + 1).trim() : '';
      const logo = (match[1].match(/tvg-logo=["']([^"']*)/i) || [])[1] || '';
      const group = (match[1].match(/group-title=["']([^"']*)/i) || [])[1] || '';
      for (const entry of entries) {
        for (const rawUrl of splitConcatenatedUrls(entry[0])) {
          const raw = rawUrl.replace(/[),\]]+$/, '');
          const channel = channelFromUrl(name || `Channel ${channels.length + 1}`, raw, {
            logo: validHttpUrl(logo, baseUrl) || '',
            group
          });
          if (channel) {
            channels.push(channel);
            covered.add(entry.position);
          }
        }
      }
    }
    for (const match of source.matchAll(urlPattern)) {
      if ([...covered].some(position => Math.abs(position - match.index) < match[0].length)) continue;
      const lineStart = source.lastIndexOf('\n', match.index) + 1;
      const preceding = source.slice(lineStart, match.index);
      if (preceding.includes('#EXTINF:')) continue;
      for (const rawUrl of splitConcatenatedUrls(match[0])) {
        const raw = rawUrl.replace(/[),\]]+$/, '');
        const channel = channelFromUrl(`Channel ${channels.length + 1}`, raw);
        if (channel) channels.push(channel);
      }
    }
    return channels;
  }

  function addChannels(channels) {
    const existing = new Set(state.channels.map(channel => channel.url));
    const fresh = channels.filter(channel => {
      if (existing.has(channel.url)) return false;
      existing.add(channel.url);
      return true;
    });
    state.channels.push(...fresh);
    renderChannels();
    renderSchedules();
    if (fresh.length) notify(msg('loaded', fresh.length));
    else if (!state.channels.length) notify(msg('emptyList'));
    return fresh.length;
  }

  function renderChannels() {
    const list = $('#channelList');
    const search = $('#channelSearch').value.trim().toLocaleLowerCase();
    list.replaceChildren();
    const channels = state.channels.filter(channel => channel.name.toLocaleLowerCase().includes(search) || channel.group.toLocaleLowerCase().includes(search));
    $('#channelCount').textContent = String(state.channels.length);
    $('#processCount').textContent = String(state.recordings.size);
    if (!channels.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = state.channels.length ? (state.language === 'ar' ? 'لا توجد نتائج مطابقة.' : 'No matching channels.') : msg('noChannels');
      list.append(empty);
    }
    for (const channel of channels) {
      const row = document.createElement('div');
      row.className = `channel-row${channel.id === state.currentId ? ' selected' : ''}`;
      row.dataset.id = channel.id;
      row.tabIndex = 0;
      row.setAttribute('aria-label', channel.name);
      const logo = document.createElement('span');
      logo.className = 'channel-row-logo';
      if (channel.logo) {
        const image = document.createElement('img');
        image.src = channel.logo;
        image.alt = '';
        image.referrerPolicy = 'no-referrer';
        image.onerror = () => { logo.textContent = initials(channel.name); };
        logo.append(image);
      } else logo.textContent = initials(channel.name);
      const info = document.createElement('span');
      info.className = 'channel-row-info';
      const name = document.createElement('strong');
      name.textContent = channel.name;
      const source = document.createElement('small');
      source.textContent = channel.group ? `${channel.group} · ${channel.source}` : channel.source;
      info.append(name, source);
      const trigger = document.createElement('button');
      trigger.className = 'channel-menu-trigger';
      trigger.type = 'button';
      trigger.textContent = '⋯';
      trigger.title = state.language === 'ar' ? 'خيارات القناة' : 'Channel options';
      trigger.addEventListener('click', event => {
        event.stopPropagation();
        openMenu(channel.id, event.currentTarget.getBoundingClientRect().left, event.currentTarget.getBoundingClientRect().bottom + 3);
      });
      row.append(logo, info, trigger);
      let longPressed = false;
      row.addEventListener('click', event => {
        if (longPressed) {
          longPressed = false;
          event.preventDefault();
          return;
        }
        if (event.target !== trigger) playChannel(channel);
      });
      row.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          playChannel(channel);
        }
      });
      row.addEventListener('contextmenu', event => {
        event.preventDefault();
        openMenu(channel.id, event.clientX, event.clientY);
      });
      let longPress;
      row.addEventListener('touchstart', event => {
        const touch = event.touches[0];
        longPress = setTimeout(() => {
          longPressed = true;
          openMenu(channel.id, touch.clientX, touch.clientY);
        }, 520);
      }, { passive: true });
      row.addEventListener('touchend', () => clearTimeout(longPress), { passive: true });
      list.append(row);
    }
  }

  function initials(name) {
    return name.trim().split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase() || 'TV';
  }

  function setMessage(text) {
    $('#playerMessage').textContent = text;
  }

  function setSelectedChannel(channel) {
    state.currentId = channel.id;
    $('#nowPlaying').textContent = channel.name;
    $('#channelTitle').textContent = channel.name;
    $('#channelSubtitle').textContent = `${channel.source}${channel.group ? ` · ${channel.group}` : ''}`;
    $('#channelAvatar').textContent = initials(channel.name);
    $('#tvStatus').textContent = 'LIVE';
    $('#tvScreen').classList.add('is-playing');
    renderChannels();
  }

  function clearActiveHls() {
    if (state.activeHls) {
      state.activeHls.destroy();
      state.activeHls = null;
    }
  }

  function playChannel(channel) {
    closeMenu();
    clearActiveHls();
    video.pause();
    video.removeAttribute('src');
    video.load();
    setSelectedChannel(channel);
    setMessage(msg('loading'));
    $('#qualitySelect').replaceChildren(new Option(state.language === 'ar' ? 'تلقائي / Auto' : 'Auto', '-1'));
    const isHls = /\.m3u8(?:$|[?#])/i.test(channel.url);
    if (isHls && window.Hls && window.Hls.isSupported()) {
      const hls = new window.Hls({
        enableWorker: true,
        lowLatencyMode: false,
        backBufferLength: 30,
        maxBufferLength: 45,
        maxMaxBufferLength: 90,
        manifestLoadingMaxRetry: 3,
        levelLoadingMaxRetry: 3
      });
      state.activeHls = hls;
      hls.loadSource(channel.url);
      hls.attachMedia(video);
      hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
        updateQuality(hls);
        video.play().then(() => {
          setMessage(msg('playing'));
          $('#tvStatus').textContent = 'LIVE';
        }).catch(() => setMessage(msg('playError')));
      });
      hls.on(window.Hls.Events.LEVEL_SWITCHED, () => updateQuality(hls));
      hls.on(window.Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          setMessage(msg('playError'));
          $('#tvStatus').textContent = 'NO SIGNAL';
          if (data.type === window.Hls.ErrorTypes.NETWORK_ERROR) hls.startLoad();
          else if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR) hls.recoverMediaError();
          else clearActiveHls();
        }
      });
    } else {
      video.src = channel.url;
      video.play().then(() => setMessage(msg('playing'))).catch(() => setMessage(msg('playError')));
    }
    refreshTextTracks();
  }

  function updateQuality(hls) {
    const select = $('#qualitySelect');
    const previous = select.value;
    select.replaceChildren(new Option(state.language === 'ar' ? 'تلقائي / Auto' : 'Auto', '-1'));
    if (!hls || !hls.levels) return;
    const unique = new Map();
    hls.levels.forEach((level, index) => {
      if (!level.height) return;
      if (!unique.has(level.height)) unique.set(level.height, index);
    });
    [...unique].sort((a, b) => b[0] - a[0]).forEach(([height, index]) => {
      select.add(new Option(`${height}p`, String(index)));
    });
    if ([...select.options].some(option => option.value === previous)) select.value = previous;
  }

  function openMenu(channelId, x, y) {
    state.selectedMenuId = channelId;
    menu.hidden = false;
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - width - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - height - 8))}px`;
  }
  function closeMenu() { menu.hidden = true; state.selectedMenuId = null; }

  function openInfo(title, text) {
    $('#infoTitle').textContent = title;
    $('#infoContent').textContent = text;
    $('#infoDialog').showModal();
  }

  function loadPlaylistText(text, baseUrl) {
    const channels = parsePlaylist(text, baseUrl);
    addChannels(channels);
  }

  async function importPlaylistUrl() {
    const url = validHttpUrl($('#playlistUrl').value.trim());
    if (!url) return notify(msg('urlError'));
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      loadPlaylistText(await response.text(), url);
    } catch (error) {
      console.warn('Playlist request failed:', error);
      notify(msg('playlistCors'));
    }
  }

  async function connectXtream() {
    const host = validHttpUrl($('#xtreamHost').value.trim());
    const username = $('#xtreamUsername').value.trim();
    const password = $('#xtreamPassword').value;
    const port = $('#xtreamPort').value.trim();
    if (!host || !username || !password) return notify(msg('credential'));
    if (port && (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535)) return notify(msg('urlError'));
    let base;
    try {
      const parsed = new URL(host);
      if (port) parsed.port = String(Number(port));
      parsed.pathname = parsed.pathname.replace(/\/+$/, '');
      parsed.search = '';
      parsed.hash = '';
      base = parsed.href.replace(/\/$/, '');
      const api = new URL(`${base}/player_api.php`);
      api.searchParams.set('username', username);
      api.searchParams.set('password', password);
      const response = await fetch(api.href);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const account = await response.json();
      if (account.user_info && account.user_info.auth === 0) throw new Error('Authentication rejected');
      const streamApi = new URL(`${base}/player_api.php`);
      streamApi.searchParams.set('username', username);
      streamApi.searchParams.set('password', password);
      streamApi.searchParams.set('action', 'get_live_streams');
      const streamsResponse = await fetch(streamApi.href);
      if (!streamsResponse.ok) throw new Error(`HTTP ${streamsResponse.status}`);
      const streams = await streamsResponse.json();
      const added = (Array.isArray(streams) ? streams : []).map(item => channelFromUrl(
        item.name || item.stream_display_name || `Channel ${item.stream_id}`,
        `${base}/live/${encodeURIComponent(username)}/${encodeURIComponent(password)}/${encodeURIComponent(item.stream_id)}.${item.container_extension === 'ts' ? 'ts' : 'm3u8'}`,
        { logo: item.stream_icon || '', group: item.category_name || 'Xtream', source: `Xtream · ${item.container_extension || 'm3u8'}` }
      )).filter(Boolean);
      if (!addChannels(added)) notify(msg('xtreamNoLive'));
      else $('#xtreamPassword').value = '';
    } catch (error) {
      console.warn('Xtream request failed:', error);
      notify(msg('xtreamCors'));
    }
  }

  function getRecorderType() {
    if (!window.MediaRecorder) return null;
    const selected = $('#recordFormat').value;
    const candidates = selected === 'video/mp4'
      ? ['video/mp4;codecs="avc1.42E01E,mp4a.40.2"', 'video/mp4']
      : ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    return candidates.find(type => MediaRecorder.isTypeSupported(type)) || null;
  }

  function refreshFormats() {
    const select = $('#recordFormat');
    const mp4Supported = window.MediaRecorder && ['video/mp4;codecs="avc1.42E01E,mp4a.40.2"', 'video/mp4'].some(type => MediaRecorder.isTypeSupported(type));
    const webmSupported = window.MediaRecorder && ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].some(type => MediaRecorder.isTypeSupported(type));
    [...select.options].forEach(option => {
      if (option.value === 'video/mp4') option.disabled = !mp4Supported;
      if (option.value === 'video/webm') option.disabled = !webmSupported;
    });
    if (select.selectedOptions[0]?.disabled) select.value = mp4Supported ? 'video/mp4' : 'video/webm';
  }

  function getCaptureStream(element) {
    const capture = element.captureStream || element.mozCaptureStream;
    if (!capture) throw new Error('captureStream unavailable');
    return capture.call(element);
  }

  function createBackgroundVideo() {
    const element = document.createElement('video');
    element.playsInline = true;
    element.autoplay = true;
    element.preload = 'auto';
    element.volume = 1;
    element.muted = true;
    Object.assign(element.style, { position: 'fixed', left: '-10000px', top: '0', width: '2px', height: '2px' });
    document.body.append(element);
    return element;
  }

  function activateAudioContext() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    if (!state.audioContext) state.audioContext = new AudioContextClass();
    if (state.audioContext.state === 'suspended') state.audioContext.resume().catch(error => {
      console.warn('Audio context could not resume:', error);
    });
    return state.audioContext;
  }

  async function startRecording(channel, durationMinutes = 0) {
    if (!channel) return notify(msg('copyError'));
    if (!window.MediaRecorder) return notify(msg('recorderUnavailable'));
    const mimeType = getRecorderType();
    if (!mimeType) return notify(msg('formatUnavailable'));
    const background = true;
    const audioContext = activateAudioContext();
    const element = createBackgroundVideo();
    let hls = null;
    const id = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
    const extension = mimeType.includes('mp4') ? 'mp4' : 'webm';
    try {
      if (background) {
        if (/\.m3u8(?:$|[?#])/i.test(channel.url) && window.Hls && window.Hls.isSupported()) {
          hls = new window.Hls({ enableWorker: true, lowLatencyMode: false, backBufferLength: 30, maxBufferLength: 45, maxMaxBufferLength: 90 });
          hls.loadSource(channel.url);
          hls.attachMedia(element);
        } else element.src = channel.url;
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('Stream timeout')), 15000);
          element.addEventListener('playing', () => { clearTimeout(timer); resolve(); }, { once: true });
          element.addEventListener('error', () => { clearTimeout(timer); reject(new Error('Stream error')); }, { once: true });
        });
      }
      if (audioContext) element.muted = false;
      const captured = getCaptureStream(element);
      if (!captured.getVideoTracks().length) throw new Error('No video track');
      let recordingStream = captured;
      let audioSource = null;
      let audioDestination = null;
      if (background && audioContext) {
        audioSource = audioContext.createMediaElementSource(element);
        audioDestination = audioContext.createMediaStreamDestination();
        audioSource.connect(audioDestination);
        recordingStream = new MediaStream([
          ...captured.getVideoTracks(),
          ...audioDestination.stream.getAudioTracks()
        ]);
      }
      const recorder = new MediaRecorder(recordingStream, { mimeType });
      const chunks = [];
      const record = {
        id, channel, name: `${safeFilename(channel.name)}_${timestamp()}.${extension}`,
        startedAt: Date.now(), bytes: 0, chunks, recorder, captured, recordingStream, audioSource, element, hls, durationMinutes,
        timer: null, background, manual: durationMinutes === 0
      };
      state.recordings.set(id, record);
      recorder.ondataavailable = event => {
        if (event.data && event.data.size) {
          chunks.push(event.data);
          record.bytes += event.data.size;
          renderProcesses();
        }
      };
      recorder.onerror = event => {
        console.error('Recording error:', event.error);
        stopRecording(id, false);
        notify(msg('recordingError'));
      };
      recorder.onstop = () => finishRecording(record);
      recorder.start(1000);
      if (durationMinutes > 0) record.timer = setTimeout(() => stopRecording(id), durationMinutes * 60000);
      renderProcesses();
      updateRecordingButton();
      if (!recordingStream.getAudioTracks().length) notify(msg('noAudio'));
      else notify(msg('recording'));
      closeMenu();
    } catch (error) {
      console.warn('Recording could not start:', error);
      if (hls) hls.destroy();
      if (background) element.remove();
      notify(msg('recordingError'));
    }
  }

  function safeFilename(name) {
    return name.normalize('NFKD').replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(0, 70) || 'recording';
  }
  function timestamp() { return new Date().toISOString().replace(/[:.]/g, '-'); }
  function formatElapsed(milliseconds) {
    const seconds = Math.floor(milliseconds / 1000);
    return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
  }

  function stopRecording(id, announce = true) {
    const record = state.recordings.get(id);
    if (!record) return;
    clearTimeout(record.timer);
    if (record.recorder.state !== 'inactive') record.recorder.stop();
    else finishRecording(record);
    if (announce) notify(msg('processClosed'));
  }

  function finishRecording(record) {
    if (!state.recordings.has(record.id)) return;
    state.recordings.delete(record.id);
    clearTimeout(record.timer);
    if (record.hls) record.hls.destroy();
    if (record.background) {
      record.element.pause();
      record.element.removeAttribute('src');
      record.element.load();
      record.element.remove();
    }
    if (record.audioSource) record.audioSource.disconnect();
    record.recordingStream.getTracks().forEach(track => track.stop());
    record.captured.getTracks().forEach(track => {
      if (track.readyState !== 'ended') track.stop();
    });
    if (record.chunks.length) {
      const blob = new Blob(record.chunks, { type: record.recorder.mimeType || record.chunks[0].type });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = record.name;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      if (!record.background) notify(msg('stopped'));
    }
    renderProcesses();
    updateRecordingButton();
  }

  function updateRecordingButton() {
    const active = [...state.recordings.values()].some(record => record.manual && record.channel.id === state.currentId);
    $('#recordNow').classList.toggle('recording', active);
    $('#recordNow').setAttribute('aria-pressed', String(active));
    $('#recordNow').querySelector('span').textContent = active ? (state.language === 'ar' ? 'إيقاف' : 'Stop') : (state.language === 'ar' ? 'تسجيل' : 'Record');
  }

  function renderProcesses() {
    const list = $('#processList');
    list.replaceChildren();
    $('#processCount').textContent = String(state.recordings.size);
    if (!state.recordings.size) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = state.language === 'ar' ? 'لا توجد تسجيلات نشطة.' : 'No active recordings.';
      list.append(empty);
      return;
    }
    for (const record of state.recordings.values()) {
      const card = document.createElement('div');
      card.className = 'process-card';
      const heading = document.createElement('div');
      const filename = document.createElement('strong');
      filename.textContent = record.name;
      const started = document.createElement('small');
      started.textContent = new Date(record.startedAt).toLocaleString();
      heading.append(filename, started);
      const stats = document.createElement('div');
      stats.className = 'process-stats';
      const elapsed = document.createElement('span');
      elapsed.textContent = `⏱ ${formatElapsed(Date.now() - record.startedAt)}`;
      const size = document.createElement('span');
      size.textContent = `◫ ${(record.bytes / 1048576).toFixed(2)} MB`;
      const mode = document.createElement('span');
      mode.textContent = record.background ? 'BACKGROUND' : 'LIVE';
      stats.append(elapsed, size, mode);
      const stop = document.createElement('button');
      stop.className = 'stop-process';
      stop.type = 'button';
      stop.textContent = state.language === 'ar' ? 'إيقاف' : 'Stop';
      stop.addEventListener('click', () => stopRecording(record.id));
      card.append(heading, stats, stop);
      list.append(card);
    }
  }

  function addSnapshot() {
    if (!video.videoWidth || !video.videoHeight) return notify(msg('copyError'));
    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(blob => {
        if (!blob) return notify(msg('snapshotError'));
        const url = URL.createObjectURL(blob);
        const name = `abbas-tv_${timestamp()}.png`;
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = name;
        anchor.click();
        const item = { url, name, at: new Date() };
        state.snapshots.unshift(item);
        renderSnapshots();
        notify(msg('snapshotSaved'));
      }, 'image/png');
    } catch (error) {
      console.warn('Snapshot capture failed:', error);
      notify(msg('snapshotError'));
    }
  }

  function renderSnapshots() {
    const list = $('#snapshotList');
    list.replaceChildren();
    if (!state.snapshots.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state small';
      empty.textContent = state.language === 'ar' ? 'ستظهر اللقطات هنا.' : 'Snapshots appear here.';
      list.append(empty);
      return;
    }
    for (const snapshot of state.snapshots) {
      const row = document.createElement('div');
      row.className = 'snapshot-item';
      const image = document.createElement('img');
      image.src = snapshot.url;
      image.alt = '';
      const content = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = snapshot.name;
      const date = document.createElement('small');
      date.textContent = snapshot.at.toLocaleTimeString();
      content.append(title, date);
      const link = document.createElement('a');
      link.href = snapshot.url;
      link.download = snapshot.name;
      link.textContent = state.language === 'ar' ? 'تنزيل' : 'Save';
      row.append(image, content, link);
      list.append(row);
    }
  }

  function renderSchedules() {
    const select = $('#scheduleChannel');
    const current = select.value;
    select.replaceChildren(new Option(state.language === 'ar' ? 'اختر قناة' : 'Select channel', ''));
    state.channels.forEach(channel => select.add(new Option(channel.name, channel.id)));
    if (state.channels.some(channel => channel.id === current)) select.value = current;
    const list = $('#scheduleList');
    list.replaceChildren();
    if (!state.schedules.size) {
      const empty = document.createElement('div');
      empty.className = 'empty-state small';
      empty.textContent = state.language === 'ar' ? 'لا توجد تسجيلات مجدولة.' : 'No scheduled recordings.';
      list.append(empty);
      return;
    }
    for (const schedule of state.schedules.values()) {
      const row = document.createElement('div');
      row.className = 'schedule-item';
      const info = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = schedule.channel.name;
      const details = document.createElement('small');
      details.textContent = `${schedule.start.toLocaleString()} · ${schedule.duration} min`;
      info.append(title, details);
      const remove = document.createElement('button');
      remove.className = 'remove-button';
      remove.type = 'button';
      remove.textContent = '×';
      remove.setAttribute('aria-label', state.language === 'ar' ? 'إلغاء الجدولة' : 'Cancel schedule');
      remove.addEventListener('click', () => {
        clearTimeout(schedule.timer);
        state.schedules.delete(schedule.id);
        renderSchedules();
      });
      row.append(info, remove);
      list.append(row);
    }
  }

  function addSchedule() {
    const channel = state.channels.find(item => item.id === $('#scheduleChannel').value);
    const start = new Date($('#scheduleStart').value);
    const duration = Number($('#scheduleDuration').value);
    const delay = start.getTime() - Date.now();
    if (!channel || Number.isNaN(start.getTime()) || delay < 0 || !Number.isInteger(duration) || duration < 1 || duration > 1440) {
      notify(msg('scheduleError'));
      return;
    }
    activateAudioContext();
    const id = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
    const schedule = { id, channel, start, duration, timer: null };
    schedule.timer = setTimeout(() => {
      state.schedules.delete(id);
      renderSchedules();
      notify(msg('scheduleStarted'));
      startRecording(channel, duration);
    }, delay);
    state.schedules.set(id, schedule);
    renderSchedules();
    notify(msg('scheduleAdded'));
  }

  function refreshTextTracks() {
    for (const track of video.textTracks) track.mode = $('#toggleCaptions').getAttribute('aria-pressed') === 'true' ? 'hidden' : 'disabled';
    $('#captionOverlay').textContent = '';
    for (const track of video.textTracks) {
      track.addEventListener('cuechange', () => {
        if ($('#toggleCaptions').getAttribute('aria-pressed') !== 'true') return;
        $('#captionOverlay').textContent = [...(track.activeCues || [])].map(cue => cue.text).join(' ');
      });
    }
  }

  function toggleCaptions() {
    const button = $('#toggleCaptions');
    const enabled = button.getAttribute('aria-pressed') !== 'true';
    button.setAttribute('aria-pressed', String(enabled));
    let found = false;
    for (const track of video.textTracks) {
      track.mode = enabled ? 'hidden' : 'disabled';
      found = true;
    }
    if (video.querySelector('track')) found = true;
    if (!found && enabled) openInfo(state.language === 'ar' ? 'الترجمة CC' : 'Captions CC', state.language === 'ar' ? 'لا يحتوي البث الحالي على مسارات ترجمة مرفقة. يدعم المشغل مسارات WebVTT المضمّنة؛ لا يمكن إنشاء ترجمة آلية دون خدمة خارجية.' : 'The current stream has no subtitle tracks. Embedded WebVTT tracks are supported; automatic translation requires an external service.');
  }

  function switchLanguage() {
    state.language = state.language === 'ar' ? 'en' : 'ar';
    const root = document.documentElement;
    root.lang = state.language;
    root.dir = state.language === 'ar' ? 'rtl' : 'ltr';
    $('#languageToggle').textContent = state.language === 'ar' ? 'EN' : 'عربي';
    $$('[data-en]').forEach(element => {
      if (!element.dataset.ar) element.dataset.ar = element.textContent;
      element.textContent = state.language === 'ar' ? element.dataset.ar : element.dataset.en;
    });
    $$('[data-placeholder-en]').forEach(element => {
      if (!element.dataset.placeholderAr) element.dataset.placeholderAr = element.placeholder;
      element.placeholder = state.language === 'ar' ? element.dataset.placeholderAr : element.dataset.placeholderEn;
    });
    if (!state.currentId) {
      $('#nowPlaying').textContent = state.language === 'ar' ? $('#nowPlaying').dataset.emptyAr : $('#nowPlaying').dataset.emptyEn;
      $('#channelTitle').textContent = state.language === 'ar' ? $('#channelTitle').dataset.emptyAr : $('#channelTitle').dataset.emptyEn;
      $('#channelSubtitle').textContent = state.language === 'ar' ? $('#channelSubtitle').dataset.ar : $('#channelSubtitle').dataset.en;
      setMessage(state.language === 'ar'
        ? 'يمكن تشغيل صيغ الفيديو التي يدعمها المتصفح؛ قد تتطلب بعض الروابط مصدراً يدعم CORS.'
        : 'Playback depends on browser codec support; some sources require CORS access.');
    }
    renderChannels();
    renderSchedules();
    renderProcesses();
    renderSnapshots();
    updateRecordingButton();
    updateQuality(state.activeHls);
  }

  $('#playlistFile').addEventListener('change', async event => {
    const file = event.target.files[0];
    if (!file) return;
    try { loadPlaylistText(await file.text()); }
    catch (error) { console.warn('Playlist read failed:', error); notify(msg('playlistCors')); }
    event.target.value = '';
  });
  $('#loadPlaylistUrl').addEventListener('click', importPlaylistUrl);
  $('#parsePlaylistText').addEventListener('click', () => {
    loadPlaylistText($('#playlistText').value);
    $('#playlistText').value = '';
  });
  $('#connectXtream').addEventListener('click', connectXtream);
  $('#addStream').addEventListener('click', () => {
    const channel = channelFromUrl($('#streamName').value || 'Stream', $('#streamUrl').value.trim());
    if (!channel) return notify(msg('urlError'));
    addChannels([channel]);
    $('#streamUrl').value = '';
    $('#streamName').value = '';
  });
  $('#channelSearch').addEventListener('input', renderChannels);
  $('#clearChannels').addEventListener('click', () => {
    state.channels = [];
    state.currentId = null;
    clearActiveHls();
    video.pause();
    video.removeAttribute('src');
    video.load();
    $('#nowPlaying').textContent = state.language === 'ar' ? 'اختر قناة للبدء' : 'Choose a channel';
    $('#channelTitle').textContent = state.language === 'ar' ? 'لا توجد قناة محددة' : 'No channel selected';
    $('#tvScreen').classList.remove('is-playing');
    renderChannels();
    renderSchedules();
  });
  $$('.tab').forEach(tab => tab.addEventListener('click', () => {
    $$('.tab').forEach(button => {
      const active = button === tab;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    });
    $$('.tab-pane').forEach(pane => { pane.hidden = pane.id !== tab.dataset.tab; pane.classList.toggle('active', pane.id === tab.dataset.tab); });
  }));

  $('#recordNow').addEventListener('click', () => {
    const current = [...state.recordings.values()].find(record => record.manual && record.channel.id === state.currentId);
    if (current) stopRecording(current.id);
    else startRecording(state.channels.find(channel => channel.id === state.currentId));
  });
  $('#captureFrame').addEventListener('click', addSnapshot);
  $('#qualitySelect').addEventListener('change', () => {
    if (state.activeHls) state.activeHls.currentLevel = Number($('#qualitySelect').value);
  });
  $('#toggleCaptions').addEventListener('click', toggleCaptions);
  $('#openProcesses').addEventListener('click', () => $('#processDialog').showModal());
  $('#openProcessesSmall').addEventListener('click', () => $('#processDialog').showModal());
  $$('.close-dialog').forEach(button => button.addEventListener('click', () => button.closest('dialog').close()));
  $('#showGuide').addEventListener('click', () => openInfo(state.language === 'ar' ? 'دليل البرامج' : 'TV Guide', msg('guideMissing')));
  $('#showSettings').addEventListener('click', () => openInfo(state.language === 'ar' ? 'الإعدادات' : 'Settings', msg('settings')));
  $('#languageToggle').addEventListener('click', switchLanguage);
  $('#addSchedule').addEventListener('click', addSchedule);

  menu.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const channel = state.channels.find(item => item.id === state.selectedMenuId);
    if (!channel) return closeMenu();
    if (button.dataset.action === 'select') playChannel(channel);
    else if (button.dataset.action === 'guide') {
      closeMenu();
      openInfo(state.language === 'ar' ? 'دليل البرامج' : 'TV Guide', msg('guideMissing'));
    } else if (button.dataset.action === 'settings') {
      closeMenu();
      openInfo(state.language === 'ar' ? 'الإعدادات' : 'Settings', msg('settings'));
    } else if (button.hasAttribute('data-minutes')) startRecording(channel, Number(button.dataset.minutes));
  });
  document.addEventListener('click', event => {
    if (!menu.hidden && !menu.contains(event.target)) closeMenu();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeMenu();
    if (event.key.toLowerCase() === 'r' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) $('#recordNow').click();
  });
  document.addEventListener('mouseover', event => {
    const row = event.target.closest('.channel-row');
    if (!row || event.pointerType === 'touch') return;
    clearTimeout(state.menuTimer);
    state.menuTimer = setTimeout(() => {
      if (row.isConnected && row.matches(':hover')) {
        const rect = row.getBoundingClientRect();
        openMenu(row.dataset.id, rect.left, rect.bottom + 3);
      }
    }, 900);
  });
  window.addEventListener('beforeunload', event => {
    if (state.recordings.size || state.schedules.size) {
      event.preventDefault();
      event.returnValue = '';
    }
  });
  video.addEventListener('error', () => {
    if (state.currentId) setMessage(msg('playError'));
  });
  video.addEventListener('playing', () => {
    $('#tvScreen').classList.add('is-playing');
    $('#tvStatus').textContent = 'LIVE';
  });

  refreshFormats();
  renderChannels();
  renderSchedules();
  renderSnapshots();
  renderProcesses();
  setInterval(() => {
    if (state.recordings.size && $('#processDialog').open) renderProcesses();
  }, 1000);
})();
