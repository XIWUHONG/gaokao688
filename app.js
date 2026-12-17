/* ==========================================================================
   小鱼 688 · 高考英语高频词汇
   Static app logic. All vocabulary comes from window.WORDS (words.js).
   ========================================================================== */
(function () {
  'use strict';

  const WORDS_RAW = window.WORDS;

  const bootError = document.getElementById('bootError');
  const REQUIRED_FIELDS = ['id', 'page', 'freq', 'word', 'phonetic', 'meaning', 'mnemonic'];

  function failBoot(message) {
    if (!bootError) return;
    bootError.hidden = false;
    bootError.textContent = message;
  }

  if (!Array.isArray(WORDS_RAW) || WORDS_RAW.length === 0) {
    failBoot('词库没有加载成功。请确认 words.js 和 index.html 放在同一个文件夹里，然后重新打开页面。');
    return;
  }

  const dataLooksValid = WORDS_RAW.every(function (w, index) {
    if (!w || typeof w !== 'object') return false;
    if (!REQUIRED_FIELDS.every(function (field) { return w[field] !== undefined && w[field] !== null && w[field] !== ''; })) return false;
    return Number(w.id) === index + 1;
  });

  if (!dataLooksValid) {
    failBoot('词库数据格式不完整。请重新复制完整的 words.js（688 条词条），再打开页面。');
    return;
  }

  const WORDS = WORDS_RAW.map(function (w) {
    return {
      id: Number(w.id),
      page: Number(w.page),
      freq: Number(w.freq),
      word: String(w.word),
      phonetic: String(w.phonetic),
      meaning: String(w.meaning),
      mnemonic: String(w.mnemonic)
    };
  });
  const TOTAL = WORDS.length;
  const BY_ID = new Map(WORDS.map(function (w) { return [w.id, w]; }));
  const PAGE_COUNT = Math.max.apply(null, WORDS.map(function (w) { return w.page; }));
  const PAGE_COUNTS = new Map();
  WORDS.forEach(function (w) { PAGE_COUNTS.set(w.page, (PAGE_COUNTS.get(w.page) || 0) + 1); });

  const STORAGE_KEY = 'gaokao688.progress.v1';
  const STATUS_LABELS = { unknown: '生疏', fuzzy: '模糊', known: '掌握', unmarked: '未标记' };
  const STATUS_ORDER = ['known', 'fuzzy', 'unknown', 'unmarked'];
  const QUIZ_TYPES = ['en-zh', 'zh-en', 'spelling'];
  const TYPE_META = {
    'en-zh': {
      label: '看词选义',
      badge: '英→中',
      desc: '单词 + 音标，选出正确的词义',
      summary: '看词选义'
    },
    'zh-en': {
      label: '看义选词',
      badge: '中→英',
      desc: '看到词义，选出对应的单词',
      summary: '看义选词'
    },
    spelling: {
      label: '拼写',
      badge: '写',
      desc: '音标 + 词义，把单词写出来',
      summary: '拼写填空'
    },
    mix: {
      label: '混合出题',
      badge: '混合',
      desc: '三种题型随机出现，更接近随机抽问',
      summary: '混合出题'
    }
  };
  const SCOPE_LABELS = {
    all: '全部词库',
    top100: '考频前 100 词',
    unmastered: '尚未掌握',
    shaky: '生疏 / 模糊',
    wrong: '错题（上次答错）',
    page: '指定页面'
  };
  const LIBRARY_STATUS_OPTIONS = [
    ['all', '全部状态'],
    ['unmarked', '未标记'],
    ['unknown', '生疏'],
    ['fuzzy', '模糊'],
    ['known', '掌握']
  ];

  let storageAvailable = true;

  function showToast(message, duration) {
    const toast = els.toast;
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toast.classList.remove('is-visible');
    }, typeof duration === 'number' ? duration : 2300);
  }

  function esc(value) {
    return String(value).replace(/[&<>"']/g, function (ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }

  function wordHTML(word) {
    return esc(word).replace(/【(美|英)】/g, '<span class="lang-chip">【$1】</span>');
  }

  function shuffle(array) {
    const arr = array.slice();
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function pageOptionsHTML(selected) {
    let html = '<option value="all"' + (selected === 'all' ? ' selected' : '') + '>全部页码</option>';
    for (let p = 1; p <= PAGE_COUNT; p += 1) {
      const count = PAGE_COUNTS.get(p) || 0;
      html += '<option value="' + p + '"' + (selected === p ? ' selected' : '') + '>第 ' + p + ' 页（' + count + ' 词）</option>';
    }
    return html;
  }

  function pageOnlyOptionsHTML(selected) {
    let html = '';
    for (let p = 1; p <= PAGE_COUNT; p += 1) {
      const count = PAGE_COUNTS.get(p) || 0;
      html += '<option value="' + p + '"' + (selected === p ? ' selected' : '') + '>第 ' + p + ' 页（' + count + ' 词）</option>';
    }
    return html;
  }

  function statusOf(id) {
    const rec = state.records[id];
    if (!rec || !rec.status) return 'unmarked';
    return rec.status;
  }

  function statusPill(status) {
    const key = STATUS_LABELS[status] ? status : 'unmarked';
    return '<span class="pill status-' + key + '">' + STATUS_LABELS[key] + '</span>';
  }

  function ensureRecord(id) {
    if (!state.records[id]) {
      state.records[id] = { status: null, attempts: 0, correct: 0, lastWrong: false };
    }
    return state.records[id];
  }

  function loadRecords() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;
      const clean = {};
      Object.keys(parsed).forEach(function (key) {
        const id = Number(key);
        if (!BY_ID.has(id) || !parsed[key] || typeof parsed[key] !== 'object') return;
        const item = parsed[key];
        const status = ['unknown', 'fuzzy', 'known'].indexOf(item.status) !== -1 ? item.status : null;
        const attempts = Number.isFinite(Number(item.attempts)) ? Math.max(0, Math.floor(Number(item.attempts))) : 0;
        const correct = Number.isFinite(Number(item.correct)) ? Math.max(0, Math.min(attempts, Math.floor(Number(item.correct)))) : 0;
        clean[id] = {
          status: status,
          attempts: attempts,
          correct: correct,
          lastWrong: Boolean(item.lastWrong)
        };
      });
      state.records = clean;
    } catch (err) {
      if (err && /localStorage|SecurityError|storage/i.test(String(err))) {
        storageAvailable = false;
      }
    }
  }

  function saveRecords() {
    if (!storageAvailable) return false;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.records));
      return true;
    } catch (err) {
      storageAvailable = false;
      renderProgressPanel();
      showToast('浏览器拒绝了本地保存，记录只在本次页面内有效。', 3200);
      return false;
    }
  }

  function testStorage() {
    try {
      const probe = '__gaokao688_probe__';
      window.localStorage.setItem(probe, '1');
      window.localStorage.removeItem(probe);
    } catch (err) {
      storageAvailable = false;
    }
  }

  function getStats() {
    const stats = {
      total: TOTAL,
      mastered: 0,
      fuzzy: 0,
      unknown: 0,
      marked: 0,
      unmarked: TOTAL,
      wrong: 0,
      attempts: 0,
      correct: 0,
      accuracy: null
    };
    WORDS.forEach(function (w) {
      const rec = state.records[w.id];
      if (!rec) return;
      if (rec.status === 'known') stats.mastered += 1;
      else if (rec.status === 'fuzzy') stats.fuzzy += 1;
      else if (rec.status === 'unknown') stats.unknown += 1;
      if (rec.status) stats.marked += 1;
      if (rec.lastWrong) stats.wrong += 1;
      stats.attempts += rec.attempts || 0;
      stats.correct += rec.correct || 0;
    });
    stats.unmarked = TOTAL - stats.marked;
    stats.accuracy = stats.attempts ? Math.round((stats.correct / stats.attempts) * 100) : null;
    return stats;
  }

  function updateHero() {
    const stats = getStats();
    els.heroMastered.textContent = String(stats.mastered);
    els.heroTotal.textContent = String(TOTAL);
    els.heroMasteredBar.style.width = ((stats.mastered / TOTAL) * 100).toFixed(2) + '%';
    els.heroProgressTrack.setAttribute('aria-valuenow', String(stats.mastered));
    els.heroProgressTrack.setAttribute('aria-valuemax', String(TOTAL));
    els.heroWrong.textContent = String(stats.wrong);
    els.heroAccuracy.textContent = stats.accuracy === null ? '—' : stats.accuracy + '%';
    els.heroAttempts.textContent = stats.attempts ? ('共 ' + stats.attempts + ' 题') : '还没有答题';
  }

  function renderProgressPanel() {
    if (!els.progressPanel) return;
    const stats = getStats();
    const percent = Math.round((stats.mastered / TOTAL) * 100);
    const hasRecords = stats.marked > 0 || stats.attempts > 0 || stats.wrong > 0;
    const storageNote = storageAvailable ? '' : '<p class="storage-warning">当前浏览器没有开放本地存储，标记和答题记录只保留在本次页面中，刷新后会丢失。</p>';

    els.progressPanel.innerHTML =
      '<div class="panel-heading">' +
        '<h2 class="panel-title">背诵进度</h2>' +
        '<button class="text-button" type="button" data-action="reset-progress"' + (hasRecords ? '' : ' disabled') + '>清空记录</button>' +
      '</div>' +
      '<div class="progress-top">' +
        '<div class="donut" style="--p:' + percent + '" role="img" aria-label="已掌握 ' + stats.mastered + ' / ' + TOTAL + '，占 ' + percent + '%">' +
          '<div class="donut-center"><span class="donut-value">' + percent + '%</span><span class="donut-label">已掌握</span></div>' +
        '</div>' +
        '<div class="progress-caption">' +
          '<p><strong>' + stats.mastered + '</strong> / ' + TOTAL + '</p>' +
          '<span>个词已经标记为「掌握」</span>' +
          '<small>已标记 ' + stats.marked + ' · 未标记 ' + stats.unmarked + '</small>' +
        '</div>' +
      '</div>' +
      '<ul class="status-list">' +
        STATUS_ORDER.map(function (status) {
          let count = stats.unmarked;
          if (status === 'known') count = stats.mastered;
          if (status === 'fuzzy') count = stats.fuzzy;
          if (status === 'unknown') count = stats.unknown;
          return '<li class="status-row"><span class="status-dot ' + status + '"></span><span class="status-name">' + STATUS_LABELS[status] + '</span><strong>' + count + '</strong></li>';
        }).join('') +
      '</ul>' +
      '<div class="progress-quiz">' +
        '<span>累计答题 <strong>' + stats.attempts + '</strong></span>' +
        '<span>正确率 <strong>' + (stats.accuracy === null ? '—' : stats.accuracy + '%') + '</strong></span>' +
        '<span>上次答错 <strong>' + stats.wrong + '</strong></span>' +
      '</div>' +
      storageNote;
  }

  /* ----------------------------------------------------------------------
     Study view
     ---------------------------------------------------------------------- */

  function buildStudyQueue() {
    const filter = state.study.filter;
    const page = state.study.page;
    const ids = [];
    WORDS.forEach(function (w) {
      if (page !== 'all' && w.page !== page) return;
      const rec = state.records[w.id];
      let keep = true;
      if (filter === 'unmarked') keep = !rec || !rec.status;
      else if (filter === 'unknown' || filter === 'fuzzy' || filter === 'known') keep = Boolean(rec && rec.status === filter);
      else if (filter === 'wrong') keep = Boolean(rec && rec.lastWrong);
      if (keep) ids.push(w.id);
    });
    state.study.queue = ids;
    state.study.index = 0;
    state.study.revealed = false;
    state.study.completed = false;
  }

  function currentStudyWord() {
    const id = state.study.queue[state.study.index];
    return id ? BY_ID.get(id) : null;
  }

  function updateStudyToolbar() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-action="study-filter"]'), function (btn) {
      const active = btn.dataset.filter === state.study.filter;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    els.studyPageSelect.value = String(state.study.page);
  }

  function studyPositionHTML() {
    if (!state.study.queue.length) {
      return '<span>本轮 <strong>0</strong> 词</span>';
    }
    if (state.study.completed) {
      return '<span>本轮 <strong>' + state.study.queue.length + '</strong> 词</span><span class="sep">·</span><span>已经过完</span>';
    }
    return '<span>本轮 <strong>' + state.study.queue.length + '</strong> 词</span><span class="sep">·</span><span>第 <strong>' + (state.study.index + 1) + '</strong> / ' + state.study.queue.length + ' 个</span>';
  }

  function emptyStateHTML(title, text, actions) {
    return '<div class="empty-state">' +
      '<div class="empty-fish" aria-hidden="true"><svg viewBox="0 0 48 48"><use href="#icon-fish"></use></svg></div>' +
      '<h3>' + title + '</h3>' +
      '<p>' + text + '</p>' +
      (actions && actions.length ? '<div class="empty-actions">' + actions.map(function (action) {
        return '<button class="' + action.className + '" type="button" data-action="' + action.action + '">' + action.label + '</button>';
      }).join('') + '</div>' : '') +
    '</div>';
  }

  function studyEmptyState() {
    if (state.study.filter === 'wrong') {
      return emptyStateHTML(
        '还没有错题',
        '做完一轮题后，答错的词会自动出现在这里；下次答对就会移出。',
        [
          { className: 'btn btn-primary', action: 'go-quiz', label: '去出题' },
          { className: 'btn btn-secondary', action: 'study-reset-filters', label: '查看全部词' }
        ]
      );
    }
    return emptyStateHTML(
      '这个范围里暂时没有词',
      '换一个页码，或者清除筛选，再看看全部 ' + TOTAL + ' 个词。',
      [
        { className: 'btn btn-primary', action: 'study-reset-filters', label: '查看全部词' }
      ]
    );
  }

  function studyCompletedState() {
    let known = 0;
    state.study.queue.forEach(function (id) {
      const rec = state.records[id];
      if (rec && rec.status === 'known') known += 1;
    });
    return '<div class="empty-state completion-state">' +
      '<div class="empty-fish" aria-hidden="true"><svg viewBox="0 0 48 48"><use href="#icon-fish"></use></svg></div>' +
      '<p class="eyebrow"><span class="eyebrow-line" aria-hidden="true"></span>本轮完成</p>' +
      '<h3>这一轮过完了。</h3>' +
      '<p>本轮 ' + state.study.queue.length + ' 个词里，有 ' + known + ' 个已经标记为「掌握」。下一轮可以从还记得不太牢的开始。</p>' +
      '<div class="empty-actions">' +
        '<button class="btn btn-primary" type="button" data-action="study-restart">从头再背一轮</button>' +
        '<button class="btn btn-secondary" type="button" data-action="study-refilter">重新按范围取词</button>' +
      '</div>' +
    '</div>';
  }

  function studyCardHTML(word) {
    const rec = state.records[word.id];
    const status = statusOf(word.id);
    const revealed = state.study.revealed;
    const isFirst = state.study.index === 0;
    const isLast = state.study.index === state.study.queue.length - 1;
    const isLong = word.word.length > 18;
    const heardWrong = Boolean(rec && rec.lastWrong);

    const metaPills =
      statusPill(status) +
      (heardWrong ? '<span class="pill wrong-tag">上次答错</span>' : '') +
      '<span class="pill subtle">第 ' + word.page + ' 页</span>' +
      '<span class="pill subtle">考频 ' + word.freq + '</span>';

    const revealHTML = revealed
      ? '<div class="reveal-grid">' +
          '<div class="meaning-box">' +
            '<div class="section-label">词义</div>' +
            '<p class="meaning-text">' + esc(word.meaning) + '</p>' +
          '</div>' +
          '<div class="mnemonic-box">' +
            '<div class="section-label">小鱼记忆</div>' +
            '<p class="mnemonic-text">' + esc(word.mnemonic) + '</p>' +
          '</div>' +
        '</div>'
      : '<button class="reveal-placeholder reveal-trigger" type="button" data-action="reveal-word" aria-label="显示词义和小鱼记忆">' +
          '<span class="placeholder-title">先在心里想一遍</span>' +
          '<span class="placeholder-note">想好词义后，再翻开对照；也可以顺便想一想小鱼记忆。</span>' +
          '<span class="reveal-cta"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#icon-eye"></use></svg>点击翻开<span class="reveal-space"> · 空格</span></span>' +
        '</button>';

    const rateButtons = [
      ['unknown', '生疏'],
      ['fuzzy', '模糊'],
      ['known', '掌握']
    ].map(function (pair) {
      const key = pair[0];
      const active = status === key;
      return '<button class="rate-btn rate-' + key + (active ? ' is-current' : '') + '" type="button" data-action="rate-word" data-status="' + key + '" aria-pressed="' + (active ? 'true' : 'false') + '"><span class="dot"></span>' + pair[1] + '</button>';
    }).join('');

    const primaryHTML = revealed
      ? '<div class="rate-group" role="group" aria-label="标记掌握程度">' + rateButtons + '</div>'
      : '<span class="card-control-hint">空格键也可以翻面</span>';

    return '<article class="flashcard" data-word-id="' + word.id + '">' +
      '<div class="card-topline">' +
        '<div class="meta-pills">' + metaPills + '</div>' +
        '<span class="card-no">No. ' + word.id + '</span>' +
      '</div>' +
      '<div class="word-block">' +
        '<h2 class="word' + (isLong ? ' is-long' : '') + '">' + wordHTML(word.word) + '</h2>' +
        '<p class="phonetic">' + esc(word.phonetic) + '</p>' +
      '</div>' +
      '<div class="reveal-area">' + revealHTML + '</div>' +
      '<div class="card-controls">' +
        '<div class="nav-buttons">' +
          '<button class="btn btn-ghost" type="button" data-action="study-prev"' + (isFirst ? ' disabled' : '') + '>← 上一个</button>' +
          '<button class="btn btn-ghost" type="button" data-action="study-next"' + (isLast ? ' disabled' : '') + '>下一个 →</button>' +
        '</div>' +
        '<div class="primary-controls">' + primaryHTML + '</div>' +
      '</div>' +
    '</article>';
  }

  function renderStudyStage() {
    els.studyPosition.innerHTML = studyPositionHTML();
    if (!state.study.queue.length) {
      els.studyStage.innerHTML = studyEmptyState();
      return;
    }
    if (state.study.completed) {
      els.studyStage.innerHTML = studyCompletedState();
      return;
    }
    const word = currentStudyWord();
    if (!word) {
      state.study.completed = true;
      els.studyPosition.innerHTML = studyPositionHTML();
      els.studyStage.innerHTML = studyCompletedState();
      return;
    }
    els.studyStage.innerHTML = studyCardHTML(word);
  }

  function renderStudy() {
    updateStudyToolbar();
    updateHero();
    renderProgressPanel();
    renderStudyStage();
  }

  function revealCurrentWord() {
    if (!state.study.queue.length || state.study.completed) return;
    state.study.revealed = true;
    renderStudyStage();
  }

  function moveStudy(delta) {
    if (!state.study.queue.length) return;
    const nextIndex = state.study.index + delta;
    if (nextIndex < 0 || nextIndex >= state.study.queue.length) return;
    state.study.index = nextIndex;
    state.study.revealed = false;
    state.study.completed = false;
    renderStudyStage();
  }

  function rateCurrentWord(status) {
    if (!state.study.revealed || state.study.completed) return;
    const word = currentStudyWord();
    if (!word) return;
    const rec = ensureRecord(word.id);
    rec.status = status;
    saveRecords();
    if (state.study.index < state.study.queue.length - 1) {
      state.study.index += 1;
      state.study.revealed = false;
      state.study.completed = false;
      showToast('已标记为「' + STATUS_LABELS[status] + '」', 1500);
    } else {
      state.study.revealed = false;
      state.study.completed = true;
      showToast('已标记为「' + STATUS_LABELS[status] + '」，本轮完成', 2000);
    }
    renderStudy();
  }

  function resetStudyFilters(silent) {
    state.study.filter = 'all';
    state.study.page = 'all';
    buildStudyQueue();
    if (!silent) {
      renderStudy();
    }
  }

  function openWordInStudy(id) {
    const word = BY_ID.get(Number(id));
    if (!word) return;
    state.study.filter = 'all';
    state.study.page = 'all';
    buildStudyQueue();
    const found = state.study.queue.indexOf(word.id);
    state.study.index = found >= 0 ? found : 0;
    state.study.revealed = false;
    state.study.completed = false;
    showView('study');
  }

  function confirmResetProgress() {
    const stats = getStats();
    if (stats.marked === 0 && stats.attempts === 0 && stats.wrong === 0) return;
    if (!window.confirm('确定清空全部掌握标记、答题记录和错题吗？此操作无法撤销。')) return;
    state.records = {};
    saveRecords();
    resetStudyFilters(true);
    if (state.view === 'library') renderLibrary();
    if (state.view === 'quiz' && state.quiz.phase === 'setup') renderQuiz();
    renderStudy();
    showToast('学习记录已清空', 1900);
  }

  /* ----------------------------------------------------------------------
     Library view
     ---------------------------------------------------------------------- */

  function initLibrarySelects() {
    els.libraryPageSelect.innerHTML = pageOptionsHTML(state.library.page);
    els.libraryStatusSelect.innerHTML = LIBRARY_STATUS_OPTIONS.map(function (pair) {
      return '<option value="' + pair[0] + '">' + pair[1] + '</option>';
    }).join('');
    els.libraryStatusSelect.value = state.library.status;
    els.libraryPageSelect.value = String(state.library.page);
    els.libraryWrongOnly.checked = state.library.wrongOnly;
  }

  function libraryFilterActive() {
    return Boolean(state.library.query.trim()) ||
      state.library.status !== 'all' ||
      state.library.page !== 'all' ||
      state.library.wrongOnly;
  }

  function librarySearchBlob(word) {
    const compactWord = word.word.toLowerCase().replace(/[^a-z]/g, '');
    const spellingVariants = acceptedSpellings(word.word).join(' ');
    return (word.word + ' ' + word.meaning + ' ' + word.mnemonic + ' ' + compactWord + ' ' + spellingVariants).toLowerCase();
  }

  function filterLibraryWords() {
    const query = state.library.query.trim().toLowerCase();
    const queryCompact = query.replace(/\s+/g, '');
    return WORDS.filter(function (word) {
      const rec = state.records[word.id];
      if (state.library.page !== 'all' && word.page !== state.library.page) return false;
      if (state.library.status !== 'all') {
        const status = statusOf(word.id);
        if (status !== state.library.status) return false;
      }
      if (state.library.wrongOnly && (!rec || !rec.lastWrong)) return false;
      if (query) {
        const blob = librarySearchBlob(word);
        if (blob.indexOf(query) === -1) {
          if (!queryCompact) return false;
          const compactBlob = blob.replace(/\s+/g, '');
          if (compactBlob.indexOf(queryCompact) === -1) return false;
        }
      }
      return true;
    });
  }

  function libraryRowHTML(word) {
    const rec = state.records[word.id];
    const status = statusOf(word.id);
    return '<tr>' +
      '<td class="cell-id">' + word.id + '</td>' +
      '<td class="cell-word" data-label="单词 / 音标">' +
        '<div class="word-cell-main">' + wordHTML(word.word) + '</div>' +
        '<div class="word-cell-phonetic">' + esc(word.phonetic) + '</div>' +
      '</td>' +
      '<td class="cell-meaning" data-label="词义">' + esc(word.meaning) + '</td>' +
      '<td class="cell-mnemonic" data-label="小鱼记忆">' + esc(word.mnemonic) + '</td>' +
      '<td class="cell-meta" data-label="考频 / 页码">' +
        '<div class="meta-stack"><span>考频 <strong>' + word.freq + '</strong></span><span>第 ' + word.page + ' 页</span></div>' +
      '</td>' +
      '<td class="cell-status" data-label="状态">' +
        '<div class="row-status">' +
          statusPill(status) +
          (rec && rec.lastWrong ? '<span class="wrong-flag">上次答错</span>' : '') +
          '<button class="btn btn-secondary btn-sm go-study" type="button" data-action="open-word" data-id="' + word.id + '">去背 →</button>' +
        '</div>' +
      '</td>' +
    '</tr>';
  }

  function renderLibraryResults() {
    const results = filterLibraryWords();
    const active = libraryFilterActive();
    els.libraryCount.innerHTML = active
      ? '找到 <strong>' + results.length + '</strong> 条 <span>（全部 ' + TOTAL + ' 条）</span>'
      : '共 <strong>' + TOTAL + '</strong> 条';

    if (!results.length) {
      els.libraryResults.innerHTML =
        '<div class="empty-state library-empty">' +
          '<div class="empty-fish" aria-hidden="true"><svg viewBox="0 0 48 48"><use href="#icon-fish"></use></svg></div>' +
          '<h3>没有找到匹配的词条</h3>' +
          '<p>试试更短的关键词，或者清除筛选，再看看全部 ' + TOTAL + ' 个词。</p>' +
          '<div class="empty-actions"><button class="btn btn-primary" type="button" data-action="library-reset">清除筛选</button></div>' +
        '</div>';
      return;
    }

    els.libraryResults.innerHTML =
      '<div class="table-scroll">' +
        '<table class="word-table">' +
          '<thead><tr><th scope="col">序号</th><th scope="col">单词 / 音标</th><th scope="col">词义</th><th scope="col">小鱼记忆</th><th scope="col">考频 / 页码</th><th scope="col">状态</th></tr></thead>' +
          '<tbody>' + results.map(libraryRowHTML).join('') + '</tbody>' +
        '</table>' +
      '</div>';
  }

  function renderLibrary() {
    els.librarySearch.value = state.library.query;
    els.libraryStatusSelect.value = state.library.status;
    els.libraryPageSelect.value = String(state.library.page);
    els.libraryWrongOnly.checked = state.library.wrongOnly;
    renderLibraryResults();
  }

  function resetLibraryFilters() {
    state.library.query = '';
    state.library.status = 'all';
    state.library.page = 'all';
    state.library.wrongOnly = false;
    renderLibrary();
  }

  /* ----------------------------------------------------------------------
     Quiz: pool, questions, accepted spellings
     ---------------------------------------------------------------------- */

  function poolForSetup(setup) {
    const scope = setup.scope;
    if (scope === 'all') return WORDS.slice();
    if (scope === 'top100') return WORDS.slice(0, 100);
    if (scope === 'unmastered') return WORDS.filter(function (w) { return statusOf(w.id) !== 'known'; });
    if (scope === 'shaky') return WORDS.filter(function (w) {
      const st = statusOf(w.id);
      return st === 'unknown' || st === 'fuzzy';
    });
    if (scope === 'wrong') return WORDS.filter(function (w) {
      const rec = state.records[w.id];
      return Boolean(rec && rec.lastWrong);
    });
    if (scope === 'page') return WORDS.filter(function (w) { return w.page === setup.page; });
    return WORDS.slice();
  }

  function poolForWrongIds(ids) {
    return ids.map(function (id) { return BY_ID.get(id); }).filter(Boolean);
  }

  function setupScopeHint(setup, available) {
    if (setup.scope === 'top100') return '按原表考频顺序取前 100 个词。';
    if (setup.scope === 'unmastered') return '尚未掌握 = 未标记、生疏和模糊的词。';
    if (setup.scope === 'shaky') return '只包含标记为「生疏」或「模糊」的词。';
    if (setup.scope === 'wrong') return available ? '只包含上一次答题答错的词。' : '先做一组题，答错的词会自动进入这里。';
    if (setup.scope === 'page') return '第 ' + setup.page + ' 页共有 ' + available + ' 个词。';
    return '从全部 ' + TOTAL + ' 个词里随机抽取。';
  }

  function normalizeSpelling(value) {
    return String(value).normalize('NFKC').toLowerCase().replace(/[^a-z]/g, '');
  }

  function acceptedSpellings(rawWord) {
    const raw = String(rawWord).toLowerCase();
    const answers = new Set();
    function add(value) {
      const cleaned = String(value).toLowerCase().replace(/[^a-z]/g, '');
      if (cleaned) answers.add(cleaned);
    }

    const optional = raw.match(/^([a-z]+)\(([a-z]+)\)([a-z]+)$/);
    if (optional) {
      add(optional[1] + optional[2] + optional[3]);
      add(optional[1] + optional[3]);
    }

    let basis = raw.replace(/【[^】]*】/g, ' ');
    if (basis.indexOf('=') !== -1) {
      basis.split('=').forEach(function (part) {
        part.replace(/[()（）]/g, ' ').split(/\s+/).forEach(add);
      });
    } else {
      basis.split(/[\s/]+/).forEach(function (token) {
        add(token.replace(/[()（）]/g, ''));
      });
    }

    if (!answers.size) add(raw);
    return Array.from(answers);
  }

  function makeQuestion(word, type, poolWords) {
    const q = {
      id: word.id,
      type: type,
      answered: false,
      result: null,
      chosenIndex: null,
      userText: '',
      correctText: '',
      options: [],
      accepted: []
    };

    if (type === 'spelling') {
      q.correctText = word.word;
      q.accepted = acceptedSpellings(word.word);
      return q;
    }

    const answerField = type === 'en-zh' ? 'meaning' : 'word';
    const correctText = word[answerField];
    const picked = [];
    const seenText = new Set([correctText]);

    function collect(source) {
      shuffle(source).forEach(function (candidate) {
        if (picked.length >= 3) return;
        if (candidate.id === word.id) return;
        const text = candidate[answerField];
        if (seenText.has(text)) return;
        seenText.add(text);
        picked.push(text);
      });
    }
    collect(poolWords);
    if (picked.length < 3) collect(WORDS);

    q.correctText = correctText;
    q.options = shuffle([correctText].concat(picked)).map(function (text) {
      return { text: text, correct: text === correctText };
    });
    return q;
  }

  function createQuizSession(poolWords, type, count) {
    const chosen = shuffle(poolWords).slice(0, Math.min(count, poolWords.length));
    const questions = chosen.map(function (word) {
      const questionType = type === 'mix'
        ? QUIZ_TYPES[Math.floor(Math.random() * QUIZ_TYPES.length)]
        : type;
      return makeQuestion(word, questionType, poolWords);
    });
    return { questions: questions, index: 0, setupType: type };
  }

  function currentQuestion() {
    const session = state.quiz.session;
    if (!session) return null;
    return session.questions[session.index] || null;
  }

  /* ----------------------------------------------------------------------
     Quiz: setup rendering
     ---------------------------------------------------------------------- */

  function setupScopeCounts() {
    const stats = getStats();
    return {
      all: TOTAL,
      top100: Math.min(100, TOTAL),
      unmastered: TOTAL - stats.mastered,
      shaky: stats.unknown + stats.fuzzy,
      wrong: stats.wrong
    };
  }

  function renderQuizSetup() {
    const setup = state.quiz.setup;
    const counts = setupScopeCounts();
    const pool = poolForSetup(setup);
    const available = pool.length;
    const actualCount = Math.min(setup.count, available);
    const scopeOptionHTML = [
      ['all', '全部词库（' + counts.all + '）'],
      ['top100', '考频前 100 词（' + counts.top100 + '）'],
      ['unmastered', '尚未掌握（' + counts.unmastered + '）'],
      ['shaky', '生疏 / 模糊（' + counts.shaky + '）'],
      ['wrong', '错题 · 上次答错（' + counts.wrong + '）'],
      ['page', '指定页面（第 ' + setup.page + ' 页）']
    ].map(function (pair) {
      return '<option value="' + pair[0] + '"' + (setup.scope === pair[0] ? ' selected' : '') + '>' + pair[1] + '</option>';
    }).join('');

    const typeButtons = Object.keys(TYPE_META).map(function (type) {
      const meta = TYPE_META[type];
      const active = setup.type === type;
      return '<button class="type-card' + (active ? ' is-active' : '') + '" type="button" role="radio" aria-checked="' + (active ? 'true' : 'false') + '" data-action="quiz-type" data-type="' + type + '">' +
        '<span class="type-badge" aria-hidden="true">' + meta.badge + '</span>' +
        '<span class="type-copy"><span class="type-name">' + meta.label + '</span><span class="type-desc">' + meta.desc + '</span></span>' +
      '</button>';
    }).join('');

    const countButtons = [10, 20, 30, 50].map(function (count) {
      const active = setup.count === count;
      return '<button class="count-btn' + (active ? ' is-active' : '') + '" type="button" role="radio" aria-checked="' + (active ? 'true' : 'false') + '" data-action="quiz-count" data-count="' + count + '">' + count + ' 题</button>';
    }).join('');

    const pageSelectHTML = setup.scope === 'page'
      ? '<label class="select-field"><span class="field-label">具体页码</span><select id="quizPageSelect" class="quiz-select" data-change="quiz-page">' + pageOnlyOptionsHTML(setup.page) + '</select></label>'
      : '';

    const summaryHTML =
      '<aside class="panel quiz-summary" aria-label="本组题目概览">' +
        '<p class="summary-kicker">本组题目</p>' +
        '<div class="summary-number-row"><span class="summary-number">' + actualCount + '</span><span class="summary-number-label">道题</span></div>' +
        '<p class="summary-label">' + (available ? '从当前范围的 ' + available + ' 个词里随机抽取。' : '这个范围里暂时没有词。') + '</p>' +
        '<div class="summary-list">' +
          '<div class="summary-row"><span>题型</span><strong>' + TYPE_META[setup.type].summary + '</strong></div>' +
          '<div class="summary-row"><span>范围</span><strong>' + SCOPE_LABELS[setup.scope] + '</strong></div>' +
          '<div class="summary-row"><span>范围词数</span><strong>' + available + '</strong></div>' +
          '<div class="summary-row"><span>题数</span><strong>' + actualCount + '</strong></div>' +
        '</div>' +
        (available === 0
          ? '<p class="summary-warning">' + (setup.scope === 'wrong' ? '还没有错题。先去测一组，答错的词会自动进来。' : '换个范围，或者先去背诵几张卡片。') + '</p>'
          : '') +
        '<p class="quiz-note">答错的词会进入错题筛选，下次答对会自动移出。答完每一题都能看到完整词条和小鱼记忆。</p>' +
        '<button class="btn btn-primary btn-lg btn-block quiz-start" type="button" data-action="start-quiz"' + (available === 0 ? ' disabled' : '') + '>' + (available === 0 ? '这个范围暂时没有题' : '开始出题 →') + '</button>' +
      '</aside>';

    els.quizRoot.innerHTML =
      '<header class="section-head">' +
        '<p class="eyebrow"><span class="eyebrow-line" aria-hidden="true"></span>出题</p>' +
        '<h1>抽一组词，<br>看看记住了多少。</h1>' +
        '<p class="section-lede">从词表里随机抽题，题型、范围和题数都由你定。答题记录只保存在当前浏览器里，不会上传到任何地方。</p>' +
      '</header>' +
      '<div class="quiz-setup-grid">' +
        '<section class="panel quiz-setup" aria-label="出题设置">' +
          '<div class="setup-group" role="radiogroup" aria-label="题型">' +
            '<div class="setup-legend" aria-hidden="true">题型<small>选一种，或混合出题</small></div>' +
            '<div class="type-grid">' + typeButtons + '</div>' +
          '</div>' +
          '<div class="setup-group" role="group" aria-label="范围">' +
            '<div class="setup-legend">范围<small>可以选择全部，也可以只抽一部分</small></div>' +
            '<div class="field-row">' +
              '<label class="select-field"><span class="field-label">抽词来源</span><select id="quizScopeSelect" class="quiz-select" data-change="quiz-scope">' + scopeOptionHTML + '</select></label>' +
              pageSelectHTML +
            '</div>' +
            '<p class="scope-hint">当前范围有 <strong>' + available + '</strong> 个词。' + setupScopeHint(setup, available) + '</p>' +
          '</div>' +
          '<div class="setup-group" role="radiogroup" aria-label="题数">' +
            '<div class="setup-legend">题数<small>按当前范围决定实际出题数</small></div>' +
            '<div class="count-grid">' + countButtons + '</div>' +
          '</div>' +
        '</section>' +
        summaryHTML +
      '</div>';
  }

  /* ----------------------------------------------------------------------
     Quiz: playing
     ---------------------------------------------------------------------- */

  function questionStemHTML(question) {
    const word = BY_ID.get(question.id);
    if (question.type === 'en-zh') {
      const isLong = word.word.length > 18;
      return '<p class="question-prompt">这个单词是什么意思？</p>' +
        '<h2 class="question-word' + (isLong ? ' is-long' : '') + '">' + wordHTML(word.word) + '</h2>' +
        '<p class="question-phonetic">' + esc(word.phonetic) + '</p>';
    }
    if (question.type === 'zh-en') {
      return '<p class="question-prompt">哪个单词对应下面的意思？</p>' +
        '<p class="question-meaning">' + esc(word.meaning) + '</p>';
    }
    return '<p class="question-prompt">根据音标和词义，把单词写出来。</p>' +
      '<div class="spell-clues">' +
        '<div class="clue-box"><span class="clue-label">音标</span><span class="clue-text ipa">' + esc(word.phonetic) + '</span></div>' +
        '<div class="clue-box"><span class="clue-label">词义</span><span class="clue-text">' + esc(word.meaning) + '</span></div>' +
      '</div>';
  }

  function optionsHTML(question) {
    return '<div class="options-grid" role="group" aria-label="选项">' +
      question.options.map(function (option, idx) {
        let extra = '';
        if (question.answered) {
          if (option.correct) extra = ' is-correct';
          else if (idx === question.chosenIndex) extra = ' is-wrong';
          else extra = ' is-dim';
        }
        const label = question.type === 'zh-en' ? wordHTML(option.text) : esc(option.text);
        return '<button class="option-btn' + extra + '" type="button" data-action="answer-option" data-index="' + idx + '"' + (question.answered ? ' disabled' : '') + '>' +
          '<span class="option-key" aria-hidden="true">' + 'ABCD'[idx] + '</span>' +
          '<span class="option-text">' + label + '</span>' +
        '</button>';
      }).join('') +
    '</div>';
  }

  function spellingHTML(question) {
    if (question.answered) return '';
    return '<form class="spell-form" data-form="spelling" novalidate>' +
      '<div class="spell-input-row">' +
        '<input class="spell-input" id="spellInput" name="spelling" type="text" inputmode="latin" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="在这里写下单词" aria-label="拼写答案">' +
        '<button class="btn btn-primary" type="submit">核对拼写</button>' +
      '</div>' +
      '<p class="spell-note">不区分大小写；空格和连字符可以省略。</p>' +
      '<div class="spell-actions"><button class="text-button" type="button" data-action="quiz-skip">想不起来？直接看答案</button></div>' +
    '</form>';
  }

  function feedbackHTML(question) {
    if (!question.answered) return '';
    const word = BY_ID.get(question.id);
    const correct = question.result === 'correct';
    const correctDisplay = question.type === 'zh-en' || question.type === 'spelling'
      ? wordHTML(word.word)
      : esc(question.correctText);

    let answerLine = '';
    if (!correct) {
      if (question.type === 'spelling') {
        answerLine = '<p class="feedback-answer-line">' +
          (question.userText ? '你的拼写：<strong>' + esc(question.userText) + '</strong>　' : '你选择了看答案。　') +
          '正确答案：<strong>' + wordHTML(word.word) + '</strong></p>';
      } else {
        answerLine = '<p class="feedback-answer-line">你的答案：<strong>' + esc(question.userText) + '</strong>　正确答案：<strong>' + correctDisplay + '</strong></p>';
      }
    } else if (question.type === 'spelling') {
      answerLine = '<p class="feedback-answer-line">你的拼写：<strong>' + esc(question.userText) + '</strong></p>';
    }

    return '<div class="feedback ' + (correct ? 'is-correct' : 'is-wrong') + '" role="status" aria-live="polite">' +
      '<div class="feedback-head"><span class="feedback-icon" aria-hidden="true">' + (correct ? '✓' : '×') + '</span>' + (correct ? '答对了，这个记住就好' : '这次没答对，看完再记一遍') + '</div>' +
      answerLine +
      '<div class="feedback-entry">' +
        '<div class="feedback-word">' + wordHTML(word.word) + '</div>' +
        '<div class="feedback-phonetic">' + esc(word.phonetic) + '</div>' +
        '<div class="feedback-meaning">' + esc(word.meaning) + '</div>' +
        '<div class="feedback-mnemonic"><b>小鱼记忆</b>' + esc(word.mnemonic) + '</div>' +
      '</div>' +
    '</div>';
  }

  function renderQuizPlaying() {
    const session = state.quiz.session;
    if (!session || !session.questions.length) {
      state.quiz.phase = 'setup';
      renderQuizSetup();
      return;
    }
    if (session.index >= session.questions.length) {
      state.quiz.phase = 'results';
      renderQuizResults();
      return;
    }
    const question = session.questions[session.index];
    const total = session.questions.length;
    const answeredCount = session.questions.filter(function (q) { return q.answered; }).length;
    const correctCount = session.questions.filter(function (q) { return q.result === 'correct'; }).length;
    const isLast = session.index === total - 1;
    const progress = ((session.index + 1) / total) * 100;

    let interactionHTML = '';
    if (question.type === 'spelling') {
      interactionHTML = spellingHTML(question);
    } else {
      interactionHTML = optionsHTML(question);
    }

    const answered = question.answered;
    const kbdHint = question.type === 'spelling'
      ? (answered ? '按 Enter 进入下一题' : '输入后按 Enter 核对拼写')
      : (answered ? '按 Enter 进入下一题' : '按 1–4 选择答案，按 Enter 进入下一题');

    els.quizRoot.innerHTML =
      '<div class="quiz-shell">' +
        '<h1 class="sr-only">出题练习</h1>' +
        '<div class="quiz-topline">' +
          '<div class="quiz-step">第 ' + (session.index + 1) + ' 题 <span>/ 共 ' + total + ' 题</span></div>' +
          '<p class="quiz-score">已答对 <strong>' + correctCount + '</strong> 题' + (answeredCount ? ' · 已作答 ' + answeredCount + ' 题' : '') + '</p>' +
        '</div>' +
        '<div class="quiz-progress" role="progressbar" aria-label="本组进度" aria-valuemin="0" aria-valuemax="' + total + '" aria-valuenow="' + (session.index + 1) + '"><span class="quiz-progress-fill" style="width:' + progress.toFixed(2) + '%"></span></div>' +
        '<section class="panel quiz-card">' +
          '<div class="quiz-card-head">' +
            '<span class="question-type-tag">' + TYPE_META[question.type].label + '</span>' +
            '<button class="text-button quiz-exit" type="button" data-action="quiz-exit">退出本组</button>' +
          '</div>' +
          questionStemHTML(question) +
          interactionHTML +
          feedbackHTML(question) +
          (answered
            ? '<div class="quiz-next-row"><button class="btn btn-primary btn-lg" type="button" data-action="quiz-next">' + (isLast ? '查看成绩 →' : '下一题 →') + '</button></div>'
            : '') +
        '</section>' +
        '<p class="quiz-kbd-hint">' + kbdHint + '</p>' +
      '</div>';
  }

  /* ----------------------------------------------------------------------
     Quiz: answers and results
     ---------------------------------------------------------------------- */

  function recordAnswer(id, correct) {
    const rec = ensureRecord(id);
    rec.attempts += 1;
    if (correct) rec.correct += 1;
    rec.lastWrong = !correct;
    saveRecords();
    updateHero();
    renderProgressPanel();
  }

  function focusQuizNext() {
    window.requestAnimationFrame(function () {
      const btn = document.querySelector('[data-action="quiz-next"]');
      if (btn) btn.focus({ preventScroll: true });
    });
  }

  function focusQuizInputIfNeeded() {
    const q = currentQuestion();
    if (!q || q.type !== 'spelling' || q.answered) return;
    window.requestAnimationFrame(function () {
      const input = document.getElementById('spellInput');
      if (input) input.focus({ preventScroll: true });
    });
  }

  function answerOption(index) {
    const q = currentQuestion();
    if (!q || q.answered || q.type === 'spelling') return;
    const option = q.options[index];
    if (!option) return;
    q.answered = true;
    q.chosenIndex = index;
    q.userText = option.text;
    q.result = option.correct ? 'correct' : 'wrong';
    recordAnswer(q.id, q.result === 'correct');
    renderQuiz();
    focusQuizNext();
  }

  function answerSpelling(skip) {
    const q = currentQuestion();
    if (!q || q.answered || q.type !== 'spelling') return;
    const input = document.getElementById('spellInput');
    const rawValue = skip ? '' : (input ? input.value.trim() : '');
    if (!skip && !rawValue) {
      showToast('先写下一个拼写，或者直接看答案。', 1700);
      if (input) input.focus({ preventScroll: true });
      return;
    }
    const accepted = q.accepted.length ? q.accepted : acceptedSpellings(BY_ID.get(q.id).word);
    const correct = !skip && accepted.indexOf(normalizeSpelling(rawValue)) !== -1;
    q.answered = true;
    q.userText = rawValue;
    q.result = correct ? 'correct' : 'wrong';
    q.chosenIndex = null;
    recordAnswer(q.id, correct);
    renderQuiz();
    focusQuizNext();
  }

  function nextQuizQuestion() {
    const session = state.quiz.session;
    const q = currentQuestion();
    if (!session || !q || !q.answered) return;
    if (session.index >= session.questions.length - 1) {
      state.quiz.phase = 'results';
      renderQuiz();
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }
    session.index += 1;
    renderQuiz();
    window.scrollTo({ top: 0, behavior: 'auto' });
    focusQuizInputIfNeeded();
  }

  function startQuizFromSetup() {
    const setup = state.quiz.setup;
    const pool = poolForSetup(setup);
    if (!pool.length) {
      state.quiz.phase = 'setup';
      state.quiz.session = null;
      renderQuiz();
      showToast('这个范围里暂时没有词，换个范围试试。', 2100);
      return;
    }
    const count = Math.min(setup.count, pool.length);
    state.quiz.session = createQuizSession(pool, setup.type, count);
    state.quiz.phase = 'playing';
    renderQuiz();
    window.scrollTo({ top: 0, behavior: 'auto' });
    focusQuizInputIfNeeded();
  }

  function retryQuizWithWrong() {
    const session = state.quiz.session;
    if (!session) return;
    const wrongIds = session.questions.filter(function (q) { return q.result === 'wrong'; }).map(function (q) { return q.id; });
    const pool = poolForWrongIds(wrongIds);
    if (!pool.length) {
      showToast('这组题没有错题，可以再测一组。', 1900);
      return;
    }
    state.quiz.session = createQuizSession(pool, state.quiz.setup.type, pool.length);
    state.quiz.phase = 'playing';
    renderQuiz();
    window.scrollTo({ top: 0, behavior: 'auto' });
    focusQuizInputIfNeeded();
  }

  function renderQuizResults() {
    const session = state.quiz.session;
    if (!session) {
      state.quiz.phase = 'setup';
      renderQuizSetup();
      return;
    }
    const total = session.questions.length;
    const correct = session.questions.filter(function (q) { return q.result === 'correct'; }).length;
    const wrongQuestions = session.questions.filter(function (q) { return q.result === 'wrong'; });
    const percent = total ? Math.round((correct / total) * 100) : 0;
    let message = '这一组有点生。先看错题，再测一次。';
    if (percent === 100) message = '全对，这一组词你已经拿下了。';
    else if (percent >= 85) message = '很稳。把错的词再看一眼，就差不多了。';
    else if (percent >= 70) message = '大部分都认识，剩下的交给错题。';
    else if (percent >= 50) message = '记住了一半，把错题的小鱼记忆再读一遍。';

    const wrongHTML = wrongQuestions.length
      ? '<section class="wrong-section">' +
          '<div class="wrong-section-head"><h2>这次没答对的 ' + wrongQuestions.length + ' 个词</h2><p>已经收进错题筛选</p></div>' +
          '<div class="wrong-list">' +
            wrongQuestions.map(function (q) {
              const word = BY_ID.get(q.id);
              let correctDisplay = '';
              if (q.type === 'en-zh') correctDisplay = esc(q.correctText);
              else if (q.type === 'zh-en') correctDisplay = wordHTML(q.correctText);
              else correctDisplay = wordHTML(word.word);
              return '<article class="wrong-item">' +
                '<div class="wrong-item-head">' +
                  '<span class="wrong-item-word">' + wordHTML(word.word) + '</span>' +
                  '<span class="wrong-item-meta">第 ' + word.page + ' 页 · 考频 ' + word.freq + '</span>' +
                '</div>' +
                '<p class="wrong-item-answer">你的答案：' + (q.userText ? esc(q.userText) : '未作答') + '　正确答案：<strong>' + correctDisplay + '</strong></p>' +
                '<div class="wrong-item-detail"><span><b>词义</b>' + esc(word.meaning) + '</span><span><b>小鱼记忆</b>' + esc(word.mnemonic) + '</span></div>' +
              '</article>';
            }).join('') +
          '</div>' +
        '</section>'
      : '<div class="perfect-note"><span class="perfect-mark" aria-hidden="true">✓</span><span><strong>没有错题。</strong> 这组词都答对了，可以直接再来一组，或者换个题型试试拼写。</span></div>';

    const actionsHTML =
      '<div class="result-actions">' +
        (wrongQuestions.length ? '<button class="btn btn-primary btn-lg" type="button" data-action="quiz-wrong-retry">错题再练（' + wrongQuestions.length + ' 题）</button>' : '') +
        '<button class="btn ' + (wrongQuestions.length ? 'btn-secondary' : 'btn-primary') + ' btn-lg" type="button" data-action="quiz-retry">再测一组</button>' +
        '<button class="text-button" type="button" data-action="quiz-back-setup">调整设置</button>' +
      '</div>';

    els.quizRoot.innerHTML =
      '<div class="quiz-shell">' +
        '<h1 class="sr-only">出题结果</h1>' +
        '<section class="panel result-card">' +
          '<div class="result-top">' +
            '<div class="score-ring" style="--p:' + percent + '" role="img" aria-label="正确率 ' + percent + '%"><div class="score-center"><strong>' + correct + '</strong><span>/ ' + total + ' 答对</span></div></div>' +
            '<div class="result-copy">' +
              '<h2 class="result-title">' + (wrongQuestions.length ? '这轮结束了。' : '这轮全对。') + '</h2>' +
              '<p class="result-lede">' + message + ' 这组共 ' + total + ' 题，答对 ' + correct + ' 题，正确率 ' + percent + '%。</p>' +
              '<ul class="result-metrics">' +
                '<li class="result-metric correct"><strong>' + correct + '</strong><span>答对</span></li>' +
                '<li class="result-metric wrong"><strong>' + (total - correct) + '</strong><span>答错</span></li>' +
                '<li class="result-metric"><strong>' + percent + '%</strong><span>正确率</span></li>' +
              '</ul>' +
            '</div>' +
          '</div>' +
          wrongHTML +
          actionsHTML +
        '</section>' +
      '</div>';
  }

  function renderQuiz() {
    if (state.quiz.phase === 'playing') renderQuizPlaying();
    else if (state.quiz.phase === 'results') renderQuizResults();
    else renderQuizSetup();
  }

  /* ----------------------------------------------------------------------
     Navigation and event handling
     ---------------------------------------------------------------------- */

  function showView(view, options) {
    const opts = options || {};
    if (['study', 'library', 'quiz'].indexOf(view) === -1) return;
    state.view = view;
    Array.prototype.forEach.call(document.querySelectorAll('[data-view-panel]'), function (panel) {
      panel.hidden = panel.dataset.viewPanel !== view;
    });
    Array.prototype.forEach.call(document.querySelectorAll('.tab, .mobile-tab'), function (tab) {
      const active = tab.dataset.view === view;
      tab.classList.toggle('is-active', active);
      if (active) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    });
    if (view === 'study') renderStudy();
    else if (view === 'library') renderLibrary();
    else renderQuiz();
    if (opts.scroll !== false) window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function setQuizType(type) {
    if (!TYPE_META[type]) return;
    state.quiz.setup.type = type;
    renderQuiz();
    focusElement('[data-action="quiz-type"][data-type="' + type + '"]');
  }

  function setQuizCount(count) {
    state.quiz.setup.count = count;
    renderQuiz();
    focusElement('[data-action="quiz-count"][data-count="' + count + '"]');
  }

  function focusElement(selector) {
    window.requestAnimationFrame(function () {
      const el = document.querySelector(selector);
      if (el) el.focus({ preventScroll: true });
    });
  }

  function handleClick(event) {
    const trigger = event.target.closest('[data-action]');
    if (!trigger) return;
    const action = trigger.dataset.action;

    switch (action) {
      case 'show-view':
        showView(trigger.dataset.view);
        break;
      case 'study-filter':
        state.study.filter = trigger.dataset.filter || 'all';
        buildStudyQueue();
        renderStudy();
        break;
      case 'reveal-word':
        revealCurrentWord();
        break;
      case 'rate-word':
        rateCurrentWord(trigger.dataset.status);
        break;
      case 'study-prev':
        moveStudy(-1);
        break;
      case 'study-next':
        moveStudy(1);
        break;
      case 'study-restart':
        if (state.study.queue.length) {
          state.study.index = 0;
          state.study.revealed = false;
          state.study.completed = false;
          renderStudy();
        }
        break;
      case 'study-refilter':
        buildStudyQueue();
        renderStudy();
        break;
      case 'study-reset-filters':
        resetStudyFilters(false);
        break;
      case 'go-quiz':
        showView('quiz');
        break;
      case 'open-install-guide':
        if (els.installDialog && typeof els.installDialog.showModal === 'function') {
          els.installDialog.showModal();
        } else if (els.installDialog) {
          window.alert('请点 Safari 底部的分享按钮，然后选择「添加到主屏幕」。');
        }
        break;
      case 'close-install-guide':
        if (els.installDialog && els.installDialog.open) els.installDialog.close();
        break;
      case 'reset-progress':
        confirmResetProgress();
        break;
      case 'open-word':
        openWordInStudy(trigger.dataset.id);
        break;
      case 'library-reset':
        resetLibraryFilters();
        break;
      case 'quiz-type':
        setQuizType(trigger.dataset.type);
        break;
      case 'quiz-count':
        setQuizCount(Number(trigger.dataset.count));
        break;
      case 'start-quiz':
        startQuizFromSetup();
        break;
      case 'answer-option':
        answerOption(Number(trigger.dataset.index));
        break;
      case 'quiz-skip':
        answerSpelling(true);
        break;
      case 'quiz-next':
        nextQuizQuestion();
        break;
      case 'quiz-exit':
        if (window.confirm('退出这组题？已经答过的题会保留学习记录，但这组剩下的题目不会保存。')) {
          state.quiz.phase = 'setup';
          state.quiz.session = null;
          renderQuiz();
          window.scrollTo({ top: 0, behavior: 'auto' });
        }
        break;
      case 'quiz-wrong-retry':
        retryQuizWithWrong();
        break;
      case 'quiz-retry':
        startQuizFromSetup();
        break;
      case 'quiz-back-setup':
        state.quiz.phase = 'setup';
        state.quiz.session = null;
        renderQuiz();
        window.scrollTo({ top: 0, behavior: 'auto' });
        break;
      default:
        break;
    }
  }

  function handleChange(event) {
    const trigger = event.target.closest('[data-change]');
    if (!trigger) return;
    const change = trigger.dataset.change;

    switch (change) {
      case 'study-page':
        state.study.page = trigger.value === 'all' ? 'all' : Number(trigger.value);
        buildStudyQueue();
        renderStudy();
        break;
      case 'library-status':
        state.library.status = trigger.value;
        renderLibraryResults();
        break;
      case 'library-page':
        state.library.page = trigger.value === 'all' ? 'all' : Number(trigger.value);
        renderLibraryResults();
        break;
      case 'library-wrong':
        state.library.wrongOnly = trigger.checked;
        renderLibraryResults();
        break;
      case 'quiz-scope':
        state.quiz.setup.scope = trigger.value;
        if (trigger.value === 'page' && !state.quiz.setup.page) state.quiz.setup.page = 1;
        renderQuiz();
        break;
      case 'quiz-page':
        state.quiz.setup.page = trigger.value === 'all' ? 1 : Number(trigger.value);
        renderQuiz();
        break;
      default:
        break;
    }
  }

  function handleSubmit(event) {
    const form = event.target.closest('form[data-form="spelling"]');
    if (!form) return;
    event.preventDefault();
    answerSpelling(false);
  }

  function handleKeydown(event) {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    if (els.installDialog && els.installDialog.open) return;
    const target = event.target;
    const tag = target && target.tagName ? target.tagName : '';
    const isTextEntry = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (target && target.isContentEditable);
    const isButtonLike = tag === 'BUTTON' || tag === 'A';
    if (isTextEntry) return;

    if (state.view === 'study') {
      if (!state.study.queue.length || state.study.completed) return;
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        moveStudy(-1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        moveStudy(1);
      } else if (event.key === ' ') {
        if (event.repeat) return;
        if (!isButtonLike && !state.study.revealed) {
          event.preventDefault();
          revealCurrentWord();
        }
      } else if (event.key === '1' || event.key === '2' || event.key === '3') {
        if (state.study.revealed) {
          const status = event.key === '1' ? 'unknown' : event.key === '2' ? 'fuzzy' : 'known';
          event.preventDefault();
          rateCurrentWord(status);
        }
      }
      return;
    }

    if (state.view === 'quiz' && state.quiz.phase === 'playing') {
      const q = currentQuestion();
      if (!q) return;
      if (!q.answered && q.type !== 'spelling' && ['1', '2', '3', '4'].indexOf(event.key) !== -1) {
        event.preventDefault();
        answerOption(Number(event.key) - 1);
        return;
      }
      if (event.key === 'Enter' && q.answered && !isButtonLike) {
        event.preventDefault();
        nextQuizQuestion();
      }
    }
  }

  function handleLibraryInput() {
    state.library.query = els.librarySearch.value;
    window.clearTimeout(librarySearchTimer);
    librarySearchTimer = window.setTimeout(function () {
      if (state.view === 'library') renderLibraryResults();
    }, 80);
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    const local = window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname === '[::1]';
    if (window.location.protocol !== 'https:' && !local) return;

    const register = function () {
      navigator.serviceWorker.register('./sw.js').catch(function () {
        // Offline caching is a progressive enhancement; the app still runs without it.
      });
    };

    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register);
  }

  function setupIOSInstallGuide() {
    const ua = window.navigator.userAgent || '';
    const isIOS = /iPad|iPhone|iPod/.test(ua) ||
      (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
    const standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      window.navigator.standalone === true;
    const webPage = window.location.protocol === 'https:' || window.location.protocol === 'http:';

    if (standalone) document.documentElement.classList.add('is-standalone');
    if (!isIOS || standalone || !webPage || !els.installButton) return;
    els.installButton.hidden = false;
  }

  /* ----------------------------------------------------------------------
     Bootstrap
     ---------------------------------------------------------------------- */

  const els = {
    toast: document.getElementById('toast'),
    studyPageSelect: document.getElementById('studyPageSelect'),
    studyPosition: document.getElementById('studyPosition'),
    studyStage: document.getElementById('studyStage'),
    progressPanel: document.getElementById('progressPanel'),
    heroMastered: document.getElementById('heroMastered'),
    heroTotal: document.getElementById('heroTotal'),
    heroMasteredBar: document.getElementById('heroMasteredBar'),
    heroProgressTrack: document.getElementById('heroProgressTrack'),
    heroWrong: document.getElementById('heroWrong'),
    heroAccuracy: document.getElementById('heroAccuracy'),
    heroAttempts: document.getElementById('heroAttempts'),
    librarySearch: document.getElementById('librarySearch'),
    libraryStatusSelect: document.getElementById('libraryStatusSelect'),
    libraryPageSelect: document.getElementById('libraryPageSelect'),
    libraryWrongOnly: document.getElementById('libraryWrongOnly'),
    libraryCount: document.getElementById('libraryCount'),
    libraryResults: document.getElementById('libraryResults'),
    quizRoot: document.getElementById('quizRoot'),
    installButton: document.getElementById('iosInstallButton'),
    installDialog: document.getElementById('installDialog')
  };

  const state = {
    view: 'study',
    records: {},
    study: {
      filter: 'all',
      page: 'all',
      queue: [],
      index: 0,
      revealed: false,
      completed: false
    },
    library: {
      query: '',
      status: 'all',
      page: 'all',
      wrongOnly: false
    },
    quiz: {
      phase: 'setup',
      setup: {
        type: 'en-zh',
        scope: 'all',
        page: 1,
        count: 20
      },
      session: null
    }
  };

  let toastTimer = null;
  let librarySearchTimer = null;

  testStorage();
  loadRecords();

  document.querySelectorAll('.js-count').forEach(function (el) { el.textContent = String(TOTAL); });
  els.heroTotal.textContent = String(TOTAL);
  const heroCount = document.getElementById('heroCount');
  if (heroCount) heroCount.textContent = String(TOTAL);
  const sourceNote = document.getElementById('sourceNote');
  if (sourceNote) sourceNote.textContent = '原 PDF ' + PAGE_COUNT + ' 页 · ' + TOTAL + ' 词';
  document.querySelectorAll('.brand-title strong').forEach(function (el) { el.textContent = String(TOTAL); });
  const brand = document.querySelector('.brand');
  if (brand) brand.setAttribute('aria-label', '小鱼 ' + TOTAL + '，回到背诵');

  els.studyPageSelect.innerHTML = pageOptionsHTML('all');
  initLibrarySelects();
  buildStudyQueue();
  renderStudy();
  showView('study', { scroll: false });
  if (!storageAvailable) {
    showToast('当前浏览器没有开放本地存储，刷新页面后学习记录会丢失。', 3600);
  }

  document.addEventListener('click', handleClick);
  document.addEventListener('change', handleChange);
  document.addEventListener('submit', handleSubmit);
  document.addEventListener('keydown', handleKeydown);
  els.librarySearch.addEventListener('input', handleLibraryInput);

  if (els.installDialog) {
    els.installDialog.addEventListener('click', function (event) {
      if (event.target === els.installDialog) els.installDialog.close();
    });
  }

  setupIOSInstallGuide();
  registerServiceWorker();

  // Expose a few inspection helpers to make local debugging and verification easier.
  window.Gaokao688 = {
    words: WORDS,
    stats: getStats,
    acceptedSpellings: acceptedSpellings,
    state: state
  };
})();
