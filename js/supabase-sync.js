/* Supabase 数据层：
   - 读：公开（匿名 key 即可），archive / 本子打开时拉数据
   - 写：必须登录（Supabase Auth 的 JWT），配合 RLS 策略，只有本人能写
   - 不引 SDK，直接 fetch REST + GoTrue（/auth/v1）
   - access_token 过期自动用 refresh_token 续，401 时刷新一次再重试 */
(function () {
  var SUPA_URL = 'https://addjmwpaeitccrhlarko.supabase.co';
  var SUPA_KEY = 'sb_publishable_4QJlJpLIbmcrolCaFJuDzA_6Ws2jeJk';
  var SESSION_KEY = 'sylvan_session';

  /* ---------- 超时保护 ---------- */
  function withTimeout(p, ms, label) {
    var timer;
    var timeout = new Promise(function (_, reject) {
      timer = setTimeout(function () { reject(new Error((label || '请求') + '超时')); }, ms);
    });
    return Promise.race([p, timeout]).then(function (v) {
      clearTimeout(timer); return v;
    }, function (e) {
      clearTimeout(timer); throw e;
    });
  }

  /* ---------- 会话（存在 localStorage，是本人的登录凭证，不是共享密钥）---------- */
  function getSession() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY)) || null; }
    catch (e) { return null; }
  }
  function setSession(s) { localStorage.setItem(SESSION_KEY, JSON.stringify(s)); }
  function clearSession() { localStorage.removeItem(SESSION_KEY); }
  function nowSec() { return Math.floor(Date.now() / 1000); }
  // 已登录且本地看没过期
  function isLoggedIn() {
    var s = getSession();
    return !!(s && s.access_token && (!s.expires_at || s.expires_at > nowSec()));
  }

  /* ---------- GoTrue 认证请求（/auth/v1）---------- */
  function authCall(path, opts) {
    opts = opts || {};
    opts.headers = Object.assign({
      'apikey': SUPA_KEY,
      'Content-Type': 'application/json'
    }, opts.headers || {});
    var req = fetch(SUPA_URL + '/auth/v1/' + path, opts).then(function (r) {
      if (!r.ok) return r.text().then(function (t) {
        var msg = t;
        try { var j = JSON.parse(t); msg = j.error_description || j.msg || j.error || t; } catch (e) {}
        var e = new Error(msg || ('HTTP ' + r.status));
        e.status = r.status; throw e;
      });
      return r.text().then(function (t) { return t ? JSON.parse(t) : null; });
    });
    return withTimeout(req, 8000, '登录');
  }

  function login(email, password) {
    return authCall('token?grant_type=password', {
      method: 'POST',
      body: JSON.stringify({ email: email, password: password })
    }).then(function (d) {
      var s = {
        access_token: d.access_token,
        refresh_token: d.refresh_token,
        expires_at: nowSec() + (d.expires_in || 3600),
        user: d.user || { email: email }
      };
      setSession(s);
      return s;
    });
  }

  function refresh() {
    var s = getSession();
    if (!s || !s.refresh_token) return Promise.reject(new Error('没有登录'));
    return authCall('token?grant_type=refresh_token', {
      method: 'POST',
      body: JSON.stringify({ refresh_token: s.refresh_token })
    }).then(function (d) {
      var ns = {
        access_token: d.access_token,
        refresh_token: d.refresh_token || s.refresh_token,
        expires_at: nowSec() + (d.expires_in || 3600),
        user: d.user || s.user
      };
      setSession(ns);
      return ns;
    });
  }

  // 拿到一个能用的 access_token：没过期直接用，过期就刷新；没登录就 reject
  function ensureToken() {
    if (isLoggedIn()) return Promise.resolve(getSession().access_token);
    var s = getSession();
    if (s && s.refresh_token) return refresh().then(function (ns) { return ns.access_token; });
    return Promise.reject(new Error('NOT_LOGGED_IN'));
  }

  /* ---------- REST 请求（/rest/v1）----------
     opts.requireAuth=true 时强制带登录 JWT，没登录直接失败（写操作都用它） */
  function supa(path, opts) {
    opts = opts || {};
    var base = { 'apikey': SUPA_KEY, 'Content-Type': 'application/json' };

    // 先确定用哪个 token
    var tokenP;
    if (opts.requireAuth) tokenP = ensureToken();
    else tokenP = isLoggedIn()
      ? Promise.resolve(getSession().access_token)
      : Promise.resolve(SUPA_KEY);

    return tokenP.then(function (token) {
      function buildHeaders() {
        return Object.assign({ 'Authorization': 'Bearer ' + token }, base, opts.headers || {});
      }
      return fetch(SUPA_URL + '/rest/v1/' + path, {
        method: opts.method || 'GET',
        headers: buildHeaders(),
        body: opts.body
      }).then(function (r) {
        // 401 多半是服务端那边 token 已失效：刷新一次再试，仅一次
        if (r.status === 401 && opts.requireAuth) {
          return refresh().then(function () {
            token = getSession().access_token;
            return fetch(SUPA_URL + '/rest/v1/' + path, {
              method: opts.method || 'GET',
              headers: buildHeaders(),
              body: opts.body
            });
          });
        }
        return r;
      }).then(function (r) {
        if (!r.ok) return r.text().then(function (t) {
          var e = new Error(t || ('HTTP ' + r.status));
          e.status = r.status; throw e;
        });
        return r.text().then(function (t) { return t ? JSON.parse(t) : null; });
      });
    });
  }

  window.SUPA = {
    /* ---------- 读（公开）---------- */
    load: function () {
      return supa('entries?select=id,text,date,time,source,tags,images&deleted=eq.false&order=date.desc,id.desc');
    },
    loadMoods: function () {
      return supa('entries?select=id,text,date,time,tags&source=eq.' + encodeURIComponent('心情') +
        '&deleted=eq.false&order=date.desc,id.desc');
    },

    /* ---------- 写（需登录）---------- */
    insert: function (entry) {
      return supa('entries', {
        method: 'POST', body: JSON.stringify([entry]),
        headers: { 'Prefer': 'return=representation' }, requireAuth: true
      });
    },
    update: function (id, entry) {
      return supa('entries?id=eq.' + id, {
        method: 'PATCH', body: JSON.stringify(entry), requireAuth: true
      });
    },
    remove: function (id) {
      return supa('entries?id=eq.' + id, {
        method: 'PATCH', body: JSON.stringify({ deleted: true }), requireAuth: true
      });
    },
    bulkInsert: function (entries) {
      return supa('entries', {
        method: 'POST', body: JSON.stringify(entries),
        headers: { 'Prefer': 'return=minimal' }, requireAuth: true
      });
    },

    /* ---------- 认证接口 ---------- */
    auth: {
      login: login,
      logout: clearSession,
      refresh: refresh,
      isLoggedIn: isLoggedIn,
      getSession: getSession,
      ensureToken: ensureToken
    }
  };

  /* ---------- 隐藏列表（云端设置行，软删，不出现在正文）---------- */
  var SETTINGS_SOURCE = '__settings__', SETTINGS_TEXT = '__hidden_hashes__';
  window.SUPA.loadHidden = function () {
    return supa('entries?select=id,tags&source=eq.' + SETTINGS_SOURCE + '&text=eq.' + SETTINGS_TEXT,
      { headers: { 'Prefer': 'return=representation' } });
  };
  window.SUPA.saveHidden = function (id, hashes) {
    if (id) {
      return supa('entries?id=eq.' + id, {
        method: 'PATCH', body: JSON.stringify({ tags: hashes }), requireAuth: true
      });
    }
    return supa('entries', {
      method: 'POST', headers: { 'Prefer': 'return=representation' },
      body: JSON.stringify([{ source: SETTINGS_SOURCE, text: SETTINGS_TEXT, deleted: true,
        date: '', time: '', tags: hashes, images: [] }]), requireAuth: true
    });
  };

  /* ---------- 头像（云端设置行：公开读，登录写；图片压缩后存 images jsonb）---------- */
  var AVATAR_TEXT = '__avatar__';
  function avatarRow() {
    return supa('entries?select=id,images&source=eq.' + SETTINGS_SOURCE +
      '&text=eq.' + AVATAR_TEXT + '&limit=1',
      { headers: { 'Prefer': 'return=representation' } });
  }
  window.SUPA.loadAvatar = function () {
    return avatarRow().then(function (rows) {
      if (!rows || !rows.length) return null;
      var imgs = rows[0].images;
      if (Array.isArray(imgs)) return imgs[0] || null;
      if (imgs && typeof imgs === 'object') return imgs.url || imgs.dataUrl || null;
      return typeof imgs === 'string' ? imgs : null;
    }).catch(function () { return null; });
  };
  // dataUrl 传 null 表示恢复默认（清空云端头像）
  window.SUPA.saveAvatar = function (dataUrl) {
    var payload = { images: dataUrl ? [dataUrl] : [] };
    return avatarRow().then(function (rows) {
      if (rows && rows.length) {
        return supa('entries?id=eq.' + rows[0].id, {
          method: 'PATCH',
          headers: { 'Prefer': 'return=representation' },
          body: JSON.stringify(payload), requireAuth: true
        });
      }
      return supa('entries', {
        method: 'POST',
        headers: { 'Prefer': 'return=representation' },
        body: JSON.stringify([{
          source: SETTINGS_SOURCE, text: AVATAR_TEXT, deleted: true,
          date: '', time: '', tags: [], images: payload.images
        }]), requireAuth: true
      });
    });
  };

  /* ---------- 本子专用幂等保存：按 source+text 查重，有则更新（软删可恢复），无则插入 ---------- */
  window.SUPA.upsertForNotebook = function (entry) {
    var q = 'entries?select=id,deleted&source=eq.' + encodeURIComponent(entry.source) +
            '&text=eq.' + encodeURIComponent(entry.text) + '&order=id.asc&limit=1';
    return supa(q, { headers: { 'Prefer': 'return=representation' } }).then(function (found) {
      if (found && found.length) {
        var id = found[0].id;
        var patch = Object.assign({}, entry);
        if (found[0].deleted) patch.deleted = false;
        return supa('entries?id=eq.' + id, {
          method: 'PATCH',
          headers: { 'Prefer': 'return=representation' },
          body: JSON.stringify(patch), requireAuth: true
        }).then(function (rows) {
          return (rows && rows.length) ? rows : [{ id: id }];
        });
      }
      return window.SUPA.insert(entry);
    });
  };

  /* ---------- 首次迁移（云端为空时把本地数据搬上去，需登录）---------- */
  window.SUPA_MIGRATE = function () {
    return window.SUPA.load().then(function (rows) {
      if (rows.length > 0) return rows;
      var local = (window.ARCHIVE_DATA || []).slice();
      var synced = window.SYLVAN_SYNCED || { notes: [], poems: [] };
      function cdate(s) {
        var m = (s || '').split('.');
        if (m.length !== 3) return { iso: '', time: '' };
        return { iso: m[0] + '-' + m[1] + '-' + m[2], time: m[0] + '年' + parseInt(m[1], 10) + '月' + parseInt(m[2], 10) + '日' };
      }
      (synced.notes || []).forEach(function (n) {
        var d = cdate(n.date);
        local.push({ date: d.iso, time: d.time, source: '本子', text: ((n.title || '') + '\n' + (n.body || '')).trim(), tags: n.arcTags || ['日记'], images: n.images || [] });
      });
      (synced.poems || []).forEach(function (p) {
        local.push({ date: '', time: '', source: '本子', text: (p.lines || []).join('\n'), tags: ['俳句'], images: [] });
      });
      var batches = [];
      for (var i = 0; i < local.length; i += 100) {
        batches.push(window.SUPA.bulkInsert(local.slice(i, i + 100)));
      }
      return Promise.all(batches).then(function () { return local; });
    });
  };
})();
