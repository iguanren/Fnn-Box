// EdgeOne Pages Middleware
// 根路径按「客户端类型」分流，兼顾各版本 PowerShell 与 CMD：
//   - PowerShell 5.1 / 6 / 7 / pwsh：irm https://fnn.kdns.fr | iex → 中文 loader（UTF-8）
//   - CMD：curl.exe -sL https://fnn.kdns.fr -o "%TEMP%\fnn.ps1" && powershell -NoProfile -ExecutionPolicy Bypass -File "%TEMP%\fnn.ps1" → 纯 ASCII loader
//     （PowerShell 5.1 从管道读 stdin 是逐行执行且按 GBK 解码，多行块与 UTF-8 中文都会坏，故改用 -File + 纯 ASCII 版）
//   - 浏览器 / 爬虫：正常返回网站首页 index.html
export function middleware(context) {
  const { request, next } = context;
  const url = new URL(request.url);

  // 旧路径与大小写变体统一 301 到根目录 /314.cmd，避免书签/命令失效
  var lowerPath = url.pathname.toLowerCase();
  if (url.pathname !== '/314.cmd' &&
      (lowerPath === '/314.cmd' || lowerPath === '/v314.cmd' ||
       lowerPath === '/mas/v314.cmd' || lowerPath === '/mas/mas_aio_zh_gbk_v314.cmd')) {
    return Response.redirect(url.origin + '/314.cmd', 301);
  }

  // EdgeOne 会把所有路径都送进来（不认 matcher 导出），这里手动过滤
  if (url.pathname !== '/') return next();

  const ua = (request.headers.get('user-agent') || '').toLowerCase();
  const accept = (request.headers.get('accept') || '').toLowerCase();

  // 常见命令行下载器/脚本宿主：Windows PowerShell、PowerShell 7、curl、wget、BITS、certutil、WinHTTP 等
  const cliUa = /powershell|pwsh|curl|wget|bitsadmin|certutil|winhttp|microsoft-cryptoapi|microsoft bits|libwww-perl|python-urllib/i.test(ua);
  // 浏览器请求一定会带 text/html；命令行工具通常是 */* 或空
  const browserLike = accept.includes('text/html') || ua.includes('mozilla/');
  const isPowerShell = /powershell|pwsh/i.test(ua);

  if (cliUa || !browserLike) {
    const origin = url.origin;
    const masUrl = origin + '/314.cmd';
    const cmdUsage = 'curl.exe -sL ' + origin + ' -o "%TEMP%\\fnn.ps1" && powershell -NoProfile -ExecutionPolicy Bypass -File "%TEMP%\\fnn.ps1"';
    const psUsage = 'irm https://' + url.host + ' | iex';

    const lines = isPowerShell ? [
      '# MAS Chinese Activation Script Loader (v3.14)',
      '# Usage (PowerShell 5.1 / 6 / 7): ' + psUsage,
      '# Usage (CMD): ' + cmdUsage,
      '',
      '# TLS 1.2 for Windows 8.1 / PowerShell 4.0 and older',
      'try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch {}',
      '',
      'Write-Host "正在下载 MAS 中文版脚本 (v3.14)..." -ForegroundColor Cyan',
      '$tmp = Join-Path $env:TEMP ("MAS_" + [guid]::NewGuid().ToString("N") + ".cmd")',
      'try {',
      '    Invoke-WebRequest -Uri "' + masUrl + '" -OutFile $tmp -UseBasicParsing -ErrorAction Stop',
      '    if (-not (Test-Path $tmp)) { throw "文件下载后即消失，多半被 Windows 安全中心/杀毒软件隔离（MAS 属常见误报）" }',
      '    if ((Get-Item $tmp).Length -lt 100000) { throw "下载到的文件不完整（可能被网络拦截页替换），请重试" }',
      '    Write-Host "下载完成，正在启动脚本..." -ForegroundColor Green',
      '    $cmdArgs = "/c chcp 936 >nul && `"$tmp`""',
      '    Start-Process -FilePath $env:ComSpec -ArgumentList $cmdArgs -Wait',
      '} catch {',
      '    Write-Host ("下载 MAS 失败: " + $_.Exception.Message) -ForegroundColor Red',
      '    Write-Host "请检查网络后重试；若网络正常却反复失败，请打开「Windows 安全中心 - 病毒和威胁防护 - 保护历史记录」查看是否被隔离，恢复文件并添加排除项后再试。" -ForegroundColor Yellow',
      '    Write-Host "或手动访问 ' + masUrl + '" -ForegroundColor Yellow',
      '} finally {',
      '    Remove-Item $tmp -Force -ErrorAction SilentlyContinue',
      '}'
    ] : [
      '# MAS Chinese Activation Script Loader (v3.14) - ASCII build for CMD pipe',
      '# Usage (CMD): ' + cmdUsage,
      '# Usage (PowerShell): ' + psUsage,
      '',
      '# TLS 1.2 for Windows 8.1 / PowerShell 4.0 and older',
      'try { [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12 } catch {}',
      '',
      'Write-Host "Downloading MAS Chinese activation script (v3.14)..." -ForegroundColor Cyan',
      '$tmp = Join-Path $env:TEMP ("MAS_" + [guid]::NewGuid().ToString("N") + ".cmd")',
      'try {',
      '    Invoke-WebRequest -Uri "' + masUrl + '" -OutFile $tmp -UseBasicParsing -ErrorAction Stop',
      '    if (-not (Test-Path $tmp)) { throw "File disappeared after download - likely quarantined by Windows Security / antivirus (MAS is a common false positive)" }',
      '    if ((Get-Item $tmp).Length -lt 100000) { throw "Downloaded file is incomplete (possibly replaced by a network block page), please retry" }',
      '    Write-Host "Download complete, launching script..." -ForegroundColor Green',
      '    $cmdArgs = "/c chcp 936 >nul && `"$tmp`""',
      '    Start-Process -FilePath $env:ComSpec -ArgumentList $cmdArgs -Wait',
      '} catch {',
      '    Write-Host ("Failed to download MAS: " + $_.Exception.Message) -ForegroundColor Red',
      '    Write-Host "If your network is fine but it keeps failing, open Windows Security - Virus and threat protection - Protection history, restore the quarantined file and add an exclusion, then retry." -ForegroundColor Yellow',
      '    Write-Host "Or manually visit ' + masUrl + '" -ForegroundColor Yellow',
      '} finally {',
      '    Remove-Item $tmp -Force -ErrorAction SilentlyContinue',
      '}'
    ];
    const loader = lines.join('\r\n') + '\r\n';

    return new Response(loader, {
      status: 200,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        'Vary': 'User-Agent'
      }
    });
  }

  const res = next();
  try {
    const vary = res.headers.get('Vary');
    if (!vary) res.headers.set('Vary', 'User-Agent');
    else if (!/user-agent/i.test(vary)) res.headers.set('Vary', vary + ', User-Agent');
  } catch (e) {}
  return res;
}
