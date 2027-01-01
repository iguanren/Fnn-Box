// ===== 全局 showToast（供所有 IIFE 使用）=====
(function() {
    // ===== 动画总闸：?calm=1 一键全站熄火（抖动二分定位用，2026-08-27） =====
(function() {
    try {
        if (/[?&]calm=1/.test(location.search)) {
            document.documentElement.classList.add('no-motion');
        }
    } catch (e) { /* 忽略 */ }
})();

window.showToast = function(msg, dur) {
        var tc = document.getElementById('toastContainer');
        if (!tc) { alert(msg); return; }
        var t = document.createElement('div');
        t.className = 'toast';
        t.textContent = msg;
        tc.appendChild(t);
        var timer = setTimeout(function() {
            if (t.parentNode) t.remove();
        }, (dur || 2200) + 450);
        while (tc.children.length > 3) {
            if (tc.children[0]) tc.children[0].remove();
        }
    };
})();

(function() {
    var apiSelect     = document.getElementById('apiSelect');
    var videoUrlInput = document.getElementById('videoUrlInput');
    var parseBtn      = document.getElementById('parseBtn');
    var pasteBtn      = document.getElementById('pasteBtn');
    var clearInputBtn = document.getElementById('clearInputBtn');
    var toastContainer= document.getElementById('toastContainer');
    var healthBarFill = document.getElementById('healthBarFill');
    var healthScoreText = document.getElementById('healthScoreText');

    var STORAGE_KEY_API    = 'vip_parser_selected_api';
    var STORAGE_KEY_URL    = 'vip_parser_last_url';
    var STORAGE_KEY_HEALTH = 'vip_parser_health_data';
    var PROBE_TIMEOUT      = 5000;
    var MAX_FALLBACK       = 3;
    var HEALTH_MAX_AGE     = 7 * 24 * 60 * 60 * 1000;

    // [数据源] 从 HTML select 元素构建，只收集真实接口（http开头且非禁用）
    var apiList = [];
    var apiDisplayNames = {};
    for (var i = 0; i < apiSelect.options.length; i++) {
        var opt = apiSelect.options[i];
        if (opt.value && opt.value !== 'auto' && !opt.disabled && opt.value.startsWith('http')) {
            apiList.push(opt.value);
        }
        if (opt.getAttribute('data-name')) {
            apiDisplayNames[opt.value] = opt.getAttribute('data-name');
        }
    }

    // [Loading 状态]
    var _isParsing = false;

    function setParsingState(loading) {
        _isParsing = loading;
        parseBtn.disabled = loading;
        parseBtn.textContent = loading ? '⏳ 探测中...' : '▶️ 智能解析';
    }

    // [探测 URL 构造]
    function getProbeUrl(apiUrl) {
        var base = apiUrl.split('?')[0];
        var pathPart = base.replace(/^https?:\/\/[^\/]+/, '');
        if (/\.\w{2,5}$/.test(pathPart)) {
            return base;
        }
        if (!base.endsWith('/')) base += '/';
        return base;
    }

    // 探测核心
    function probeApi(apiUrl, timeoutMs) {
        timeoutMs = timeoutMs || PROBE_TIMEOUT;
        var controller = new AbortController();
        var timer = setTimeout(function() { controller.abort(); }, timeoutMs);
        var start = Date.now();
        var probeUrl = getProbeUrl(apiUrl);

        return fetch(probeUrl, {
            method: 'HEAD',
            mode: 'no-cors',
            cache: 'no-store',
            signal: controller.signal
        }).then(function() {
            clearTimeout(timer);
            return { reachable: true, latency: Date.now() - start };
        }).catch(function() {
            clearTimeout(timer);
            // 超时/网络失败：统一记 timeoutMs，避免不可靠耗时影响健康评分
            return { reachable: false, latency: timeoutMs };
        });
    }

    // [健康数据管理：内存缓存 + 过期清理]
    var _healthCache = null;
    var _healthDirty = false;

    function loadHealthCache() {
        if (_healthCache !== null) return _healthCache;
        try {
            _healthCache = JSON.parse(localStorage.getItem(STORAGE_KEY_HEALTH)) || {};
        } catch(e) {
            _healthCache = {};
        }
        var now = Date.now();
        for (var key in _healthCache) {
            if (_healthCache.hasOwnProperty(key)) {
                var rec = _healthCache[key];
                if (!rec.timestamp || (now - rec.timestamp >= HEALTH_MAX_AGE)) {
                    delete _healthCache[key];
                    _healthDirty = true;
                }
            }
        }
        return _healthCache;
    }

    function flushHealthData() {
        if (_healthCache && _healthDirty) {
            try {
                localStorage.setItem(STORAGE_KEY_HEALTH, JSON.stringify(_healthCache));
            } catch(e) {}
            _healthDirty = false;
        }
    }

    function getHealthData() {
        return loadHealthCache();
    }

    function recordHealth(apiUrl, latencyMs, success) {
        var data = getHealthData();
        var prev = data[apiUrl] || { latency: 300, success: 1, timestamp: Date.now() };
        var alpha = 0.3;
        var newLatency, newSuccess;

        if (success) {
            newLatency = Math.round(prev.latency * (1 - alpha) + latencyMs * alpha);
            newSuccess = Math.min(prev.success + 1, 20);
        } else {
            newLatency = Math.round(prev.latency * 1.15);
            newSuccess = Math.max(prev.success - 3, 0);
        }

        data[apiUrl] = {
            latency: Math.min(newLatency, 3000),
            success: newSuccess,
            timestamp: Date.now()
        };
        _healthDirty = true;
        return data[apiUrl];
    }

    // [健康评分：无数据返回 null]
    function computeHealthScore(apiUrl) {
        var data = getHealthData();
        var rec = data[apiUrl];
        if (!rec) return null;

        var latFactor = Math.max(0, 1 - (rec.latency / 1500));
        var sucFactor = Math.min(1, rec.success / 15);
        var score = Math.round((latFactor * 0.5 + sucFactor * 0.5) * 100);
        return Math.min(100, Math.max(10, score));
    }

    function getApisRankedByHealth() {
        return apiList.slice().sort(function(a, b) {
            var sa = computeHealthScore(a);
            var sb = computeHealthScore(b);
            return (sb === null ? 0 : sb) - (sa === null ? 0 : sa);
        });
    }

    function getBestApiByHealth() {
        return getApisRankedByHealth()[0];
    }

    // UI 适配 null 分数
    function updateHealthUI(apiUrl) {
        var score = computeHealthScore(apiUrl);
        if (score === null) {
            healthBarFill.style.width = '0%';
            healthScoreText.textContent = '待评估';
            healthBarFill.style.background = 'var(--health-bar-bg)';
            return;
        }
        healthBarFill.style.width = score + '%';
        var level;
        if (score >= 75) level = '优秀';
        else if (score >= 50) level = '良好';
        else if (score >= 30) level = '一般';
        else level = '较差';
        healthScoreText.textContent = level + ' ' + score + '%';
        var hue = score * 1.2;
        healthBarFill.style.background = 'hsl(' + hue + ', 70%, 55%)';
    }

    function refreshCurrentHealthUI() {
        var targetApi = apiSelect.value === 'auto' ? getBestApiByHealth() : apiSelect.value;
        updateHealthUI(targetApi);
    }

    function updateClearBtnVisibility() {
        clearInputBtn.classList.toggle('visible', videoUrlInput.value.trim().length > 0);
    }

    // [Toast：严谨的最大数量控制]
    function __legacyToastUnused_video(msg, dur) {
        dur = dur || 2200;
        var t = document.createElement('div');
        t.className = 'toast';
        t.textContent = msg;
        toastContainer.appendChild(t);

        var timer = setTimeout(function() {
            if (t.parentNode) t.remove();
            timer = null;
        }, dur + 450);

        while (toastContainer.children.length > 3) {
            var oldest = toastContainer.children[0];
            if (oldest) oldest.remove();
        }
    }

    // [smartRepair：只对纯域名补 www.]
    function smartRepair(url) {
        var u = url.trim();
        if (!u) return u;
        if (!u.startsWith('http://') && !u.startsWith('https://')) {
            var hostPart = u.split('/')[0];
            var hasPath   = u.includes('/') && u.indexOf('/') < u.length - 1;
            var hasPort   = /:\d+/.test(hostPart);
            var isIP      = /^\d{1,3}(\.\d{1,3}){3}/.test(hostPart);
            if (!hasPath && !hasPort && !isIP && hostPart.includes('.') && !hostPart.startsWith('www.')) {
                u = 'www.' + u;
            }
            u = 'https://' + u;
        }
        return u;
    }

    // [输入校验]
    function isValidUrl(str) {
        try {
            var url = new URL(str);
            return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.length > 0;
        } catch(e) {
            return false;
        }
    }

    // [探测降级链]
    function selectReachableApi(apis, maxAttempts) {
        maxAttempts = maxAttempts || MAX_FALLBACK;
        var index = 0;
        function tryNext() {
            if (index >= apis.length || index >= maxAttempts) {
                return Promise.resolve(null);
            }
            var candidate = apis[index++];
            var name = apiDisplayNames[candidate] || candidate;
            __panelToast('video', '🔍 正在探测 ' + name + '...', 1200);
            return probeApi(candidate).then(function(result) {
                recordHealth(candidate, result.latency, result.reachable);
                if (result.reachable) {
                    return { apiUrl: candidate, result: result };
                }
                return tryNext();
            });
        }
        return tryNext();
    }

    function openWithApi(apiUrl, videoUrl) {
        var full = apiUrl + encodeURIComponent(videoUrl);
        window.open(full, '_blank', 'noopener,noreferrer');
    }

    // [核心操作：智能解析]
    function parseVideo() {
        if (_isParsing) { __panelToast('video', '⏳ 正在解析中，请稍候'); return; }

        var raw = videoUrlInput.value.trim();
        if (!raw) { __panelToast('video', '⚠️ 请粘贴视频链接'); videoUrlInput.focus(); return; }
        var finalUrl = smartRepair(raw);
        videoUrlInput.value = finalUrl;
        updateClearBtnVisibility();
        if (!isValidUrl(finalUrl)) {
            __panelToast('video', '⚠️ 链接无效，请输入正确的视频地址');
            return;
        }

        localStorage.setItem(STORAGE_KEY_URL, finalUrl);
        localStorage.setItem(STORAGE_KEY_API, apiSelect.value);
        setParsingState(true);

        if (apiSelect.value === 'auto') {
            var ranked = getApisRankedByHealth();
            selectReachableApi(ranked).then(function(found) {
                if (found) {
                    var name = apiDisplayNames[found.apiUrl] || found.apiUrl;
                    __panelToast('video', '✅ 通过 ' + name + ' 解析 (延迟 ' + found.result.latency + 'ms)');
                    openWithApi(found.apiUrl, finalUrl);
                } else {
                    __panelToast('video', '⚠️ 所有接口均不可达，尝试使用首选接口');
                    openWithApi(ranked[0], finalUrl);
                }
            }).catch(function() {
                __panelToast('video', '⚠️ 探测出错，使用首选接口');
                openWithApi(ranked[0], finalUrl);
            }).finally(function() {
                flushHealthData();
                refreshCurrentHealthUI();
                setParsingState(false);
            });

        } else {
            var chosenApi = apiSelect.value;
            var name = apiDisplayNames[chosenApi] || chosenApi;
            __panelToast('video', '🔍 正在探测 ' + name + '...', 1200);

            probeApi(chosenApi).then(function(result) {
                recordHealth(chosenApi, result.latency, result.reachable);
                if (result.reachable) {
                    __panelToast('video', '✅ 通过 ' + name + ' 解析 (延迟 ' + result.latency + 'ms)');
                } else {
                    __panelToast('video', '⚠️ ' + name + ' 探测超时，仍尝试解析');
                }
                openWithApi(chosenApi, finalUrl);
            }).catch(function() {
                __panelToast('video', '⚠️ 探测异常，仍尝试解析');
                openWithApi(chosenApi, finalUrl);
            }).finally(function() {
                flushHealthData();
                refreshCurrentHealthUI();
                setParsingState(false);
            });
        }
    }

    async function pasteFromClipboard() {
        try {
            if (navigator.clipboard && navigator.clipboard.readText) {
                var text = await navigator.clipboard.readText();
                if (text && text.trim()) {
                    videoUrlInput.value = text.trim();
                    updateClearBtnVisibility();
                    __panelToast('video', '📋 已粘贴');
                    videoUrlInput.focus();
                } else { __panelToast('video', '⚠️ 剪贴板为空'); }
            } else { __panelToast('video', '⚠️ 请手动粘贴'); videoUrlInput.focus(); }
        } catch (_) { __panelToast('video', '⚠️ 无法读取剪贴板'); videoUrlInput.focus(); }
    }

    function clearInput() {
        videoUrlInput.value = '';
        updateClearBtnVisibility();
        videoUrlInput.focus();
    }

    // 初始化
    function init() {
        var savedApi = localStorage.getItem(STORAGE_KEY_API);
        if (savedApi) {
            var exists = false;
            for (var j = 0; j < apiSelect.options.length; j++) {
                if (apiSelect.options[j].value === savedApi) {
                    apiSelect.selectedIndex = j;
                    exists = true;
                    break;
                }
            }
            // 若之前保存的接口已被删除，自动切换为智能感知
            if (!exists) {
                apiSelect.value = 'auto';
            }
        }
        var savedUrl = localStorage.getItem(STORAGE_KEY_URL);
        if (savedUrl) { videoUrlInput.value = savedUrl; updateClearBtnVisibility(); }

        refreshCurrentHealthUI();
        preProbeAll();
    }

    // 预探测：串行，结束后 flush
    function preProbeAll() {
        var idx = 0;
        function probeNext() {
            if (idx >= apiList.length) {
                flushHealthData();
                return;
            }
            var api = apiList[idx++];
            probeApi(api).then(function(result) {
                recordHealth(api, result.latency, result.reachable);
            }).finally(function() {
                refreshCurrentHealthUI();
                setTimeout(probeNext, 200);
            });
        }
        probeNext();
    }

    // 事件绑定
    parseBtn.addEventListener('click', parseVideo);
    pasteBtn.addEventListener('click', pasteFromClipboard);
    clearInputBtn.addEventListener('click', clearInput);

    apiSelect.addEventListener('change', function() {
        var val = apiSelect.value;
        localStorage.setItem(STORAGE_KEY_API, val);
        refreshCurrentHealthUI();
    });

    videoUrlInput.addEventListener('input', updateClearBtnVisibility);
    videoUrlInput.addEventListener('keydown', function(e) {
        if (e.key === 'Enter') { e.preventDefault(); parseVideo(); }
        if ((e.ctrlKey || e.metaKey) && e.key === 'v') setTimeout(updateClearBtnVisibility, 80);
    });
    videoUrlInput.addEventListener('paste', function() { setTimeout(updateClearBtnVisibility, 60); });

    document.addEventListener('keydown', function(e) {
        if (e.key === 'P' && e.ctrlKey && e.shiftKey) { e.preventDefault(); parseVideo(); }
        if (e.key === 'V' && e.ctrlKey && e.shiftKey) { e.preventDefault(); pasteFromClipboard(); }
    });

    window.addEventListener('beforeunload', flushHealthData);

    init();

    // ===== 自定义接口下拉（接管原生 select 的展示与交互） =====
    var apiDropdown = document.getElementById('apiDropdown');
    var apiDropdownTrigger = document.getElementById('apiDropdownTrigger');
    var apiDropdownLabel = document.getElementById('apiDropdownLabel');
    var apiDropdownMenu = document.getElementById('apiDropdownMenu');

    function updateDropdownLabel() {
        var sel = apiSelect.options[apiSelect.selectedIndex];
        apiDropdownLabel.textContent = sel ? sel.textContent : '🧠 智能感知';
    }

    apiDropdownTrigger.addEventListener('click', function(e) {
        e.stopPropagation();
        // 点击下拉框任意位置即可展开/收起(不再限定箭头热区)
        var isOpen = apiDropdown.classList.contains('open');
        var next = !isOpen;
        apiDropdown.classList.toggle('open', next);
        apiDropdownTrigger.setAttribute('aria-expanded', next ? 'true' : 'false');
        if (next) {
            var items = apiDropdownMenu.querySelectorAll('.api-option');
            for (var i = 0; i < items.length; i++) {
                items[i].classList.toggle('active', items[i].getAttribute('data-value') === apiSelect.value);
            }
            // 先渲染一帧再定位(部分移动浏览器 fixed+样式应用有延迟,避免错位/截断)
            requestAnimationFrame(function() { positionApiDropdownMenu(); });
        }
    });

    // 菜单 fixed 定位于视口坐标：脱离窗格 overflow:hidden 裁剪，按内容实际高度完整展开
    function positionApiDropdownMenu() {
        var trigRect = apiDropdownTrigger.getBoundingClientRect();
        var menu = apiDropdownMenu;
        var vw = window.innerWidth, vh = window.innerHeight;
        // 保险: 确保菜单自身无 transform 残留(transform 会使其脱离视口坐标系)
        menu.style.transform = "none";

        // —— 宽度：与触发器严格等宽(左右边缘精确对齐),仅极窄屏兜底收窄 ——
        var maxW = vw - 12;
        var estW = trigRect.width;
        if (trigRect.left + estW > maxW) {
            estW = Math.max(120, maxW - trigRect.left);      // 超宽(极窄屏)才收窄
        }
        menu.style.width = estW + 'px';
        menu.style.left = trigRect.left + 'px';

        // —— 高度：重置后测内容真实高度(此时 display:block 已生效,测量准确) ——
        menu.style.maxHeight = '';
        menu.style.top = 'auto';
        menu.style.bottom = 'auto';
        var contentH = menu.scrollHeight;
        var spaceBelow = vh - trigRect.bottom - 12;
        var spaceAbove = trigRect.top - 12;

        if (spaceBelow >= contentH) {
            menu.style.top = (trigRect.bottom + 6) + 'px';   // A: 下方足够 → 向下完整展开
        } else if (spaceAbove >= contentH) {
            menu.style.bottom = (vh - trigRect.top + 10) + 'px'; // B: 上方足够 → 向上完整展开
        } else if (spaceAbove > spaceBelow) {
            menu.style.bottom = (vh - trigRect.top + 10) + 'px';
            menu.style.maxHeight = spaceAbove + 'px';        // C: 上方较大 → 向上限高滚动
        } else {
            menu.style.top = (trigRect.bottom + 6) + 'px';
            menu.style.maxHeight = spaceBelow + 'px';        // D: 下方较大 → 向下限高滚动
        }
    }

    apiDropdownMenu.addEventListener('click', function(e) {
        var copyBtn = e.target.closest ? e.target.closest('.api-copy-btn') : null;
        if (copyBtn) {
            var url = copyBtn.getAttribute('data-url');
            if (url) copyApiUrl(url);
            return;
        }
        var li = e.target.closest ? e.target.closest('.api-option') : null;
        if (!li) return;
        apiSelect.value = li.getAttribute('data-value');
        apiSelect.dispatchEvent(new Event('change'));
        updateDropdownLabel();
        apiDropdown.classList.remove('open');
        apiDropdownTrigger.setAttribute('aria-expanded', 'false');
    });

    document.addEventListener('click', function(e) {
        if (apiDropdown && !apiDropdown.contains(e.target)) {
            apiDropdown.classList.remove('open');
            apiDropdownTrigger.setAttribute('aria-expanded', 'false');
        }
    });

    // 页面滚动/窗口缩放时 fixed 菜单会与触发器错位，直接收起
    function closeApiDropdown() {
        apiDropdown.classList.remove('open');
        apiDropdownTrigger.setAttribute('aria-expanded', 'false');
    }
    window.addEventListener('scroll', closeApiDropdown, { passive: true });
    window.addEventListener('resize', closeApiDropdown);

    function copyApiUrl(text) {
        function ok() { __panelToast('video', '✅ 已复制接口链接'); }
        function fail() { __panelToast('video', '❌ 复制失败，请手动复制'); }
        if (navigator.clipboard && window.isSecureContext) {
            navigator.clipboard.writeText(text).then(ok, function() { fallbackCopy(text, ok, fail); });
        } else {
            fallbackCopy(text, ok, fail);
        }
    }
    function fallbackCopy(text, ok, fail) {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); ok(); }
        catch (e) { fail(); }
        document.body.removeChild(ta);
    }

    updateDropdownLabel();

    window.vipParser = {
        parse: parseVideo, paste: pasteFromClipboard, clear: clearInput,
        getCurrentApi: function() { return apiSelect.value === 'auto' ? getBestApiByHealth() : apiSelect.value; },
        setVideoUrl: function(url) { videoUrlInput.value = url; updateClearBtnVisibility(); },
        getVideoUrl: function() { return videoUrlInput.value.trim(); },
        setApi: function(apiUrl) {
            for (var k = 0; k < apiSelect.options.length; k++) {
                if (apiSelect.options[k].value === apiUrl) {
                    apiSelect.selectedIndex = k;
                    updateDropdownLabel();
                    localStorage.setItem(STORAGE_KEY_API, apiUrl);
                    refreshCurrentHealthUI();
                    return true;
                }
            }
            return false;
        }
    };
})();

// ===== 暗色模式 + 返回顶部 =====

(function() {

    // ===== 浅/深双主题切换（Win11 Fluent 双主题，2026-09-09 解禁） =====
    function applyTheme(mode) {
        var isDark = mode === 'dark';
        document.body.classList.toggle('dark', isDark);
        document.body.classList.toggle('light', !isDark);
        localStorage.setItem('wallpaper_theme', mode);
    }

    function initTheme() {
        var saved = localStorage.getItem('wallpaper_theme');
        if (saved) { applyTheme(saved); return; }
        applyTheme(window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    }

    // 系统主题变化：未手动设置时跟随系统
    if (window.matchMedia) {
        window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function(e) {
            if (!localStorage.getItem('wallpaper_theme')) {
                applyTheme(e.matches ? 'dark' : 'light');
            }
        });
    }

    // 🌓 主题切换（Win11 双主题，2026-09-09 复活）
    themeToggle.addEventListener('click', function() {
        applyTheme(document.body.classList.contains('dark') ? 'light' : 'dark');
    });

    // ===== 返回顶部 + 圆形滚动进度条 =====
    var backToTop = document.getElementById('backToTop');
    var progressRing = document.getElementById('progressRing');
    var RING_LEN = 2 * Math.PI * 16; // 半径16的周长 ≈ 100.53

    function updateScrollProgress() {
        var scrollTop = window.pageYOffset || document.documentElement.scrollTop || 0;
        var max = document.documentElement.scrollHeight - window.innerHeight;
        var pct = max > 0 ? Math.min(scrollTop / max, 1) : 0;
        progressRing.style.strokeDashoffset = (RING_LEN * (1 - pct)).toFixed(2);
    }

    backToTop.addEventListener('click', function() {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    window.addEventListener('scroll', updateScrollProgress, { passive: true });
    window.addEventListener('resize', updateScrollProgress);
    updateScrollProgress();

    initTheme();
})();


// ===== 支付宝到账音效 =====

(function() {
    var amountInput   = document.getElementById('receiptAmount');
    var clearAmountBtn = document.getElementById('receiptClearBtn');
    var playBtn       = document.getElementById('receiptPlayBtn');
    var randomBtn     = document.getElementById('receiptRandomBtn');
    var downloadBtn   = document.getElementById('receiptDownloadBtn');

    var ASSET_BASE = 'audio/alipay/';
    var BEGIN = [ASSET_BASE + 'diaoluo_da.mp3', ASSET_BASE + 'tts_success.mp3'];
    var END   = [ASSET_BASE + 'tts_yuan.mp3'];

    // 音素 token 枚举：0-9 数字，10+ 位词
    var T = { D0:0, D1:1, D2:2, D3:3, D4:4, D5:5, D6:6, D7:7, D8:8, D9:9,
              Dian:10, Shi:11, Bai:12, Qian:13, Wan:14, Yi:15 };
    var TOK_FILE = { 10:'dot', 11:'ten', 12:'hundred', 13:'thousand', 14:'ten_thousand', 15:'ten_million' };

    // ===== 金额 → 中文读法音素序列（与原站算法一致） =====
    function needsZero(a, prev) {
        var any = false;
        for (var i = 0; i < prev.length; i++) if (prev[i] > 0) any = true;
        return any && a > 0 && a < 1000;
    }

    // 0~9999 的语块读法
    function groupToTokens(a) {
        if (a >= 10000 || a < 0) throw 'value out of range';
        var d = [1000, 100, 10, 1].map(function(f) { return Math.floor(a / f) % 10; });
        var out = [];
        if (d[0] !== T.D0) out.push(d[0], T.Qian);                        // 千
        if (d[1] !== T.D0) out.push(d[1], T.Bai);                         // 百
        else if (d[0] !== T.D0 && !(d[2] === T.D0 && d[3] === T.D0)) out.push(T.D0);  // 百位补零
        if (d[2] === T.D1 && d[1] === T.D0) out.push(T.Shi);              // "一十" → "十"
        else if (d[2] !== T.D0) out.push(d[2], T.Shi);
        else if (d[1] !== T.D0 && d[3] !== T.D0) out.push(T.D0);          // 十位补零
        if (!(d[3] === T.D0 && d.filter(function(x) { return x === T.D0; }).length !== d.length)) out.push(d[3]);
        return out;
    }

    function amountToTokens(amount) {
        if (Math.floor(100 * amount) === 0) return [T.D0];
        if (amount < 0 || amount > 999999999999.99) throw '金额超出范围';
        var t = Math.floor(amount);
        var cents = Math.round(100 * amount) % 100;
        var parts = {
            yi: Math.floor(t / 1e8),
            wan: Math.floor(t / 1e4) % 1e4,
            yuan: t % 1e4,
            jiao: Math.floor(cents / 10),
            fen: cents % 10
        };
        var g = {};
        ['yi', 'wan', 'yuan', 'jiao', 'fen'].forEach(function(k) { g[k] = groupToTokens(parts[k]); });
        var out = [];
        if (parts.yi > 0) { out.push.apply(out, g.yi); out.push(T.Yi); }
        if (needsZero(parts.wan, [parts.yi])) out.push(T.D0);
        if (parts.wan > 0) { out.push.apply(out, g.wan); out.push(T.Wan); }
        if (needsZero(parts.yuan, [parts.yi, parts.wan])) out.push(T.D0);
        if (parts.yuan > 0 || parts.jiao > 0 || parts.fen > 0) out.push.apply(out, g.yuan);
        if (parts.jiao > 0 || parts.fen > 0) {
            out.push(T.Dian);
            out.push.apply(out, g.jiao);
            if (parts.fen > 0) out.push.apply(out, g.fen);
        }
        return out;
    }

    // 音素 token → 音频文件
    function fileForToken(tok) {
        if (tok >= 0 && tok <= 9) return ASSET_BASE + 'tts_' + tok + '.mp3';
        var name = TOK_FILE[tok];
        if (name) return ASSET_BASE + 'tts_' + name + '.mp3';
        throw 'invalid token ' + tok;
    }

    function sequenceFor(amount) {
        var urls = BEGIN.slice();
        amountToTokens(amount).forEach(function(tok) { urls.push(fileForToken(tok)); });
        urls.push.apply(urls, END);
        return urls;
    }

    // ===== 音频加载缓存 =====
    var ctx = null;
    var cache = {};
    var inflight = {};

    function getCtx() {
        if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
        if (ctx.state === 'suspended') ctx.resume();
        return ctx;
    }

    function fetchDecode(u, c) {
        if (cache[u]) return Promise.resolve(cache[u]);
        if (!inflight[u]) {
            inflight[u] = fetch(u).then(function(r) { return r.arrayBuffer(); })
                .then(function(buf) { return c.decodeAudioData(buf); })
                .then(function(ab) { cache[u] = ab; delete inflight[u]; return ab; })
                .catch(function(e) { delete inflight[u]; throw e; });
        }
        return inflight[u];
    }

    function loadBuffers(urls) {
        var c = getCtx();
        return Promise.all(urls.map(function(u) { return fetchDecode(u, c); }));
    }

    // ===== 预载加速：不抢首屏，首次交互或页面空闲后再预取并解码全部音素（约71KB） =====
    var preloadStarted = false;
    function preloadAllAudio() {
        if (preloadStarted) return;
        preloadStarted = true;
        try {
            var c = getCtx();
            var urls = BEGIN.slice();
            for (var i = 0; i <= 9; i++) urls.push(ASSET_BASE + 'tts_' + i + '.mp3');
            ['dot', 'ten', 'hundred', 'thousand', 'ten_thousand', 'ten_million']
                .forEach(function(n) { urls.push(ASSET_BASE + 'tts_' + n + '.mp3'); });
            urls.push.apply(urls, END);
            urls.forEach(function(u) {
                fetchDecode(u, c).catch(function() {});   // 失败不影响，点击时仍有懒加载兜底
            });
        } catch (e) { /* 忽略：点击播放时走 getCtx + 懒加载 */ }
    }
    (function() {
        var trigger = function() { preloadAllAudio(); };
        document.addEventListener('pointerdown', trigger, { once: true, passive: true });
        document.addEventListener('keydown', trigger, { once: true });
        var idle = window.requestIdleCallback
            ? function(fn) { window.requestIdleCallback(fn, { timeout: 5000 }); }
            : function(fn) { setTimeout(fn, 2500); };
        idle(function() { setTimeout(preloadAllAudio, 1200); });
    })();

    // ===== 播放 =====
    var _activeSources = [];   // 当前在播的音源，新播放前先停掉旧的，杜绝重叠

    function stopActiveSources() {
        _activeSources.forEach(function(s) {
            try { s.stop(); } catch (e) {}
        });
        _activeSources = [];
    }

    // 确保 AudioContext 真正处于 running 状态（resume 是异步的，必须等它生效再取 currentTime）
    function ensureRunning(c) {
        if (c.state === 'running') return Promise.resolve();
        return c.resume();
    }

    function schedulePlayback(urls, c) {
        stopActiveSources();              // 掐掉旧音源，防止连点/并发导致声音重叠
        var t = c.currentTime + 0.06;     // 此时 context 已 running，currentTime 可靠
        var total = 0;
        urls.forEach(function(u) {
            var src = c.createBufferSource();
            src.buffer = cache[u];
            src.connect(c.destination);
            src.start(t);
            _activeSources.push(src);
            total += cache[u].duration;
            t += cache[u].duration;
        });
        return total * 1000;
    }

    function playMoney(amount) {
        var urls = sequenceFor(amount);
        return loadBuffers(urls).then(function() {
            var c = getCtx();
            return ensureRunning(c).then(function() {
                return schedulePlayback(urls, c);
            });
        }).catch(function() {
            stopActiveSources();          // 回退播放前也停掉旧音源
            // 回退：file:// 等无法 fetch 解码的环境，用 Audio 元素顺序播放
            return new Promise(function(resolve, reject) {
                var i = 0;
                var total = 0;
                function next() {
                    if (i >= urls.length) { resolve(total * 1000); return; }
                    var a = new Audio(urls[i]);
                    a.play().then(function() {
                        total += 0.4;
                        a.onended = function() { i++; next(); };
                    }).catch(function(e) { reject(e); });
                }
                next();
            });
        });
    }

    // ===== WAV 编码（与原站一致：WAV 数据 + .mp3 命名） =====
    function wavEncode(buffer) {
        var numCh = 1;
        var rate = buffer.sampleRate;
        var data = buffer.getChannelData(0);
        var len = data.length;
        var out = new ArrayBuffer(44 + len * 2);
        var v = new DataView(out);
        function wStr(off, s) { for (var i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i)); }
        wStr(0, 'RIFF'); v.setUint32(4, 36 + len * 2, true); wStr(8, 'WAVE');
        wStr(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, numCh, true);
        v.setUint32(24, rate, true); v.setUint32(28, rate * numCh * 2, true);
        v.setUint16(32, numCh * 2, true); v.setUint16(34, 16, true);
        wStr(36, 'data'); v.setUint32(40, len * 2, true);
        var off = 44;
        for (var i = 0; i < len; i++) {
            var s = Math.max(-1, Math.min(1, data[i]));
            v.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
            off += 2;
        }
        return out;
    }

    function downloadMoney(amount) {
        var urls = sequenceFor(amount);
        return loadBuffers(urls).then(function() {
            var total = 0;
            urls.forEach(function(u) { total += cache[u].duration; });
            var offCtx = new OfflineAudioContext(1, Math.ceil(total * 44100), 44100);
            var t = 0;
            urls.forEach(function(u) {
                var src = offCtx.createBufferSource();
                src.buffer = cache[u];
                src.connect(offCtx.destination);
                src.start(t);
                t += cache[u].duration;
            });
            return offCtx.startRendering().then(function(rendered) {
                var blob = new Blob([wavEncode(rendered)], { type: 'audio/mp3' });
                var name = 'alipay_' + amount.toFixed(2).replace('.', '_') + '.mp3';
                var a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = name;
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(function() { URL.revokeObjectURL(a.href); }, 5000);
                return name;
            });
        });
    }

    // ===== UI =====
    function __legacyToastUnused_receipt(msg) {
        var tc = document.getElementById('toastContainer');
        var el = document.createElement('div');
        el.className = 'toast';
        el.textContent = msg;
        tc.appendChild(el);
        setTimeout(function() { if (el.parentNode) el.remove(); }, 2650);
        while (tc.children.length > 3) tc.children[0].remove();
    }

    function parseAmount() {
        var v = parseFloat(amountInput.value);
        if (isNaN(v) || v <= 0 || v > 999999999999.99) {
            __panelToast('receipt', '⚠️ 请输入正确的金额（大于 0）');
            return null;
        }
        return Math.round(v * 100) / 100;
    }

    function renderAmount(amount) {
        amountInput.value = amount.toFixed(2);
        updateAmountClearVisible();
    }

    function updateAmountClearVisible() {
        if (!clearAmountBtn) return;
        clearAmountBtn.classList.toggle('visible', amountInput.value.trim().length > 0);
    }

    var _busy = false;   // 防止播放/下载并发导致声音重叠或渲染冲突

    playBtn.addEventListener('click', function() {
        if (_busy) { __panelToast('receipt', '⏳ 正在处理中，请稍候'); return; }
        var amount = parseAmount();
        if (amount === null) return;
        _busy = true;
        renderAmount(amount);
        __panelToast('receipt', '🔊 正在播放 ¥' + amount.toFixed(2));   // 点击即反馈，播放结束后不再提示
        playMoney(amount).then(function() {
            _busy = false;
        }, function(e) {
            _busy = false;
            __panelToast('receipt', '⚠️ 音效加载失败: ' + e.message);
        });
    });

    randomBtn.addEventListener('click', function() {
        if (_busy) { __panelToast('receipt', '⏳ 正在处理中，请稍候'); return; }
        /* 随机范围限定十万以内：0.01 ~ 100,000.00 */
        var amount = Math.round(10000000 * Math.random()) / 100;
        if (amount < 0.01) amount = 0.01;
        renderAmount(amount);
        __panelToast('receipt', '🎲 已生成 ¥' + amount.toFixed(2) + '，点击播放');
    });

    downloadBtn.addEventListener('click', function() {
        if (_busy) { __panelToast('receipt', '⏳ 正在处理中，请稍候'); return; }
        var amount = parseAmount();
        if (amount === null) return;
        _busy = true;
        renderAmount(amount);
        downloadMoney(amount).then(function(name) {
            _busy = false;
            __panelToast('receipt', '✅ 已生成并下载 ' + name);
        }, function(e) {
            _busy = false;
            __panelToast('receipt', '⚠️ 生成失败: ' + e.message);
        });
    });

    // 输入框过滤：只允许数字和一个小数点，小数最多 2 位、整数最多 12 位
    function sanitizeAmount(v) {
        v = v.replace(/[^\d.]/g, '');                        // 去掉非数字、非小数点
        var dot = v.indexOf('.');
        if (dot !== -1) {
            var intPart = v.slice(0, dot).replace(/\./g, '');          // 只留第一个小数点前的整数
            var decPart = v.slice(dot + 1).replace(/\./g, '').slice(0, 2);  // 小数最多 2 位
            if (intPart.length > 12) intPart = intPart.slice(0, 12);
            v = intPart + '.' + decPart;
        } else if (v.length > 12) {
            v = v.slice(0, 12);
        }
        return v;
    }

    amountInput.addEventListener('input', function() {
        var cleaned = sanitizeAmount(this.value);
        if (cleaned !== this.value) this.value = cleaned;
        updateAmountClearVisible();
    });

    clearAmountBtn.addEventListener('click', function() {
        amountInput.value = '';
        updateAmountClearVisible();
        amountInput.focus();
    });
    updateAmountClearVisible();

    amountInput.addEventListener('keydown', function(e) {
        if (e.key === 'Enter') { e.preventDefault(); playBtn.click(); }
    });

    window.receiptGen = {
        play: playMoney,
        download: downloadMoney,
        parse: parseAmount
    };
})();

/* ============================================================
   平铺导航路由：三个功能窗格，点标题栏展开/收起
   ============================================================ */
(function() {
    'use strict';

    var SECS = ['video', 'receipt', 'act'];

    function scrollToSec(id) {
        var el = document.getElementById('sec-' + id);
        if (!el) return;
        el.classList.remove('collapsed');        // 收起态下先恢复展开再滚动
        var fb = el.querySelector('.tb-fold-btn');
        if (fb) fb.textContent = '− 点此收起';           // 同步折叠按钮符号
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function parseHash() {
        var h = location.hash.replace(/^#\/?/, '');
        return SECS.indexOf(h) !== -1 ? h : '';
    }

    // 平铺折叠：点标题栏在 展开/收起 之间切换（2026-10 定稿：右上角窗控三件套已退役）
    SECS.forEach(function(id) {
        var el = document.getElementById('sec-' + id);
        if (!el) return;
        // 折叠/展开仅在右上角小按钮上触发(整条标题栏不再响应,防误触)
        var foldBtn = el.querySelector('.tb-fold-btn');
        if (foldBtn) {
            // 初始化: 按窗格实际状态设置按钮文字, 避免 HTML 写死与状态不符
            foldBtn.textContent = el.classList.contains('collapsed') ? '+ 点此展开' : '− 点此收起';
            foldBtn.addEventListener('click', function(e) {
                e.stopPropagation();
                el.classList.toggle('collapsed');
                foldBtn.textContent = el.classList.contains('collapsed') ? '+ 点此展开' : '− 点此收起';
            });
        }
    });

    // hash 直达（#/video 等）：滚动到对应窗格
    window.addEventListener('hashchange', function() {
        var id = parseHash();
        if (id) scrollToSec(id);
    });
    window.addEventListener('popstate', function() {
        var id = parseHash();
        if (id) scrollToSec(id);
    });

    // 初始：带 hash 直达对应窗格
    var initId = parseHash();
    if (initId) scrollToSec(initId);
})();
// ===== 操作日志打字机：逐行推复古 FTP 报文 =====
(function() {
    'use strict';

    // 打字机日志：窗格就绪时逐行推出提示
    var LOG_POOL = {
        video: [
            '> 就绪：粘贴视频链接即可开始解析'
        ],
        receipt: [
            '> 就绪：输入金额按下播放'
        ],
    };

    // 页面加载后两块日志错峰自动播放
    ['video', 'receipt'].forEach(function(id, idx) {
        setTimeout(function() {
            var body = document.querySelector('.ftp-log-body[data-log="' + id + '"]');
            if (!body) return;
            var lines = LOG_POOL[id] || [];
            var i = 0;
            (function typeNext() {
                if (i >= lines.length) return;
                var div = document.createElement('div');
                div.textContent = lines[i];
                body.appendChild(div);
                body.scrollTop = body.scrollHeight;
                while (body.children.length > 4) body.removeChild(body.firstChild);
                i++;
                setTimeout(typeNext, 260);
            })();
        }, 900 + idx * 900);
    });
})();


// ===== 面板日志通道：提示直接打进对应窗格的操作日志 =====
window.logToPanel = function(tag, html) {
    var body = document.querySelector('.ftp-log-body[data-log="' + tag + '"]');
    if (!body) return;
    var d = new Date(), p2 = function(n) { return (n < 10 ? '0' : '') + n; };
    var ts = '[' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds()) + '] ';
    var line = document.createElement('div');
    line.className = 'ftp-log-line';
    line.innerHTML = '<span class="ftp-log-time">' + ts + '</span>' + html;
    body.appendChild(line);
    body.scrollTop = body.scrollHeight;
    // 操作日志只保留最近 50 条,超出自动移除最旧的,防止面板无界增长
    while (body.children.length > 4) body.removeChild(body.firstChild);
};
// 各功能模块的提示统一打进对应操作日志
// 剪贴板统一工具：优先 navigator.clipboard，降级 execCommand
window.__copyToClipboard = function(text, ok, fail) {
    function legacy() {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try { document.execCommand('copy'); if (ok) ok(); } catch (e) { if (fail) fail(); }
        document.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function() { if (ok) ok(); }).catch(legacy);
    } else legacy();
};
window.__panelToast = function(tag, msg) {
    var safe = String(msg).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    window.logToPanel(tag, safe);
};

// ===== Windows 激活小抄：命令一键复制 =====
(function() {
    // 按 data-copy 目标分派提示：dl* 是下载链接（别粘进 shell），cmdKms 是 CMD（&& 在 PS5.1 不合法），其余是 PowerShell
    function copyHintFor(id) {
        if (id.indexOf('dl') === 0) return '🔗 链接已复制，粘贴到浏览器地址栏下载';
        if (id === 'cmdKms' || id === 'cmdOwnCmd') return '📋 命令已复制，粘贴到管理员 CMD 执行';
        return '📋 命令已复制，粘贴到管理员 PowerShell 执行';
    }
    var btns = document.querySelectorAll('.act-copy');
    for (var i = 0; i < btns.length; i++) {
        (function(btn) {
            btn.addEventListener('click', function() {
                var id = btn.getAttribute('data-copy');
                var codeEl = document.getElementById(id);
                if (!codeEl) return;
                window.__copyToClipboard(codeEl.textContent.trim(), function() {
                    showToast(copyHintFor(id));
                }, function() {
                    showToast('❌ 复制失败，请手动选中复制');
                });
            });
        })(btns[i]);
    }
})();
