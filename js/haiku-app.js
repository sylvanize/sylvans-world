/* ============================================================
   haiku-app.js —— sylvan's 本子（俳句 / 备忘录 / 心情，单页）
   草稿 + 手动发布：
   - 点「完成」只存本地草稿（localStorage），不公开，断网也能写
   - 每条草稿有「发布」按钮，点了才推这一条到 Supabase（需登录）
   - 已发布内容来自 Supabase；编辑已发布内容会生成待发布草稿，再发布才更新
   - 单一标签体系（arcTags）；列表 / 搜索 / 编辑 / 删除 / 图片
   ============================================================ */
(function () {
  'use strict';

  /* ============ 已发布数据（云端）+ 草稿（本地）============ */
  var haikus = [], notes = [], moods = [];           // 已发布
  var DRAFTS_KEY = 'sylvan_drafts';
  var drafts = loadDrafts();                          // {haiku,note,mood}
  var cloudName = localStorage.getItem('sylvan_cloud') || '';
  var preset = localStorage.getItem('sylvan_preset') || '';

  var $ = function (id) { return document.getElementById(id); };

  function pubArr(k) { return k === 'haiku' ? haikus : k === 'note' ? notes : moods; }
  function loadDrafts() {
    var empty = { haiku: [], note: [], mood: [] };
    try {
      var d = JSON.parse(localStorage.getItem(DRAFTS_KEY));
      if (d && d.haiku && d.note && d.mood) return d;
    } catch (e) {}
    return empty;
  }
  function saveDrafts() { localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts)); }
  function removeDraft(k, id) {
    var key = String(id);
    drafts[k] = drafts[k].filter(function (x) { return String(x.id) !== key; });
    saveDrafts();
  }

  // 在草稿里找，找不到再去已发布里找；返回 {rec, draft}
  function findRecord(k, id) {
    var key = String(id);
    for (var i = 0; i < drafts[k].length; i++)
      if (String(drafts[k][i].id) === key) return { rec: drafts[k][i], draft: true };
    var a = pubArr(k);
    for (i = 0; i < a.length; i++)
      if (String(a[i].id) === key) return { rec: a[i], draft: false };
    return null;
  }
  function findPublished(k, supaId) {
    var key = String(supaId), a = pubArr(k);
    for (var i = 0; i < a.length; i++) if (String(a[i]._supaId) === key) return a[i];
    return null;
  }

  /* ============ 文本工具 ============ */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function today() {
    var d = new Date();
    return d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') +
      '.' + String(d.getDate()).padStart(2, '0');
  }
  function todayAt(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') +
      '.' + String(d.getDate()).padStart(2, '0');
  }
  function dotDate(dot) {
    var p = (dot || '').split('.');
    if (p.length !== 3) return { iso: '', cn: '' };
    return { iso: p[0] + '-' + p[1] + '-' + p[2],
      cn: p[0] + '年' + parseInt(p[1], 10) + '月' + parseInt(p[2], 10) + '日' };
  }
  function isoToDot(iso) { return (iso || '').replace(/-/g, '.'); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('show'); }, 2000);
  }

  /* ============ 心情文案 ============ */
  var MOOD_TEXT = { happy: 'good', sad: '这都是傻瓜的血脉使然呀！' };
  var MOOD_LABEL = { happy: '开心', sad: '悲伤' };

  var POWER_QUOTES = [
    '你必须在废墟中一次又一次的重建你的人生',
    '困难越是重重，你就越不要去期盼另一种生活',
    '唯有抓住表达，学会承受',
    '不接受很多事情，但我不接受不能改变任何事情',
    '你是存在着的，即使是推着石头的西西弗斯，你至少存在着',
    '无需再问，即便生活中的痛苦和快乐都将周而复始，我也还想要它无数次',
    '无数次我都觉得自己要完蛋了，但其实生活没有那么容易就完蛋',
    '如果只是一直使用而不思考和创造，则永远不可能成为创造者。创造，什么时候开始都不算晚',
    '怀揣着悲伤热忱的活着',
    '学会无所求，学会接受一切，要成长',
    '不要带着恐惧走向未来',
    '我又更自由了点',
    '生活蹂躏我可是我是一只狸猫我只会喊救命',
    '我是流水，是任植被生长的山坡，是携带万千生物吹拂的微风',
    '不要过分执着回忆想象中的幸福，你要看见你经历着的苦难',
    '既然不能换一种活法，不如换一种想法',
    '凡事别把后果想太严重',
    '别把自己想得太重要，学会接受有人离开',
    '我的思想是我最宝贵的财富，思想不会消失',
    '步履不停'
  ];
  var HAPPY_QUOTES = [
    '这个世界在慢慢变好，真好',
    '日子充实幸福得无时间抬笔记录，梦一般美好',
    '看到阳光洒满大地',
    '思考以及摄取知识真的是能让人走出不好情绪的好方法',
    '我合上眼睛，世界倒地死去。我抬起眼帘，一切重获新生',
    '我是流水，是任植被生长的山坡，是携带万千生物吹拂的微风',
    '我的世界五彩斑斓',
    '广州的夏天，蝉也开始叫了',
    '为什么不能全世界都想跟我聊天',
    '我好像在慢慢向自己期待的生活迈步',
    '每日，琐事如过堂风般穿透我',
    '有朋友真好',
    '我可以的我可以的我可以的，我一定可以的',
    '走出了一段痛苦的时段',
    '阳光又不能被刮动',
    '每天都能开心一点',
    '秋天的空气带着凉意，被风吹拂时，世界是新鲜的'
  ];

  /* ============ 归档自动归类（唯一标签体系）============ */
  var ARC_SOLO = ['日记', '随笔', '回忆', '碎片'];
  var ARC_THEMES = ['做自己', '身体', '他人', '活着'];

  function arcHas(t, kws) { return kws.some(function (k) { return t.indexOf(k) !== -1; }); }
  function arcTheme(t) {
    if (arcHas(t, ['焦虑','情绪','失眠','哭','紧张','疲惫','累','心情','难过','害怕','恐惧','不安','疼','烦躁','烦','郁','痛苦','压力','迷茫','无助','悲伤','毛病','矛盾','后悔','恨','睡','梦','控制','裸奔','燥','抑郁','反复','发泄','身体','心跳','不愉快','想法'])) return '身体';
    if (arcHas(t, ['朋友','她','关系','喜欢','社交','别人','妈妈','爸爸','爱','想念','他人','相处','对方','好友','同学','聊','姐','跟','欢','相','话','喜','尊','猜','主体性','两人'])) return '他人';
    if (arcHas(t, ['活着','生活','人生','改变','存在','世界','重建','时光','死亡','生命','未来','日子','春天','热爱','声','期','物','苦','慢','世','着','义','废墟'])) return '活着';
    return '做自己';
  }
  function arcDrawer(t, th) {
    if (th === '身体') return '身体的感觉';
    if (th === '他人') return '和人有关的';
    if (arcHas(t, ['不要','别','应当','必须','要学会','不能','应该','告诉自己','加油','要做','得学','要成为'])) return '跟自己说的';
    return '还在想的事';
  }
  function arcAuto(t) {
    if (arcHas(t, ['去年','前年','前几年','记得','小时候','那年','曾经','回忆','记忆','从前','儿时'])) return ['回忆'];
    var zh = (t.match(/[一-鿿]/g) || []).length;
    var en = (t.match(/[a-zA-Z]/g) || []).length;
    var repeated = /(.)\1\1/.test(t);
    if (t.length < 14 || (repeated && t.length < 40) || (en > zh && t.length < 45)) return ['碎片'];
    if (arcHas(t, ['?','？','为什么','是不是','应当','如何','该不该','能不能','要不要','我是否','思考'])) {
      var th = arcTheme(t);
      return [th, arcDrawer(t, th)];
    }
    if (arcHas(t, ['星球','毛线','意象','混沌','氧气','翅膀','季节','风','光','海','歌','诗'])) return ['随笔'];
    return ['日记'];
  }

  /* ============ Tab 切换 ============ */
  var currentTab = 'haiku';
  var RECENT_N = 3;
  var expanded = { haiku: false, note: false };
  function switchTab(tab) {
    currentTab = tab;
    $('tabHaiku').classList.toggle('on', tab === 'haiku');
    $('tabNote').classList.toggle('on', tab === 'note');
    $('tabMood').classList.toggle('on', tab === 'mood');
    $('panel-haiku').hidden = tab !== 'haiku';
    $('panel-note').hidden = tab !== 'note';
    $('panel-mood').hidden = tab !== 'mood';
    $('fab').style.display = tab === 'mood' ? 'none' : 'flex';
    $('search').style.display = tab === 'mood' ? 'none' : 'block';
    $('search').value = '';
    renderCurrent();
  }
  $('tabHaiku').addEventListener('click', function () { switchTab('haiku'); });
  $('tabNote').addEventListener('click', function () { switchTab('note'); });
  $('tabMood').addEventListener('click', function () { switchTab('mood'); });
  $('search').addEventListener('input', renderCurrent);

  function renderCurrent() {
    if (currentTab === 'haiku') renderHaikuList();
    else if (currentTab === 'note') renderNoteList();
    else renderMood();
  }

  /* ============ 卡片底部：草稿给状态+发布，已发布给日期 ============ */
  function cardFooter(rec, isDraft) {
    if (isDraft) {
      return '<div class="meta"><span class="status">' +
        (rec._supaId ? '待发布' : '未发布') + '</span>' +
        '<button type="button" class="pub-btn" data-pub="' + esc(rec.id) + '">发布</button></div>';
    }
    return '<div class="meta"><span>' + esc(rec.date || '') + '</span></div>';
  }

  /* ============ 俳句列表 ============ */
  function haikuCard(h, isDraft) {
    var lines = h.lines || [];
    var el = document.createElement('div');
    el.className = 'card raised qq-post' + (isDraft ? ' draft' : '');
    el.dataset.id = h.id;
    el.innerHTML =
      '<button type="button" class="qq-avatar" data-avatar-open aria-label="更换头像"></button>' +
      '<div class="qq-main">' +
        '<div class="card-in sunken-white">' +
        (lines[0] ? '<div class="ct">' + esc(lines[0]) + '</div>' : '') +
        '<div class="cb">' + esc(lines.join('\n')) + '</div></div>' +
        cardFooter(h, isDraft) +
      '</div>';
    return el;
  }
  function renderHaikuList() {
    var q = ($('search').value || '').trim().toLowerCase();
    var list = $('panel-haiku');
    var d = drafts.haiku.filter(function (h) {
      return !q || (h.lines || []).join(' ').toLowerCase().indexOf(q) >= 0;
    });
    var p = haikus.filter(function (h) {
      return !q || (h.lines || []).join(' ').toLowerCase().indexOf(q) >= 0;
    });
    $('count').textContent = (drafts.haiku.length + haikus.length) + ' 首';

    if (!d.length && !p.length) {
      list.innerHTML = '<div class="empty">' +
        ((drafts.haiku.length + haikus.length) ? '没有匹配的结果' : '还没有俳句，点右下角 ＋ 写一首') + '</div>';
      return;
    }
    list.innerHTML = '';
    d.forEach(function (h) { list.appendChild(haikuCard(h, true)); });
    var pubShown = (q || expanded.haiku) ? p : p.slice(0, RECENT_N);
    pubShown.forEach(function (h) { list.appendChild(haikuCard(h, false)); });
    bindCardClicks(list, 'haiku');
    bindPubButtons(list, 'haiku');
    if (!q && !expanded.haiku && p.length > RECENT_N) appendMore(list, 'haiku', p.length);
  }

  /* ============ 备忘录列表 ============ */
  function noteCard(n, isDraft) {
    var thumbs = '';
    if (n.images && n.images.length) {
      thumbs = '<div class="thumbs">' + n.images.slice(0, 3).map(function (im) {
        return '<img src="' + esc(im) + '">';
      }).join('') + '</div>';
    }
    var el = document.createElement('div');
    el.className = 'card raised qq-post' + (isDraft ? ' draft' : '');
    el.dataset.id = n.id;
    el.innerHTML =
      '<button type="button" class="qq-avatar" data-avatar-open aria-label="更换头像"></button>' +
      '<div class="qq-main">' +
        '<div class="card-in sunken-white">' +
        (n.title ? '<div class="ct">' + esc(n.title) + '</div>' : '') +
        (n.body ? '<div class="cb">' + esc(n.body) + '</div>' : '') +
        thumbs + '</div>' + cardFooter(n, isDraft) +
      '</div>';
    return el;
  }
  function renderNoteList() {
    var q = ($('search').value || '').trim().toLowerCase();
    var list = $('panel-note');
    var d = drafts.note.filter(function (n) {
      return !q || ((n.title || '') + ' ' + (n.body || '')).toLowerCase().indexOf(q) >= 0;
    });
    var p = notes.filter(function (n) {
      return !q || ((n.title || '') + ' ' + (n.body || '')).toLowerCase().indexOf(q) >= 0;
    });
    $('count').textContent = (drafts.note.length + notes.length) + ' 条';

    if (!d.length && !p.length) {
      list.innerHTML = '<div class="empty">' +
        ((drafts.note.length + notes.length) ? '没有匹配的结果' : '还没有日记，点右下角 ＋ 开始记录') + '</div>';
      return;
    }
    list.innerHTML = '';
    d.forEach(function (n) { list.appendChild(noteCard(n, true)); });
    var pubShown = (q || expanded.note) ? p : p.slice(0, RECENT_N);
    pubShown.forEach(function (n) { list.appendChild(noteCard(n, false)); });
    bindCardClicks(list, 'note');
    bindPubButtons(list, 'note');
    if (!q && !expanded.note && p.length > RECENT_N) appendMore(list, 'note', p.length);
  }

  function appendMore(list, kind, total) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'more-btn';
    b.textContent = '查看全部 ' + total + ' 条';
    b.addEventListener('click', function () {
      expanded[kind] = true;
      renderCurrent();
    });
    list.appendChild(b);
  }

  function bindCardClicks(list, kind) {
    list.querySelectorAll('.card').forEach(function (c) {
      c.addEventListener('click', function (ev) {
        if (ev.target.closest('.pub-btn')) return;
        if (ev.target.closest('[data-avatar-open]')) return;
        var found = findRecord(kind, c.dataset.id);
        if (!found) return;
        if (kind === 'haiku') openHaikuEditor(found.rec, found.draft);
        else openNoteEditor(found.rec, found.draft);
      });
    });
  }
  function bindPubButtons(list, kind) {
    list.querySelectorAll('.pub-btn').forEach(function (b) {
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var found = findRecord(kind, b.dataset.pub);
        if (found) publish(kind, found.rec);
      });
    });
  }

  /* ============ 心情页 ============ */
  function moodCard(m, isDraft) {
    var el = document.createElement('div');
    el.className = 'card mood-card qq-post' + (isDraft ? ' draft' : '');
    el.dataset.id = m.id;
    el.innerHTML =
      '<button type="button" class="qq-avatar" data-avatar-open aria-label="更换头像"></button>' +
      '<div class="qq-main">' +
        '<div class="face ' + esc(m.type) + '">' + MOOD_LABEL[m.type] + '</div>' +
        '<div class="mood-line">' +
        (m.note ? '<div class="mn">' + esc(m.note) + '</div>' : '') +
        '<div class="mt2">' + esc(m.text) + '</div></div>' +
        '<div class="mood-actions">' +
        (isDraft ? '<button type="button" class="pub-btn" data-pub="' + esc(m.id) + '">发布</button>' : '') +
        '<button type="button" class="mood-del" data-del="' + esc(m.id) + '">删除</button></div>' +
      '</div>';
    return el;
  }

  function renderMood() {
    var now = $('moodNow');
    if (moods.length) {
      now.textContent = moods[0].note || moods[0].text;
      now.classList.remove('empty');
    } else {
      now.textContent = '此刻，什么都没有';
      now.classList.add('empty');
    }

    var weekStart = todayAt(Date.now() - 6 * 86400000);
    var h = 0, s = 0;
    moods.forEach(function (m) {
      if ((m.date || '') >= weekStart) { if (m.type === 'happy') h++; else s++; }
    });
    $('moodStat').textContent = moods.length ? '这周 开心 ×' + h + ' · 悲伤 ×' + s : '';

    var wrap = $('moodGroups');
    wrap.innerHTML = '';

    // 草稿先放最上面
    if (drafts.mood.length) {
      var dt = document.createElement('div');
      dt.className = 'mood-group-title';
      dt.textContent = '草稿';
      wrap.appendChild(dt);
      drafts.mood.forEach(function (m) { wrap.appendChild(moodCard(m, true)); });
    }

    var todayS = todayAt(Date.now());
    var yesterdayS = todayAt(Date.now() - 86400000);
    var groups = [
      { label: '今天', items: [] },
      { label: '昨天', items: [] },
      { label: '更早', items: [] }
    ];
    moods.forEach(function (m) {
      if (m.date === todayS) groups[0].items.push(m);
      else if (m.date === yesterdayS) groups[1].items.push(m);
      else groups[2].items.push(m);
    });
    groups.forEach(function (g) {
      if (!g.items.length) return;
      var title = document.createElement('div');
      title.className = 'mood-group-title';
      title.textContent = g.label;
      wrap.appendChild(title);
      g.items.forEach(function (m) { wrap.appendChild(moodCard(m, false)); });
    });

    wrap.querySelectorAll('.mood-card').forEach(function (c) {
      c.addEventListener('click', function (ev) {
        if (ev.target.closest('button')) return;
        var found = findRecord('mood', c.dataset.id);
        if (found) openMoodEditor(found.rec, found.draft);
      });
    });
    bindPubButtons(wrap, 'mood');
    wrap.querySelectorAll('.mood-del').forEach(function (b) {
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var found = findRecord('mood', b.dataset.del);
        if (!found) return;
        if (!window.confirm('确定删除这条心情吗？')) return;
        doDelete('mood', found);
      });
    });

    /* 狸猫彩蛋：累计每 7 次悲伤召唤一只（按已发布算）*/
    var sadCount = 0;
    moods.forEach(function (m) { if (m.type === 'sad') sadCount++; });
    var tanukis = Math.floor(sadCount / 7);
    var zone = $('tanukiZone');
    if (tanukis > 0) {
      $('tanukiFace').textContent = '🦝'.repeat(Math.min(tanukis, 5));
      $('tanukiLine').textContent = '狸猫 ×' + tanukis + '——集齐七个不开心，它就来陪你';
      var left = 7 - (sadCount % 7);
      $('tanukiSub').textContent = left < 7 ? '还差 ' + left + ' 个不开心，召唤下一只' : '';
      zone.hidden = false;
    } else {
      zone.hidden = true;
    }
  }

  /* ============ 云端行 -> 已发布记录 ============ */
  function rowToHaiku(r) {
    return { id: r.id, _supaId: r.id, lines: (r.text || '').split('\n'),
      date: isoToDot(r.date), published: true };
  }
  function rowToNote(r) {
    var parts = (r.text || '').split('\n');
    var title = parts.shift() || '';
    var body = parts.join('\n');
    return { id: r.id, _supaId: r.id, title: title, body: body,
      images: r.images || [], arcTags: r.tags || ['日记'],
      date: isoToDot(r.date), published: true };
  }
  function rowToMood(r) {
    var type = (r.tags || []).indexOf('悲伤') !== -1 ? 'sad' : 'happy';
    var marker = MOOD_TEXT[type], full = r.text || '';
    var note = '', body = full, idx = full.indexOf(marker);
    if (idx > 0) { note = full.slice(0, idx).replace(/\s+$/, ''); body = full.slice(idx); }
    return { id: r.id, _supaId: r.id, type: type, text: body, note: note,
      date: isoToDot(r.date), time: r.time || '', published: true };
  }

  /* ============ 从云端拉已发布并归类（草稿不动）============ */
  function loadAll() {
    return window.SUPA.load().then(function (rows) {
      haikus = []; notes = []; moods = [];
      (rows || []).forEach(function (r) {
        if (r.source === '心情') moods.push(rowToMood(r));
        else if ((r.tags || []).indexOf('俳句') !== -1) haikus.push(rowToHaiku(r));
        else notes.push(rowToNote(r));
      });
    });
  }

  /* ============ 心情：快速按钮 -> 直接存草稿 ============ */
  function addMood(type) {
    var now = new Date();
    var extra = type === 'sad' ? pick(POWER_QUOTES) : pick(HAPPY_QUOTES);
    var m = {
      id: uid(), _supaId: null, published: false, type: type,
      text: MOOD_TEXT[type] + '\n\n—— ' + extra, note: '',
      date: todayAt(now),
      time: String(now.getHours()).padStart(2, '0') + ':' +
        String(now.getMinutes()).padStart(2, '0')
    };
    drafts.mood.unshift(m);
    saveDrafts();
    renderMood();
    toast('已存草稿');
  }
  $('moodHappy').addEventListener('click', function () { addMood('happy'); });
  $('moodSad').addEventListener('click', function () { addMood('sad'); });

  function openMoodEditor(m) {
    editingKind = 'mood';
    editingId = m.id;
    $('moodEditType').textContent = MOOD_LABEL[m.type];
    $('moodEditText').textContent = m.text;
    $('moodNote').value = m.note || '';
    $('editDel').style.visibility = 'visible';
    showGroup('mood');
    $('editor').classList.add('open');
    setTimeout(function () { $('moodNote').focus(); }, 300);
  }

  /* ============ 编辑器 ============ */
  var editingKind = null, editingId = null;
  var pendingImages = [];
  var arcAutoMode = true, arcManual = null;

  function editorText() { return $('mTitle').value + '\n' + $('mBody').value; }
  function currentArcTags() {
    if (arcAutoMode) return arcAuto(editorText());
    return arcManual || ['日记'];
  }
  function renderArcPicker() {
    var tags = currentArcTags();
    $('tagSuggest').textContent = tags.length === 1 ? tags[0] : ('思考 · ' + tags.join(' · '));
    $('autoBtn').classList.toggle('on', arcAutoMode);
    var box = $('mTags');
    box.innerHTML = '';
    function grp(label) {
      var l = document.createElement('div');
      l.className = 'grp-label';
      l.textContent = label;
      box.appendChild(l);
    }
    function chip(name, sel) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (sel ? ' sel' : '');
      b.textContent = name;
      b.onclick = function () {
        arcAutoMode = false;
        if (ARC_SOLO.indexOf(name) !== -1) arcManual = [name];
        else arcManual = [name, arcDrawer(editorText(), name)];
        renderArcPicker();
      };
      box.appendChild(b);
    }
    grp('日常');
    ARC_SOLO.forEach(function (n) { chip(n, tags.indexOf(n) !== -1); });
    grp('思考');
    ARC_THEMES.forEach(function (n) { chip(n, tags.indexOf(n) !== -1); });
  }

  function showGroup(kind) {
    $('group-haiku').hidden = kind !== 'haiku';
    $('group-note').hidden = kind !== 'note';
    $('group-mood').hidden = kind !== 'mood';
  }

  function openHaikuEditor(h) {
    editingKind = 'haiku';
    editingId = h.id;
    var lines = h.lines ? h.lines : ['', '', ''];
    $('l1').value = lines[0] || '';
    $('l2').value = lines[1] || '';
    $('l3').value = lines[2] || '';
    $('editDel').style.visibility = 'visible';
    showGroup('haiku');
    $('editor').classList.add('open');
    setTimeout(function () { $('l2').focus(); }, 300);
  }

  function openNoteEditor(n) {
    editingKind = 'note';
    editingId = n.id;
    pendingImages = n.images ? n.images.slice() : [];
    $('mTitle').value = n.title || '';
    $('mBody').value = n.body || '';
    if (n.arcTags && n.arcTags.length) { arcAutoMode = false; arcManual = n.arcTags.slice(); }
    else { arcAutoMode = true; arcManual = null; }
    renderArcPicker();
    $('editDel').style.visibility = 'visible';
    renderImgs();
    showGroup('note');
    $('editor').classList.add('open');
    setTimeout(function () { $('mBody').focus(); }, 300);
  }

  function closeEditor() {
    $('editor').classList.remove('open');
    editingKind = null;
    editingId = null;
  }
  $('cancelBtn').addEventListener('click', closeEditor);

  $('autoBtn').addEventListener('click', function () {
    arcAutoMode = true;
    renderArcPicker();
  });
  $('mTitle').addEventListener('input', function () { if (arcAutoMode) renderArcPicker(); });
  $('mBody').addEventListener('input', function () { if (arcAutoMode) renderArcPicker(); });

  /* ============ 保存：只写本地草稿，不联网 ============ */
  function saveDraft(kind, existing, data) {
    if (existing && existing.draft) {
      Object.assign(existing.rec, data);
    } else if (existing) {
      var copy = Object.assign({}, existing.rec, data, { published: false });
      drafts[kind].unshift(copy);
    } else {
      var rec = Object.assign({ id: uid(), _supaId: null, published: false }, data);
      drafts[kind].unshift(rec);
    }
    saveDrafts();
  }

  $('doneBtn').addEventListener('click', function () {
    var kind = editingKind, existing, data;

    if (kind === 'haiku') {
      var l1 = $('l1').value.trim(), l2 = $('l2').value.trim(), l3 = $('l3').value.trim();
      if (!l1 && !l2 && !l3) { toast('写点什么吧'); return; }
      var foundH = findRecord('haiku', editingId);
      saveDraft('haiku', foundH, { lines: [l1, l2, l3].filter(Boolean) });
    } else if (kind === 'note') {
      var title = $('mTitle').value.trim(), body = $('mBody').value.trim();
      if (!title && !body && !pendingImages.length) { toast('写点什么吧'); return; }
      var foundN = findRecord('note', editingId);
      saveDraft('note', foundN, {
        title: title, body: body,
        images: pendingImages.slice(), arcTags: currentArcTags()
      });
    } else if (kind === 'mood') {
      var foundM = findRecord('mood', editingId);
      if (!foundM) return;
      saveDraft('mood', foundM, { note: $('moodNote').value.trim() });
    } else {
      return;
    }

    closeEditor();
    renderCurrent();
    toast('已存草稿');
  });

  /* ============ 发布：只推这一条，需登录 ============ */
  var publishing = false, afterLogin = null;
  function buildEntry(kind, rec) {
    return kind === 'haiku' ? haikuEntry(rec)
      : kind === 'note' ? noteEntry(rec) : moodEntry(rec);
  }
  function publish(kind, rec) {
    if (publishing) return;
    if (!window.SUPA.auth.isLoggedIn()) {
      openLogin(function () { publish(kind, rec); });
      return;
    }
    publishing = true;
    var entry = buildEntry(kind, rec);
    // 已发布的编辑 -> 按 id 更新；全新草稿 -> 幂等插入
    var p = rec._supaId
      ? window.SUPA.update(rec._supaId, entry)
      : window.SUPA.upsertForNotebook(entry);

    p.then(function (rows) {
      if (rec._supaId) {
        var pub = findPublished(kind, rec._supaId);
        removeDraft(kind, rec.id);
        if (pub) Object.assign(pub, rec, { published: true });
      } else {
        var cid = (rows && rows[0] && rows[0].id) || rec.id;
        removeDraft(kind, rec.id);
        pubArr(kind).unshift(Object.assign({}, rec, {
          id: cid, _supaId: cid, published: true
        }));
      }
      publishing = false;
      renderCurrent();
      toast('已发布');
    }, function (err) {
      publishing = false;
      if (err && /NOT_LOGGED_IN|登录/.test(err.message)) openLogin(function () { publish(kind, rec); });
      else toast('没发出去，草稿还在，再试一次');
    });
  }

  /* ============ 删除：草稿只删本地，已发布走云端（需登录）============ */
  function doDelete(kind, found) {
    if (found.draft) {
      removeDraft(kind, found.rec.id);
      if (editingKind === kind) closeEditor();
      renderCurrent();
      toast('已删除');
      return;
    }
    if (!window.SUPA.auth.isLoggedIn()) {
      openLogin(function () { doDelete(kind, found); });
      return;
    }
    var rec = found.rec;
    window.SUPA.remove(rec._supaId).then(function () {
      var a = pubArr(kind);
      var key = String(rec._supaId);
      if (kind === 'haiku') haikus = haikus.filter(function (x) { return String(x._supaId) !== key; });
      else if (kind === 'note') notes = notes.filter(function (x) { return String(x._supaId) !== key; });
      else moods = moods.filter(function (x) { return String(x._supaId) !== key; });
      if (editingKind === kind) closeEditor();
      renderCurrent();
      toast('已删除');
    }, function (err) {
      if (err && /NOT_LOGGED_IN|登录/.test(err.message)) openLogin(function () { doDelete(kind, found); });
      else toast('没删掉，再试一次');
    });
  }

  $('editDel').addEventListener('click', function () {
    if (!editingKind || !editingId) return;
    if (!confirm('确定删除吗？')) return;
    var found = findRecord(editingKind, editingId);
    if (found) doDelete(editingKind, found);
  });

  $('fab').addEventListener('click', function () {
    // 新建：给一个临时空记录当载体，保存时才真正落草稿
    if (currentTab === 'haiku') openHaikuEditor({ id: uid(), lines: ['', '', ''] });
    else openNoteEditor({ id: uid(), title: '', body: '', images: [], arcTags: [] });
  });

  /* ============ 图片：压缩 1200px / JPEG 0.75，最多 2 张 ============ */
  $('fileInput').addEventListener('change', function () {
    var files = Array.prototype.slice.call($('fileInput').files || []);
    files.forEach(function (file) {
      if (pendingImages.length >= 2) { toast('最多 2 张图'); return; }
      var reader = new FileReader();
      reader.onload = function (e) {
        compressImage(e.target.result, function (dataUrl) {
          pendingImages.push(dataUrl);
          renderImgs();
        });
      };
      reader.readAsDataURL(file);
    });
    $('fileInput').value = '';
  });

  function compressImage(dataUrl, cb) {
    var img = new Image();
    img.onload = function () {
      var MAX = 1200, w = img.width, h = img.height;
      if (w > MAX || h > MAX) {
        var r = Math.min(MAX / w, MAX / h);
        w = Math.round(w * r); h = Math.round(h * r);
      }
      var cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      cv.getContext('2d').drawImage(img, 0, 0, w, h);
      cb(cv.toDataURL('image/jpeg', 0.75));
    };
    img.onerror = function () { cb(dataUrl); };
    img.src = dataUrl;
  }

  function renderImgs() {
    var box = $('mImgs');
    box.innerHTML = '';
    pendingImages.forEach(function (d, i) {
      var w = document.createElement('div');
      w.className = 'box';
      w.innerHTML = '<img src="' + esc(d) + '"><button class="rm" data-i="' + i + '">✕</button>';
      box.appendChild(w);
    });
    if (pendingImages.length < 2) {
      var a = document.createElement('button');
      a.className = 'add';
      a.textContent = '＋';
      a.addEventListener('click', function () { $('fileInput').click(); });
      box.appendChild(a);
    }
    box.querySelectorAll('.rm').forEach(function (b) {
      b.addEventListener('click', function () {
        pendingImages.splice(parseInt(b.dataset.i, 10), 1);
        renderImgs();
      });
    });
  }

  /* ============ 上云：Supabase 条目构造 ============ */
  function moodCloudText(m) { return m.note ? (m.note + '\n\n' + m.text) : m.text; }

  function haikuEntry(h) {
    var d = dotDate(h.date || today());
    return { text: (h.lines || []).join('\n'), date: d.iso, time: d.cn,
      source: '本子', tags: ['俳句'], images: [] };
  }
  function noteEntry(n) {
    var d = dotDate(n.date || today());
    return { text: ((n.title || '') + '\n' + (n.body || '')).trim(),
      date: d.iso, time: d.cn, source: '本子',
      tags: n.arcTags && n.arcTags.length ? n.arcTags : ['日记'],
      images: n.images || [] };
  }
  function moodEntry(m) {
    var d = dotDate(m.date || today());
    return { text: moodCloudText(m), date: d.iso, time: m.time || d.cn,
      source: '心情', tags: ['心情', m.type === 'sad' ? '悲伤' : '开心'], images: [] };
  }

  /* ============ 登录面板 ============ */
  function openLogin(cb) {
    afterLogin = cb || null;
    $('loginMsg').textContent = '';
    $('loginSheet').classList.add('open');
    setTimeout(function () { $('loginEmail').focus(); }, 300);
  }
  function closeLogin() {
    $('loginSheet').classList.remove('open');
    afterLogin = null;
  }
  $('loginCancel').addEventListener('click', closeLogin);
  $('loginSheet').addEventListener('click', function (e) {
    if (e.target === $('loginSheet')) closeLogin();
  });
  $('loginOk').addEventListener('click', function () {
    var email = $('loginEmail').value.trim();
    var password = $('loginPassword').value;
    if (!email || !password) { $('loginMsg').textContent = '邮箱和密码都要填'; return; }
    var btn = $('loginOk');
    btn.disabled = true;
    window.SUPA.auth.login(email, password).then(function () {
      btn.disabled = false;
      $('loginSheet').classList.remove('open');
      renderAuthState();
      toast('登录成功');
      var cb = afterLogin;
      afterLogin = null;
      if (cb) cb();
    }, function (err) {
      btn.disabled = false;
      var msg;
      if (!err || !err.status) msg = '网络连不上 Supabase，换网络或挂代理再试';
      else if (/not confirmed/i.test(err.message || '')) msg = '邮箱还没确认';
      else if (err.status === 429) msg = '尝试太频繁，等一分钟再试';
      else msg = '邮箱或密码不对，再试一次';
      $('loginMsg').textContent = msg;
    });
  });
  $('loginBtn').addEventListener('click', function () { openLogin(); });
  $('logoutBtn').addEventListener('click', function () {
    window.SUPA.auth.logout();
    renderAuthState();
    toast('已退出');
  });
  function renderAuthState() {
    var in_ = window.SUPA.auth.isLoggedIn();
    var s = window.SUPA.auth.getSession();
    $('loginBtn').hidden = in_;
    $('logoutBtn').hidden = !in_;
    $('authEmail').textContent = in_ && s && s.user ? s.user.email : '';
  }

  /* ============ 设置（Cloudinary）============ */
  $('setBtn').addEventListener('click', function () {
    $('cloudNameInput').value = cloudName;
    $('presetInput').value = preset;
    $('sheet').classList.add('open');
  });
  $('tokenCancel').addEventListener('click', function () { $('sheet').classList.remove('open'); });
  $('tokenOk').addEventListener('click', function () {
    cloudName = $('cloudNameInput').value.trim();
    preset = $('presetInput').value.trim();
    localStorage.setItem('sylvan_cloud', cloudName);
    localStorage.setItem('sylvan_preset', preset);
    $('sheet').classList.remove('open');
    toast('保存好了');
  });
  $('sheet').addEventListener('click', function (e) {
    if (e.target === $('sheet')) $('sheet').classList.remove('open');
  });

  /* ============ 刷新：重新从云端拉已发布，草稿不动 ============ */
  $('syncBtn').addEventListener('click', function () {
    var btn = $('syncBtn');
    btn.disabled = true;
    loadAll().then(function () {
      btn.disabled = false;
      renderCurrent();
      toast('已刷新');
    }, function () {
      btn.disabled = false;
      toast('连不上云端，稍后再试');
    });
  });

  /* ============ Esc 关闭 ============ */
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if ($('loginSheet').classList.contains('open')) closeLogin();
    else if ($('sheet').classList.contains('open')) $('sheet').classList.remove('open');
    else if ($('editor').classList.contains('open')) closeEditor();
  });

  /* ============ 初始化 ============ */
  if (!window.SUPA) {
    toast('云端组件没加载，刷新试试');
    return;
  }
  renderAuthState();
  loadAll().then(function () {
    renderCurrent();
  }, function () {
    renderCurrent();
    toast('连不上云端，已发布内容稍后可点「刷新」');
  });
})();
