/* ============================================================
   haiku-app.js —— sylvan's 本子（俳句 / 备忘录 / 心情，单页）
   纯云端：打开从 Supabase 读，保存/删除直接写 Supabase。
   浏览器不存任何内容（只留 Cloudinary 这一项设置）。
   单一标签体系（arcTags）；列表 / 搜索 / 编辑 / 删除 / 图片
   ============================================================ */
(function () {
  'use strict';

  /* ============ 内存数据（每次打开都从云端拉）============ */
  var haikus = [], notes = [], moods = [];
  var cloudName = localStorage.getItem('sylvan_cloud') || '';
  var preset = localStorage.getItem('sylvan_preset') || '';

  var $ = function (id) { return document.getElementById(id); };
  function findById(arr, id) {
    // dataset 取出来永远是字符串，云端 id 是数字，统一转字符串再比
    var key = String(id);
    for (var i = 0; i < arr.length; i++) if (String(arr[i].id) === key) return arr[i];
    return null;
  }

  /* ============ 文本工具 ============ */
  // HTML 转义：所有写进 innerHTML 的用户内容都先过这里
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
  // 点号日期 -> {iso 给 date 列, cn 给 time 列}
  function dotDate(dot) {
    var p = (dot || '').split('.');
    if (p.length !== 3) return { iso: '', cn: '' };
    return {
      iso: p[0] + '-' + p[1] + '-' + p[2],
      cn: p[0] + '年' + parseInt(p[1], 10) + '月' + parseInt(p[2], 10) + '日'
    };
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
  var RECENT_N = 3;                 // 列表默认只显示最近 3 条
  var expanded = { haiku: false, note: false };  // 点「查看全部」后展开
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

  /* ============ 俳句列表 ============ */
  function renderHaikuList() {
    var q = ($('search').value || '').trim().toLowerCase();
    var list = $('panel-haiku');
    var shown = haikus.filter(function (h) {
      if (!q) return true;
      return (h.lines || []).join(' ').toLowerCase().indexOf(q) >= 0;
    });
    $('count').textContent = haikus.length + ' 首';

    if (!shown.length) {
      list.innerHTML = '<div class="empty">' +
        (haikus.length ? '没有匹配的结果' : '还没有俳句，点右下角 ＋ 写一首') + '</div>';
      return;
    }
    list.innerHTML = '';
    var haikuRows = (!q && !expanded.haiku) ? shown.slice(0, RECENT_N) : shown;
    haikuRows.forEach(function (h) {
      var lines = h.lines || [];
      var el = document.createElement('div');
      el.className = 'card';
      el.dataset.id = h.id;
      el.innerHTML =
        (lines[0] ? '<div class="ct">' + esc(lines[0]) + '</div>' : '') +
        '<div class="cb">' + esc(lines.join('\n')) + '</div>' +
        '<div class="meta"><span>' + esc(h.date || '') + '</span></div>';
      list.appendChild(el);
    });
    bindCards(list, haikus, openHaikuEditor);
    if (!q && !expanded.haiku && shown.length > RECENT_N) {
      appendMore(list, 'haiku', shown.length);
    }
  }

  /* ============ 备忘录列表 ============ */
  function renderNoteList() {
    var q = ($('search').value || '').trim().toLowerCase();
    var list = $('panel-note');
    var shown = notes.filter(function (n) {
      if (!q) return true;
      return ((n.title || '') + ' ' + (n.body || '')).toLowerCase().indexOf(q) >= 0;
    });
    $('count').textContent = notes.length + ' 条';

    if (!shown.length) {
      list.innerHTML = '<div class="empty">' +
        (notes.length ? '没有匹配的结果' : '还没有日记，点右下角 ＋ 开始记录') + '</div>';
      return;
    }
    list.innerHTML = '';
    var noteRows = (!q && !expanded.note) ? shown.slice(0, RECENT_N) : shown;
    noteRows.forEach(function (n) {
      var thumbs = '';
      if (n.images && n.images.length) {
        thumbs = '<div class="thumbs">' + n.images.slice(0, 3).map(function (im) {
          return '<img src="' + esc(im) + '">';
        }).join('') + '</div>';
      }
      var el = document.createElement('div');
      el.className = 'card';
      el.dataset.id = n.id;
      el.innerHTML =
        (n.title ? '<div class="ct">' + esc(n.title) + '</div>' : '') +
        (n.body ? '<div class="cb">' + esc(n.body) + '</div>' : '') +
        thumbs +
        '<div class="meta"><span>' + esc(n.date || '') + '</span></div>';
      list.appendChild(el);
    });
    bindCards(list, notes, openNoteEditor);
    if (!q && !expanded.note && shown.length > RECENT_N) {
      appendMore(list, 'note', shown.length);
    }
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

  function bindCards(list, arr, opener) {
    list.querySelectorAll('.card').forEach(function (c) {
      c.addEventListener('click', function () {
        var rec = findById(arr, c.dataset.id);
        if (rec) opener(rec);
      });
    });
  }

  /* ============ 心情页 ============ */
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

    var wrap = $('moodGroups');
    wrap.innerHTML = '';
    groups.forEach(function (g) {
      if (!g.items.length) return;
      var title = document.createElement('div');
      title.className = 'mood-group-title';
      title.textContent = g.label;
      wrap.appendChild(title);
      g.items.forEach(function (m) {
        var el = document.createElement('div');
        el.className = 'card mood-card';
        el.dataset.id = m.id;
        el.innerHTML =
          '<div class="face ' + esc(m.type) + '">' + MOOD_LABEL[m.type] + '</div>' +
          '<div class="mood-line">' +
          (m.note ? '<div class="mn">' + esc(m.note) + '</div>' : '') +
          '<div class="mt2">' + esc(m.text) + '</div></div>' +
          '<button class="mood-del" data-del="' + esc(m.id) + '">删除</button>';
        wrap.appendChild(el);
      });
    });

    wrap.querySelectorAll('.mood-card').forEach(function (c) {
      c.addEventListener('click', function () {
        var rec = findById(moods, c.dataset.id);
        if (rec) openMoodEditor(rec);
      });
    });
    wrap.querySelectorAll('.mood-del').forEach(function (b) {
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var rec = findById(moods, b.dataset.del);
        if (!rec) return;
        if (!window.confirm('确定删除这条心情吗？')) return;
        cloudDeleteMood(rec);
      });
    });

    /* 狸猫彩蛋：累计每 7 次悲伤召唤一只 */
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

  function todayAt(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') +
      '.' + String(d.getDate()).padStart(2, '0');
  }

  /* ============ 云端行 -> 本子记录 ============ */
  function rowToHaiku(r) {
    return { id: r.id, _supaId: r.id, lines: (r.text || '').split('\n'),
      date: isoToDot(r.date), synced: true };
  }
  function rowToNote(r) {
    var parts = (r.text || '').split('\n');
    var title = parts.shift() || '';
    var body = parts.join('\n');
    return { id: r.id, _supaId: r.id, title: title, body: body,
      images: r.images || [], arcTags: r.tags || ['日记'],
      date: isoToDot(r.date), synced: true };
  }
  function rowToMood(r) {
    var type = (r.tags || []).indexOf('悲伤') !== -1 ? 'sad' : 'happy';
    var marker = MOOD_TEXT[type], full = r.text || '';
    var note = '', body = full, idx = full.indexOf(marker);
    if (idx > 0) { note = full.slice(0, idx).replace(/\s+$/, ''); body = full.slice(idx); }
    return { id: r.id, _supaId: r.id, type: type, text: body, note: note,
      date: isoToDot(r.date), time: r.time || '', synced: true };
  }

  /* ============ 从云端拉全部并归类 ============ */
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

  /* ============ 心情：直接写云端 ============ */
  function addMood(type) {
    var now = new Date();
    var extra = type === 'sad' ? pick(POWER_QUOTES) : pick(HAPPY_QUOTES);
    var m = {
      id: uid(), type: type,
      text: MOOD_TEXT[type] + '\n\n—— ' + extra, note: '',
      date: todayAt(now),
      time: String(now.getHours()).padStart(2, '0') + ':' +
        String(now.getMinutes()).padStart(2, '0'),
      synced: false
    };
    window.SUPA.upsertForNotebook(moodEntry(m)).then(function (rows) {
      m._supaId = rows && rows[0] && rows[0].id;
      m.id = m._supaId || m.id;
      m.synced = true;
      moods.unshift(m);
      renderMood();
      toast(type === 'happy' ? 'good' : '傻瓜血脉');
    }, function () {
      toast('没发出去，再试一次');
    });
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

  function cloudDeleteMood(m) {
    window.SUPA.remove(m._supaId).then(function () {
      var i = moods.indexOf(m);
      if (i !== -1) moods.splice(i, 1);
      renderMood();
      toast('已删除');
    }, function () {
      toast('没删掉，再试一次');
    });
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
    editingId = h ? h.id : null;
    var lines = h && h.lines ? h.lines : ['', '', ''];
    $('l1').value = lines[0] || '';
    $('l2').value = lines[1] || '';
    $('l3').value = lines[2] || '';
    $('editDel').style.visibility = h ? 'visible' : 'hidden';
    showGroup('haiku');
    $('editor').classList.add('open');
    setTimeout(function () { (h ? $('l2') : $('l1')).focus(); }, 300);
  }

  function openNoteEditor(n) {
    editingKind = 'note';
    editingId = n ? n.id : null;
    pendingImages = n && n.images ? n.images.slice() : [];
    $('mTitle').value = n ? (n.title || '') : '';
    $('mBody').value = n ? (n.body || '') : '';
    if (n && n.arcTags && n.arcTags.length) { arcAutoMode = false; arcManual = n.arcTags.slice(); }
    else { arcAutoMode = true; arcManual = null; }
    renderArcPicker();
    $('editDel').style.visibility = n ? 'visible' : 'hidden';
    renderImgs();
    showGroup('note');
    $('editor').classList.add('open');
    setTimeout(function () { (n ? $('mBody') : $('mTitle')).focus(); }, 300);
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

  /* ============ 保存：直接写云端，失败不关编辑框 ============ */
  var saving = false;
  $('doneBtn').addEventListener('click', function () {
    if (saving) return;
    var kind = editingKind, entry;

    if (kind === 'haiku') {
      var l1 = $('l1').value.trim(), l2 = $('l2').value.trim(), l3 = $('l3').value.trim();
      if (!l1 && !l2 && !l3) { toast('写点什么吧'); return; }
      var lines = [l1, l2, l3].filter(Boolean);
      var existH = editingId ? findById(haikus, editingId) : null;
      entry = haikuEntry({ date: existH ? existH.date : today(), lines: lines });
    } else if (kind === 'note') {
      var title = $('mTitle').value.trim(), body = $('mBody').value.trim();
      if (!title && !body && !pendingImages.length) { toast('写点什么吧'); return; }
      var arcTags = currentArcTags();
      var existN = editingId ? findById(notes, editingId) : null;
      entry = noteEntry({ date: existN ? existN.date : today(),
        title: title, body: body, images: pendingImages.slice(), arcTags: arcTags });
    } else if (kind === 'mood') {
      var mRec = findById(moods, editingId);
      if (!mRec) return;
      mRec.note = $('moodNote').value.trim();
      entry = moodEntry(mRec);
    } else {
      return;
    }

    saving = true;
    window.SUPA.upsertForNotebook(entry).then(function (rows) {
      var cid = rows && rows[0] && rows[0].id;
      if (kind === 'haiku') {
        if (editingId) {
          var hrec = findById(haikus, editingId);
          if (hrec) hrec.lines = lines;
        } else {
          haikus.unshift({ id: cid || uid(), _supaId: cid, lines: lines,
            date: today(), synced: true });
        }
      } else if (kind === 'note') {
        if (editingId) {
          var nrec = findById(notes, editingId);
          if (nrec) {
            nrec.title = title; nrec.body = body;
            nrec.images = pendingImages.slice(); nrec.arcTags = arcTags;
          }
        } else {
          notes.unshift({ id: cid || uid(), _supaId: cid, title: title, body: body,
            images: pendingImages.slice(), arcTags: arcTags, date: today(), synced: true });
        }
      } else if (kind === 'mood') {
        mRec.synced = true;
      }
      saving = false;
      closeEditor();
      renderCurrent();
      toast('已保存');
    }, function () {
      saving = false;
      toast('没发出去，内容还在编辑框，再试一次');
    });
  });

  /* ============ 删除（俳句/备忘录）：直接软删云端 ============ */
  $('editDel').addEventListener('click', function () {
    if (!editingKind || !editingId) return;
    if (!confirm('确定删除吗？')) return;
    var rec, list;
    if (editingKind === 'haiku') { rec = findById(haikus, editingId); list = 'haiku'; }
    else if (editingKind === 'note') { rec = findById(notes, editingId); list = 'note'; }
    else if (editingKind === 'mood') { rec = findById(moods, editingId); }
    if (!rec) return;

    if (editingKind === 'mood') {
      closeEditor();
      cloudDeleteMood(rec);
      return;
    }
    window.SUPA.remove(rec._supaId).then(function () {
      if (list === 'haiku') {
        haikus = haikus.filter(function (x) { return x.id !== editingId; });
      } else {
        notes = notes.filter(function (x) { return x.id !== editingId; });
      }
      closeEditor();
      renderCurrent();
      toast('已删除');
    }, function () {
      toast('没删掉，再试一次');
    });
  });

  $('fab').addEventListener('click', function () {
    if (currentTab === 'haiku') openHaikuEditor(null);
    else openNoteEditor(null);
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
    var d = dotDate(h.date);
    return { text: (h.lines || []).join('\n'), date: d.iso, time: d.cn,
      source: '本子', tags: ['俳句'], images: [] };
  }
  function noteEntry(n) {
    var d = dotDate(n.date);
    return { text: ((n.title || '') + '\n' + (n.body || '')).trim(),
      date: d.iso, time: d.cn, source: '本子',
      tags: n.arcTags || ['日记'], images: n.images || [] };
  }
  function moodEntry(m) {
    var d = dotDate(m.date);
    return { text: moodCloudText(m), date: d.iso, time: m.time || d.cn,
      source: '心情', tags: ['心情', m.type === 'sad' ? '悲伤' : '开心'], images: [] };
  }

  /* ============ 设置 ============ */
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

  /* ============ 刷新：重新从云端拉 ============ */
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

  /* ============ 小体验：Esc 关闭 ============ */
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if ($('sheet').classList.contains('open')) $('sheet').classList.remove('open');
    else if ($('editor').classList.contains('open')) closeEditor();
  });

  /* ============ 初始化 ============ */
  if (!window.SUPA) {
    toast('云端组件没加载，刷新试试');
    return;
  }
  loadAll().then(function () {
    renderCurrent();
  }, function () {
    renderCurrent();
    toast('连不上云端，检查网络后点「刷新」');
  });
})();
