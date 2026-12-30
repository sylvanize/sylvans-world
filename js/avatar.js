/* 头像组件（archive 长廊 + haiku 本子共用）
   - 云端：SUPA.loadAvatar / saveAvatar（公开读、登录写）
   - 缓存：先显示本机上次头像；云端回来再覆盖
   - 未登录 / 断网：选好的图先存本机待传，登录或下次打开自动补传
   - 页面里任意 [data-avatar-open] 点击打开头像卡，所有 [data-avatar-img] 自动同步
*/
(function () {
  'use strict';

  var DEFAULT_SRC = 'photos/avatar.jpg';
  var CACHE_KEY = 'sylvan_avatar';
  var PENDING_KEY = 'sylvan_avatar_pending';
  var busy = false;

  /* ---------- 小工具 ---------- */
  function storageGet(k) {
    try { return localStorage.getItem(k); } catch (e) { return null; }
  }
  function storageSet(k, v) {
    try { localStorage.setItem(k, v); } catch (e) {}
  }
  function storageDel(k) {
    try { localStorage.removeItem(k); } catch (e) {}
  }

  function allImgs() {
    return Array.prototype.slice.call(document.querySelectorAll('[data-avatar-img]'));
  }
  function render(src) {
    if (!src) return;
    allImgs().forEach(function (img) {
      if (img.getAttribute('src') !== src) img.setAttribute('src', src);
    });
    var preview = document.getElementById('savPreview');
    if (preview && preview.getAttribute('src') !== src) preview.setAttribute('src', src);
    // 列表里每条文字旁的头像共用这一个变量，避免把大段 dataURL 重复写进每个条目
    try {
      var safe = String(src).replace(/["\\]/g, '');
      document.documentElement.style.setProperty('--sylvan-avatar', 'url("' + safe + '")');
    } catch (e) {}
  }
  function currentSrc() {
    var imgs = allImgs();
    return imgs.length ? imgs[0].getAttribute('src') : DEFAULT_SRC;
  }

  var toastTimer = null;
  function toast(msg) {
    var el = document.getElementById('savToast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

  // 居中方形裁剪 + 压缩，返回 jpeg dataURL
  function compress(file, size) {
    size = size || 480;
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('读取图片失败')); };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('图片解析失败')); };
        img.onload = function () {
          var side = Math.min(img.width, img.height);
          var sx = (img.width - side) / 2;
          var sy = (img.height - side) / 2;
          var canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          var ctx = canvas.getContext('2d');
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
          resolve(canvas.toDataURL('image/jpeg', 0.85));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /* ---------- 云端同步 ---------- */
  function isLoggedIn() {
    return !!(window.SUPA && SUPA.auth && SUPA.auth.isLoggedIn());
  }

  function doUpload(dataUrl) {
    if (!window.SUPA || !SUPA.saveAvatar) {
      return Promise.reject(new Error('数据层未就绪'));
    }
    busy = true;
    setBusy(true);
    return SUPA.saveAvatar(dataUrl).then(function () {
      storageSet(CACHE_KEY, dataUrl);
      storageDel(PENDING_KEY);
      render(dataUrl);
      toast('头像已更新并同步');
    }).catch(function (err) {
      // 失败：留待下次补传
      storageSet(PENDING_KEY, dataUrl);
      storageSet(CACHE_KEY, dataUrl);
      var m = (err && err.message) ? err.message : String(err);
      if (/JWT|token|登录|401|NOT_LOGGED_IN|没有登录/i.test(m)) {
        showLogin(true);
        toast('请先登录，登录后自动同步');
      } else if (/403|permission|policy|RLS|row-level/i.test(m)) {
        toast('没有写入权限：请确认 Supabase 已登录并配置写策略');
      } else {
        toast('已先存本机，同步失败：' + m.slice(0, 60));
      }
      throw err;
    }).then(function () {
      busy = false;
      setBusy(false);
    }, function () {
      busy = false;
      setBusy(false);
    });
  }

  function trySync(dataUrl) {
    render(dataUrl);
    storageSet(CACHE_KEY, dataUrl);
    if (isLoggedIn()) return doUpload(dataUrl);
    // 没登录：暂存，弹登录；登录成功后补传
    storageSet(PENDING_KEY, dataUrl);
    showLogin(true);
    return Promise.resolve();
  }

  function resetAvatar() {
    render(DEFAULT_SRC);
    storageDel(CACHE_KEY);
    storageDel(PENDING_KEY);
    if (isLoggedIn() && window.SUPA && SUPA.saveAvatar) {
      SUPA.saveAvatar(null).then(function () {
        toast('已恢复默认头像并同步');
      }).catch(function () { toast('本机已恢复，云端同步失败'); });
    } else {
      toast('已在本设备恢复默认；登录后可同步到云端');
    }
  }

  /* ---------- 弹窗 ---------- */
  var overlay, fileInput, loginBox, msgEl, emailEl;

  function setBusy(b) {
    if (!overlay) return;
    var pick = overlay.querySelector('#savPick');
    if (pick) { pick.disabled = b; pick.textContent = b ? '同步中…' : '📷 选择图片'; }
  }

  function showLogin(show) {
    if (!loginBox) return;
    loginBox.hidden = !show;
    if (show) {
      var em = overlay.querySelector('#savEmailInput');
      if (em) setTimeout(function () { em.focus(); }, 50);
    }
  }

  function setMsg(t, bad) {
    if (!msgEl) return;
    msgEl.textContent = t || '';
    msgEl.style.color = bad ? '#b03020' : 'var(--faint, #666)';
  }

  function openModal() {
    if (!overlay) buildModal();
    render(currentSrc());
    if (emailEl) {
      var s = isLoggedIn() ? SUPA.auth.getSession() : null;
      emailEl.textContent = (s && s.user && s.user.email) ? ('当前登录：' + s.user.email) : '未登录（仅本人可更换并同步）';
    }
    showLogin(!isLoggedIn() && !!storageGet(PENDING_KEY));
    setMsg('');
    overlay.hidden = false;
    requestAnimationFrame(function () { overlay.classList.add('show'); });
  }
  function closeModal() {
    if (!overlay) return;
    overlay.classList.remove('show');
    setTimeout(function () { overlay.hidden = true; }, 150);
  }

  function buildModal() {
    injectStyle();
    overlay = document.createElement('div');
    overlay.className = 'sav-overlay';
    overlay.id = 'savOverlay';
    overlay.hidden = true;
    overlay.innerHTML =
      '<div class="sav-card" role="dialog" aria-modal="true" aria-label="更换头像">' +
        '<div class="sav-title"><span>🖼️ 我的头像</span>' +
          '<button type="button" class="sav-x" data-sav-close aria-label="关闭">✕</button></div>' +
        '<div class="sav-body">' +
          '<div class="sav-preview"><img id="savPreview" alt="头像预览"></div>' +
          '<div class="sav-email" id="savEmail"></div>' +
          '<div class="sav-login" id="savLogin" hidden>' +
            '<label>邮箱</label>' +
            '<input id="savEmailInput" type="email" placeholder="you@example.com" autocomplete="username">' +
            '<label>密码</label>' +
            '<input id="savPass" type="password" placeholder="密码" autocomplete="current-password">' +
            '<div class="sav-msg" id="savMsg"></div>' +
            '<button type="button" class="sav-btn sav-primary" id="savLoginOk">登录并同步</button>' +
          '</div>' +
          '<div class="sav-actions">' +
            '<button type="button" class="sav-btn sav-primary" id="savPick">📷 选择图片</button>' +
            '<button type="button" class="sav-btn" id="savReset">↺ 恢复默认</button>' +
          '</div>' +
          '<input type="file" id="savFile" accept="image/*" hidden>' +
          '<div class="sav-hint">自动裁成方形并压缩；登录后同步到手机、电脑和访客。</div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(overlay);

    fileInput = overlay.querySelector('#savFile');
    loginBox = overlay.querySelector('#savLogin');
    msgEl = overlay.querySelector('#savMsg');
    emailEl = overlay.querySelector('#savEmail');

    overlay.addEventListener('click', function (e) {
      if (e.target === overlay || e.target.closest('[data-sav-close]')) closeModal();
    });
    overlay.querySelector('#savPick').addEventListener('click', function () {
      fileInput.click();
    });
    overlay.querySelector('#savReset').addEventListener('click', resetAvatar);
    fileInput.addEventListener('change', function () {
      var f = fileInput.files && fileInput.files[0];
      if (!f) return;
      if (!/^image\//.test(f.type)) { toast('请选择图片文件'); return; }
      compress(f).then(trySync).catch(function (e) { toast(e.message || '图片处理失败'); });
      fileInput.value = '';
    });
    overlay.querySelector('#savLoginOk').addEventListener('click', function () {
      var email = overlay.querySelector('#savEmailInput').value.trim();
      var pass = overlay.querySelector('#savPass').value;
      if (!email || !pass) { setMsg('请输入邮箱和密码', true); return; }
      var btn = this;
      btn.disabled = true; btn.textContent = '登录中…';
      SUPA.auth.login(email, pass).then(function () {
        btn.disabled = false; btn.textContent = '登录并同步';
        showLogin(false);
        emailEl.textContent = '当前登录：' + email;
        var pending = storageGet(PENDING_KEY);
        if (pending) return doUpload(pending);
        setMsg('登录成功', false);
      }).catch(function (err) {
        btn.disabled = false; btn.textContent = '登录并同步';
        var m = (err && err.message) ? err.message : '登录失败';
        setMsg(/invalid login/i.test(m) ? '邮箱或密码错误' : m.slice(0, 80), true);
      });
    });
    overlay.querySelector('#savPass').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') overlay.querySelector('#savLoginOk').click();
    });
  }

  /* ---------- 样式（两套主题都兼容，变量带兜底）---------- */
  var STYLE =
    '.sav-chip{position:relative;width:38px;height:38px;flex:0 0 auto;padding:0;overflow:hidden;' +
      'cursor:pointer;border:0;border-radius:7px;background:var(--face,#c0c0c0);' +
      'box-shadow:inset -1px -1px var(--black,#0a0a0a),inset 1px 1px #fff,' +
      'inset -2px -2px var(--grey,#808080),inset 2px 2px var(--face-light,#dfdfdf);' +
      'transition:transform .12s ease,filter .12s ease;}' +
    '.sav-chip img{width:100%;height:100%;object-fit:cover;display:block;}' +
    '.sav-chip:hover{filter:brightness(1.07);transform:translateY(-1px);}' +
    '.sav-chip:active{transform:translateY(0);' +
      'box-shadow:inset 1px 1px var(--black,#0a0a0a),inset -1px -1px #fff;}' +
    '.sav-chip::after{content:"";position:absolute;right:2px;bottom:2px;width:8px;height:8px;' +
      'border-radius:50%;background:#37d35b;border:1.5px solid var(--face,#c0c0c0);}' +
    'html[data-theme="soft"] .sav-chip{border-radius:50%;border:1px solid var(--line,#d8d1bc);' +
      'box-shadow:0 1px 5px rgba(85,31,32,.18);}' +
    'html[data-theme="soft"] .sav-chip::after{border-color:var(--paper,#fdfbef);}' +
    '@media(max-width:480px){.sav-chip{width:34px;height:34px;}}' +
    /* 长廊电脑 Win95 侧边栏已有大头像，顶栏小头像隐藏，避免重复；手机/奶油风保留 */
    '@media(min-width:900px){html[data-theme="win95"] .arc-chip{display:none;}}' +
    /* 窄屏顶栏给头像腾位：隐藏重复的 archive 小字，链接不被挤成竖排 */
    '@media(max-width:600px){' +
      '.appbar .brand-sub{display:none;}' +
      '.appbar .bar-row a{white-space:nowrap;}' +
      '.appbar .bar-row .brand{font-size:18px;}' +
    '}' +
    '@media(max-width:380px){' +
      '.appbar .bar-row .brand{font-size:16px;}' +
      '.sav-chip{width:32px;height:32px;}' +
    '}' +
    /* 本子窄屏隐藏长邮箱（头像弹窗里仍显示），避免和按钮挤一行 */
    '@media(max-width:560px){.auth-email{display:none;}}' +

    'button.avatar-frame{position:relative;width:100%;font:inherit;cursor:pointer;border:0;' +
      'background:var(--face,#c0c0c0);text-align:center;}' +
    '.sav-hover{position:absolute;left:8px;right:8px;bottom:8px;padding:5px 6px;font-size:10.5px;' +
      'letter-spacing:.12em;color:#fff;background:rgba(10,10,10,.62);opacity:0;transition:opacity .15s;}' +
    '.avatar-frame:hover .sav-hover,.avatar-frame:focus-visible .sav-hover{opacity:1;}' +

    '.sav-overlay{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;' +
      'padding:20px;background:rgba(0,0,0,.45);opacity:0;transition:opacity .15s;}' +
    '.sav-overlay.show{opacity:1;}' +
    '.sav-overlay[hidden]{display:none;}' +
    '.sav-card{width:min(340px,92vw);background:var(--face,#c0c0c0);color:var(--ink,#000080);' +
      'font-family:inherit;box-shadow:inset -1px -1px var(--black,#0a0a0a),inset 1px 1px #fff,' +
      'inset -2px -2px var(--grey,#808080),inset 2px 2px var(--face-light,#dfdfdf),0 12px 40px rgba(0,0,0,.35);}' +
    'html[data-theme="soft"] .sav-card{background:var(--paper,#fdfbef);color:var(--wine,#551f20);' +
      'border:1px solid var(--line,#d8d1bc);border-radius:14px;box-shadow:0 18px 50px rgba(85,31,32,.28);}' +
    '.sav-title{display:flex;align-items:center;justify-content:space-between;padding:7px 9px;' +
      'font-size:13px;font-weight:700;color:#fff;background:linear-gradient(90deg,var(--navy,#000080),var(--title2,#1084d0));}' +
    'html[data-theme="soft"] .sav-title{background:var(--wine,#551f20);border-radius:13px 13px 0 0;}' +
    '.sav-x{border:0;background:transparent;color:#fff;font-size:13px;cursor:pointer;padding:2px 6px;line-height:1;}' +
    '.sav-body{padding:16px 14px 14px;}' +
    '.sav-preview{width:118px;height:118px;margin:0 auto 10px;overflow:hidden;border-radius:10px;' +
      'box-shadow:inset -1px -1px var(--black,#0a0a0a),inset 1px 1px #fff,inset -2px -2px var(--grey,#808080),inset 2px 2px var(--face-light,#dfdfdf);}' +
    'html[data-theme="soft"] .sav-preview{border-radius:50%;border:1px solid var(--line,#d8d1bc);box-shadow:0 4px 16px rgba(85,31,32,.18);}' +
    '.sav-preview img{width:100%;height:100%;object-fit:cover;display:block;}' +
    '.sav-email{text-align:center;font-size:11px;color:var(--faint,#666);margin-bottom:12px;word-break:break-all;}' +
    '.sav-login label{display:block;font-size:11px;margin:8px 0 4px;color:var(--ink,#000080);}' +
    'html[data-theme="soft"] .sav-login label{color:var(--wine,#551f20);}' +
    '.sav-login input{width:100%;box-sizing:border-box;padding:8px 9px;font:inherit;font-size:13px;' +
      'border:0;outline:none;background:#fff;color:#111;margin-bottom:4px;' +
      'box-shadow:inset 1px 1px var(--grey,#808080),inset -1px -1px #fff;}' +
    'html[data-theme="soft"] .sav-login input{border:1px solid var(--line,#d8d1bc);border-radius:8px;box-shadow:none;background:var(--field,#f3edd8);}' +
    '.sav-msg{min-height:16px;font-size:11px;margin:4px 0 6px;color:var(--faint,#666);}' +
    '.sav-actions{display:flex;gap:8px;margin-top:6px;}' +
    '.sav-btn{flex:1;cursor:pointer;font:inherit;font-size:12.5px;padding:9px 8px;color:var(--ink,#000080);' +
      'background:var(--face,#c0c0c0);border:0;' +
      'box-shadow:inset -1px -1px var(--black,#0a0a0a),inset 1px 1px #fff,inset -2px -2px var(--grey,#808080),inset 2px 2px var(--face-light,#dfdfdf);}' +
    '.sav-btn:active{box-shadow:inset 1px 1px var(--black,#0a0a0a),inset -1px -1px #fff;}' +
    '.sav-btn:disabled{opacity:.6;cursor:default;}' +
    '.sav-primary{font-weight:700;}' +
    'html[data-theme="soft"] .sav-btn{border-radius:9px;border:1px solid var(--line,#d8d1bc);' +
      'background:var(--field,#f3edd8);box-shadow:none;color:var(--wine,#551f20);}' +
    'html[data-theme="soft"] .sav-primary{background:var(--sage,#738d6e);color:#fff;border-color:transparent;}' +
    '.sav-hint{margin-top:12px;font-size:10.5px;line-height:1.6;text-align:center;color:var(--faint,#777);}' +
    '.sav-toast{position:fixed;left:50%;bottom:66px;transform:translateX(-50%) translateY(10px);z-index:10001;' +
      'max-width:88vw;padding:9px 14px;font-size:12px;color:#fff;background:rgba(20,20,20,.92);' +
      'border:1px solid rgba(255,255,255,.18);opacity:0;pointer-events:none;transition:opacity .18s,transform .18s;}' +
    '.sav-toast.show{opacity:1;transform:translateX(-50%) translateY(0);}' +

    /* ===== QQ空间式：头像贴在每条文字左侧（archive 日志 / haiku 本子共用）===== */
    '.qq-post{display:flex;align-items:flex-start;gap:11px;}' +
    '.qq-main{flex:1 1 auto;min-width:0;}' +
    '.qq-avatar{flex:0 0 auto;width:42px;height:42px;margin:1px 0 0;padding:0;border-radius:50%;' +
      'background-color:var(--face,#c0c0c0);' +
      'background-image:var(--sylvan-avatar,url("photos/avatar.jpg"));' +
      'background-size:cover;background-position:center center;background-repeat:no-repeat;' +
      'cursor:pointer;border:1px solid rgba(0,0,0,.22);' +
      'box-shadow:0 1px 4px rgba(0,0,0,.22),inset 0 0 0 1px rgba(255,255,255,.35);' +
      'transition:filter .12s ease,transform .12s ease;}' +
    '.qq-avatar:hover{filter:brightness(1.07);}' +
    '.qq-avatar:active{transform:translateY(1px);}' +
    '.qq-head{display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 9px;margin:0 0 8px;}' +
    '.qq-name{font-size:13.5px;font-weight:700;letter-spacing:.01em;color:var(--navy,#000080);}' +
    'html[data-theme="soft"] .qq-name{color:var(--wine,#551f20);}' +
    '.qq-sub{font-size:11px;line-height:1.5;color:var(--faint,#777);}' +
    '.qq-main>.title:first-child{margin-top:0;}' +
    /* 本子心情卡内部原本是横向 flex（表情+文字+操作），包进 qq-main 后要保持 */
    '.mood-card .qq-main{display:flex;align-items:stretch;gap:10px;flex:1 1 auto;min-width:0;}' +
    '@media(max-width:600px){' +
      '.qq-post{gap:9px;}' +
      '.qq-avatar{width:36px;height:36px;}' +
      '.qq-name{font-size:13px;}' +
    '}' +
    '@media(max-width:380px){.qq-avatar{width:32px;height:32px;}}';

  var styleInjected = false;
  function injectStyle() {
    if (styleInjected) return;
    styleInjected = true;
    var st = document.createElement('style');
    st.id = 'savStyle';
    st.textContent = STYLE;
    document.head.appendChild(st);
  }

  /* ---------- 启动 ---------- */
  function init() {
    injectStyle();

    // 事件委托：所有点头像的入口
    document.addEventListener('click', function (e) {
      var trigger = e.target.closest && e.target.closest('[data-avatar-open]');
      if (trigger) { e.preventDefault(); openModal(); }
    });

    // 先上本机缓存
    var cached = storageGet(CACHE_KEY);
    if (cached) render(cached);

    if (window.SUPA && SUPA.loadAvatar) {
      SUPA.loadAvatar().then(function (url) {
        if (url) { storageSet(CACHE_KEY, url); render(url); }
      });
      // 上次没传成功的，登录态有效就补传
      var pending = storageGet(PENDING_KEY);
      if (pending && isLoggedIn() && !busy) doUpload(pending).catch(function () {});
    }
  }

  window.SylvanAvatar = {
    open: openModal,
    close: closeModal,
    render: render,
    compress: compress
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
