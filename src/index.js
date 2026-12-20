// CCO 快捷导航站 — Cloudflare Worker + D1
// 前台：所有人可看、可搜索、点卡片直达；右上角登录进后台增删改分组与站点。
// 管理员账号/密码/会话密钥来自 Worker 变量 AUTH_USERNAME / AUTH_PASSWORD / AUTH_SECRET，不写进代码仓库。

const SEED = [
  ['常用工具', '🧰', '每天都会打开的网站', [['百度', 'https://www.baidu.com/', '中文搜索引擎'], ['有道翻译', 'https://www.youdao.com/', '查词、翻译、听发音']]],
  ['AI 工具', '🤖', '问答、写作与创作助手', [['ChatGPT', 'https://chatgpt.com/', '对话式 AI 助手'], ['DeepSeek', 'https://chat.deepseek.com/', '深度求索智能助手']]],
  ['学习资源', '📚', '课程、百科与知识社区', [['知乎', 'https://www.zhihu.com/', '问答社区与专栏文章'], ['中国大学MOOC', 'https://www.icourse163.org/', '高校在线课程平台']]],
  ['影音娱乐', '🎬', '视频、音乐与放松时刻', [['哔哩哔哩', 'https://www.bilibili.com/', '弹幕视频与学习社区'], ['YouTube', 'https://www.youtube.com/', '全球视频平台']]],
  ['开发资源', '💻', '代码托管与技术问答', [['GitHub', 'https://github.com/', '代码托管与协作平台'], ['Stack Overflow', 'https://stackoverflow.com/', '程序员问答社区']]],
];

async function ensure(env) {
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS groups (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, icon TEXT DEFAULT '🔗', description TEXT DEFAULT '', sort INTEGER DEFAULT 0)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS sites (id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE, name TEXT NOT NULL, url TEXT NOT NULL, description TEXT DEFAULT '', icon TEXT DEFAULT '', sort INTEGER DEFAULT 0)`),
  ]);
  const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM groups').first();
  if (c && c.n === 0) {
    let gi = 0;
    for (const [name, icon, desc, sites] of SEED) {
      const r = await env.DB.prepare('INSERT INTO groups (name, icon, description, sort) VALUES (?, ?, ?, ?)').bind(name, icon, desc, gi++).run();
      const gid = r.meta.last_row_id;
      let si = 0;
      for (const [sn, url, sd] of sites) {
        await env.DB.prepare('INSERT INTO sites (group_id, name, url, description, sort) VALUES (?, ?, ?, ?, ?)').bind(gid, sn, url, sd, si++).run();
      }
    }
  }
}

const json = (o, s = 200, h = {}) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json;charset=utf-8', ...h } });
const html = (s) => new Response(s, { headers: { 'content-type': 'text/html;charset=utf-8', 'cache-control': 'no-store' } });

async function hmac(secret, msg) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function makeToken(env) {
  const exp = Date.now() + 7 * 24 * 3600 * 1000;
  return exp + '.' + (await hmac(env.AUTH_SECRET || env.AUTH_PASSWORD || 'cco', 'admin:' + exp));
}
async function authed(req, env) {
  const m = (req.headers.get('cookie') || '').match(/cco_session=([^;]+)/);
  if (!m) return false;
  const [exp, sig] = decodeURIComponent(m[1]).split('.');
  if (!exp || Number(exp) < Date.now()) return false;
  return sig === (await hmac(env.AUTH_SECRET || env.AUTH_PASSWORD || 'cco', 'admin:' + exp));
}
const validUrl = (u) => { try { const x = new URL(u); return x.protocol === 'http:' || x.protocol === 'https:'; } catch { return false; } };

async function data(env) {
  const g = await env.DB.prepare('SELECT * FROM groups ORDER BY sort, id').all();
  const s = await env.DB.prepare('SELECT * FROM sites ORDER BY sort, id').all();
  return { groups: g.results, sites: s.results };
}

const CSS = `
:root{--bg:#faf6ee;--card:#fffdf8;--ink:#2b2118;--muted:#8a7a68;--line:#eadfce;--accent:#e4572e;--accent2:#d63c14;--chip:#fff;--shadow:0 10px 30px rgba(120,72,20,.08)}
[data-theme=dark]{--bg:#171310;--card:#221c17;--ink:#f3e9dc;--muted:#b3a08c;--line:#3a2f26;--chip:#2a221c;--shadow:0 10px 30px rgba(0,0,0,.35)}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font-family:-apple-system,'PingFang SC','Microsoft YaHei',sans-serif;transition:background .25s,color .25s}
a{color:inherit;text-decoration:none}.wrap{max-width:1180px;margin:0 auto;padding:0 20px}
header{position:sticky;top:0;z-index:10;backdrop-filter:blur(10px);background:color-mix(in srgb,var(--bg) 86%,transparent);border-bottom:1px solid var(--line)}
.nav{display:flex;align-items:center;gap:12px;height:64px}.logo{width:38px;height:38px;border-radius:11px;background:linear-gradient(135deg,#f0643c,#d63c14);display:grid;place-items:center;color:#fff;font-size:20px}
.brand{font-weight:800;font-size:19px}.brand small{display:block;font-weight:500;font-size:11px;color:var(--muted);letter-spacing:.18em}
.sp{flex:1}.iconbtn{width:40px;height:40px;border-radius:50%;border:1px solid var(--line);background:var(--chip);color:var(--ink);cursor:pointer;font-size:17px}
.loginbtn{background:linear-gradient(135deg,#f0643c,#d63c14);color:#fff;padding:10px 22px;border-radius:999px;font-weight:700;box-shadow:0 6px 16px rgba(228,87,46,.35)}
.hero{display:grid;grid-template-columns:1.15fr .85fr;gap:36px;align-items:center;padding:56px 0 8px}
h1{font-family:'Noto Serif SC','Songti SC',serif;font-size:52px;line-height:1.15;margin:0 0 14px}h1 em{font-style:normal;color:var(--accent)}
.sub{color:var(--muted);font-size:17px;line-height:1.7;margin:0}.stats{display:flex;gap:28px;margin-top:26px}.stats b{font-size:26px;display:block}.stats span{color:var(--muted);font-size:13px}
.searchbox{background:var(--card);border:1px solid var(--line);border-radius:20px;padding:22px;box-shadow:var(--shadow)}
.searchbox label{font-weight:700;display:block;margin-bottom:12px}.searchrow{display:flex;gap:10px}
.searchrow input{flex:1;padding:13px 16px;border-radius:999px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font-size:15px;outline:none}
.searchrow button,.btn{background:linear-gradient(135deg,#f0643c,#d63c14);color:#fff;border:0;padding:12px 22px;border-radius:999px;font-weight:700;cursor:pointer;font-size:15px}
.chips{display:flex;flex-wrap:wrap;gap:10px;padding:26px 0 6px}.chip{background:var(--chip);border:1px solid var(--line);padding:8px 16px;border-radius:999px;font-size:14px}
.chip:hover{border-color:var(--accent);color:var(--accent)}
section{padding:30px 0 4px}.ghead{display:flex;align-items:center;gap:12px;margin-bottom:16px}
.gicon{width:42px;height:42px;border-radius:12px;background:#fdeee6;display:grid;place-items:center;font-size:21px}
[data-theme=dark] .gicon{background:#3a2a20}.ghead h2{font-family:'Noto Serif SC','Songti SC',serif;margin:0;font-size:25px}
.count{background:#fdeee6;color:var(--accent2);border-radius:999px;padding:2px 10px;font-size:12px;font-weight:700}
[data-theme=dark] .count{background:#3a2a20;color:#ffb59d}.gdesc{color:var(--muted);font-size:14px}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:16px}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:18px;display:flex;gap:14px;align-items:flex-start;transition:.18s}
.card:hover{transform:translateY(-3px);box-shadow:var(--shadow);border-color:#f3c9b2}
.fav{width:44px;height:44px;border-radius:12px;background:var(--bg);border:1px solid var(--line);display:grid;place-items:center;overflow:hidden;flex:none;font-weight:800;color:var(--accent)}
.fav img{width:26px;height:26px}.card b{display:block;font-size:16px;margin:2px 0 5px}.card p{margin:0;color:var(--muted);font-size:13px;line-height:1.55}
.empty{color:var(--muted);border:1px dashed var(--line);border-radius:16px;padding:26px;text-align:center}
footer{border-top:1px solid var(--line);margin-top:54px;padding:26px 0 40px;color:var(--muted);font-size:14px;display:flex;gap:14px;align-items:center}
.panel{max-width:440px;margin:70px auto;background:var(--card);border:1px solid var(--line);border-radius:20px;padding:30px;box-shadow:var(--shadow)}
.panel h1{font-size:30px}.field{margin:14px 0}.field label{display:block;font-size:14px;font-weight:600;margin-bottom:7px}
.field input,.field select,.field textarea{width:100%;padding:12px 14px;border:1px solid var(--line);border-radius:12px;background:var(--bg);color:var(--ink);font-size:15px}
.err{color:#c0392b;font-size:14px;min-height:20px}.muted{color:var(--muted);font-size:14px;line-height:1.7}
.admin{padding:34px 0 60px}.admin h1{font-size:34px}.cols{display:grid;grid-template-columns:1fr 1fr;gap:20px;align-items:start}
.box{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:22px;margin-bottom:20px}.box h2{margin:0 0 14px;font-size:20px}
.row{display:flex;align-items:center;gap:10px;padding:11px 0;border-bottom:1px solid var(--line)}.row:last-child{border-bottom:0}
.row .grow{flex:1;min-width:0}.row small{color:var(--muted);display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mini{border:1px solid var(--line);background:var(--chip);color:var(--ink);border-radius:999px;padding:6px 13px;cursor:pointer;font-size:13px}
.mini.danger{color:#c0392b}.ghost{background:var(--chip);color:var(--ink);border:1px solid var(--line)}
@media(max-width:860px){.hero{grid-template-columns:1fr;padding-top:34px}h1{font-size:38px}.grid{grid-template-columns:1fr 1fr}.cols{grid-template-columns:1fr}}
@media(max-width:520px){.grid{grid-template-columns:1fr}.brand small{display:none}}
`;

const THEME_JS = `document.documentElement.dataset.theme=localStorage.getItem('cco-theme')||'light';
function toggleTheme(){var t=document.documentElement.dataset.theme==='dark'?'light':'dark';document.documentElement.dataset.theme=t;localStorage.setItem('cco-theme',t);document.getElementById('themeBtn').textContent=t==='dark'?'☀️':'🌙';}
window.addEventListener('DOMContentLoaded',function(){var b=document.getElementById('themeBtn');if(b)b.textContent=document.documentElement.dataset.theme==='dark'?'☀️':'🌙';});`;

function shell(title, body, script) {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><rect width='100' height='100' rx='24' fill='%23e4572e'/><text x='50' y='68' font-size='54' text-anchor='middle' fill='white'>🧭</text></svg>">
<style>${CSS}</style><script>${THEME_JS}<\/script></head><body>${body}<script>${script || ''}<\/script></body></html>`;
}

const HEADER = `<header><div class="wrap nav"><a href="/" style="display:flex;gap:12px;align-items:center"><span class="logo">🧭</span><span class="brand">快捷导航<small>好站直达</small></span></a><span class="sp"></span><button class="iconbtn" id="themeBtn" title="切换深色模式" onclick="toggleTheme()">🌙</button><a class="loginbtn" href="/admin">登录</a></div></header>`;

const HOME_JS = `
var DATA={groups:[],sites:[]};
function esc(s){return String(s||'').replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function fav(u,icon){if(icon)return icon;try{return 'https://www.google.com/s2/favicons?domain='+new URL(u).hostname+'&sz=64'}catch(e){return ''}}
function render(){
 var q=document.getElementById('q').value.trim().toLowerCase();
 var chips=document.getElementById('chips'),main=document.getElementById('main'),total=0;
 chips.innerHTML=DATA.groups.map(function(g){return '<a class="chip" href="#g'+g.id+'">'+esc(g.icon)+' '+esc(g.name)+'</a>'}).join('');
 main.innerHTML=DATA.groups.map(function(g){
  var sites=DATA.sites.filter(function(s){return s.group_id===g.id&&(!q||(s.name+' '+s.description+' '+s.url).toLowerCase().includes(q))});
  total+=sites.length;
  if(q&&!sites.length)return '';
  var cards=sites.length?sites.map(function(s){
   return '<a class="card" href="'+esc(s.url)+'" target="_blank" rel="noopener"><span class="fav"><img src="'+esc(fav(s.url,s.icon))+'" alt="" data-l="'+esc((s.name||'?')[0])+'" onerror="this.parentNode.textContent=this.dataset.l"></span><span><b>'+esc(s.name)+'</b><p>'+esc(s.description)+'</p></span></a>'}).join('')
   :'<div class="empty">这个分组还没有站点，登录后台添加。</div>';
  return '<section id="g'+g.id+'"><div class="ghead"><span class="gicon">'+esc(g.icon)+'</span><h2>'+esc(g.name)+'</h2><span class="count">'+sites.length+' 个站点</span><span class="gdesc">'+esc(g.description)+'</span></div><div class="grid">'+cards+'</div></section>';
 }).join('')||'<div class="empty" style="margin-top:30px">没有找到匹配的站点，换个关键词试试。</div>';
 document.getElementById('statG').textContent=DATA.groups.length;
 document.getElementById('statS').textContent=DATA.sites.length;
 document.getElementById('result').textContent=q?('找到 '+total+' 个站点'):'';
}
fetch('/api/data').then(function(r){return r.json()}).then(function(d){DATA=d;render()});
document.getElementById('q').addEventListener('input',render);
`;

function homePage() {
  return shell('快捷导航 · CCO', `${HEADER}<main class="wrap">
  <div class="hero"><div><h1>好站，<em>直达。</em></h1><p class="sub">常用网站按分组收藏，点击直达。</p>
  <div class="stats"><div><b id="statG">–</b><span>分组</span></div><div><b id="statS">–</b><span>站点</span></div><div><b>直达</b><span>点击即打开</span></div></div></div>
  <div class="searchbox"><label for="q">搜索站点</label><div class="searchrow"><input id="q" placeholder="输入名称、用途或网址…"><button onclick="document.getElementById('q').focus()">搜索</button></div><p class="muted" id="result"></p></div></div>
  <nav class="chips" id="chips"></nav><div id="main"><p class="muted">加载中…</p></div></main>
  <footer><div class="wrap" style="display:flex;gap:14px;align-items:center;width:100%"><span>🧭 快捷导航 · 好站，一处直达。</span><span class="sp"></span><a href="/admin">管理员登录</a></div></footer>`, HOME_JS);
}

const LOGIN_JS = `
document.getElementById('f').addEventListener('submit',async function(e){e.preventDefault();
 var r=await fetch('/api/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:u.value,password:p.value})});
 if(r.ok)location.href='/admin';else document.getElementById('err').textContent='账号或密码不正确。';});`;

function loginPage() {
  return shell('管理员登录 · 快捷导航', `${HEADER}<main class="wrap"><div class="panel">
  <h1>管理员登录</h1><p class="muted">登录后进入后台，可添加、修改、删除分组和网站。未登录只能浏览和点击导航，不能修改。</p>
  <form id="f"><div class="field"><label>管理员账号</label><input id="u" autocomplete="username" required></div>
  <div class="field"><label>密码</label><input id="p" type="password" autocomplete="current-password" required></div>
  <p class="err" id="err"></p><button class="btn" style="width:100%">登录后台</button></form>
  <p class="muted" style="text-align:center"><a href="/">← 返回首页</a></p></div></main>`, LOGIN_JS);
}

const ADMIN_JS = `
var DATA={groups:[],sites:[]},editG=null,editS=null;
function esc(s){return String(s||'').replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
async function load(){DATA=await(await fetch('/api/data')).json();render()}
function render(){
 document.getElementById('sg').innerHTML=DATA.groups.map(function(g){return '<option value="'+g.id+'">'+esc(g.name)+'</option>'}).join('');
 document.getElementById('glist').innerHTML=DATA.groups.map(function(g){
  return '<div class="row"><span>'+esc(g.icon)+'</span><span class="grow"><b>'+esc(g.name)+'</b><small>'+esc(g.description)+' · '+DATA.sites.filter(function(s){return s.group_id===g.id}).length+' 个站点</small></span>'
  +'<button class="mini" onclick="editGroup('+g.id+')">修改</button><button class="mini danger" onclick="delGroup('+g.id+')">删除</button></div>'}).join('')||'<p class="muted">暂无分组，先在左侧添加。</p>';
 document.getElementById('slist').innerHTML=DATA.groups.map(function(g){
  var ss=DATA.sites.filter(function(s){return s.group_id===g.id});
  return '<h3>'+esc(g.icon)+' '+esc(g.name)+'</h3>'+(ss.map(function(s){
   return '<div class="row"><span class="grow"><b>'+esc(s.name)+'</b><small>'+esc(s.url)+' · '+esc(s.description)+'</small></span>'
   +'<button class="mini" onclick="editSite('+s.id+')">修改</button><button class="mini danger" onclick="delSite('+s.id+')">删除</button></div>'}).join('')||'<p class="muted">暂无站点</p>');
 }).join('');
}
async function api(method,url,body){var r=await fetch(url,{method:method,headers:{'content-type':'application/json'},body:body?JSON.stringify(body):undefined});
 if(!r.ok){alert('操作失败：'+(await r.text()));throw 0}return r.json()}
document.getElementById('gf').addEventListener('submit',async function(e){e.preventDefault();
 var b={name:gn.value,icon:gi.value||'🔗',description:gd.value,sort:Number(gs.value||0)};
 if(editG)await api('PUT','/api/groups/'+editG,b);else await api('POST','/api/groups',b);
 editG=null;e.target.reset();document.getElementById('gbtn').textContent='添加分组';load()});
function editGroup(id){var g=DATA.groups.find(function(x){return x.id===id});editG=id;gn.value=g.name;gi.value=g.icon;gd.value=g.description;gs.value=g.sort;document.getElementById('gbtn').textContent='保存分组修改';scrollTo(0,0)}
async function delGroup(id){if(confirm('删除这个分组？组内站点会一并删除。')){await api('DELETE','/api/groups/'+id);load()}}
document.getElementById('sf').addEventListener('submit',async function(e){e.preventDefault();
 var b={group_id:Number(sg.value),name:sn.value,url:su.value,description:sd.value,icon:si.value,sort:Number(ss.value||0)};
 if(editS)await api('PUT','/api/sites/'+editS,b);else await api('POST','/api/sites',b);
 editS=null;e.target.reset();document.getElementById('sbtn').textContent='添加站点';load()});
function editSite(id){var s=DATA.sites.find(function(x){return x.id===id});editS=id;sg.value=s.group_id;sn.value=s.name;su.value=s.url;sd.value=s.description;si.value=s.icon||'';ss.value=s.sort;document.getElementById('sbtn').textContent='保存站点修改';scrollTo(0,0)}
async function delSite(id){if(confirm('删除这个站点？')){await api('DELETE','/api/sites/'+id);load()}}
async function logout(){await fetch('/api/logout',{method:'POST'});location.href='/'}
load();`;

function adminPage() {
  return shell('后台管理 · 快捷导航', `${HEADER}<main class="wrap admin">
  <div style="display:flex;align-items:center;gap:14px"><h1 style="flex:1">后台管理</h1><a class="mini" href="/">查看前台</a><button class="mini" onclick="logout()">退出登录</button></div>
  <p class="muted">在这里添加、修改、删除分组和网站，保存后前台立即同步显示。</p>
  <div class="cols"><div>
   <div class="box"><h2>分组</h2><form id="gf">
    <div class="field"><label>分组名称</label><input id="gn" required placeholder="如：常用工具"></div>
    <div class="field"><label>图标（emoji）</label><input id="gi" placeholder="🧰"></div>
    <div class="field"><label>简介</label><input id="gd" placeholder="一句话说明"></div>
    <div class="field"><label>排序（小在前）</label><input id="gs" type="number" value="0"></div>
    <button class="btn" id="gbtn">添加分组</button></form><div id="glist" style="margin-top:14px"></div></div>
  </div><div>
   <div class="box"><h2>站点</h2><form id="sf">
    <div class="field"><label>所属分组</label><select id="sg"></select></div>
    <div class="field"><label>网站名称</label><input id="sn" required placeholder="如：百度"></div>
    <div class="field"><label>网址</label><input id="su" required placeholder="https://…"></div>
    <div class="field"><label>简介</label><input id="sd" placeholder="一句话介绍"></div>
    <div class="field"><label>图标网址（留空自动用网站 favicon）</label><input id="si" placeholder="https://…/favicon.ico"></div>
    <div class="field"><label>排序（小在前）</label><input id="ss" type="number" value="0"></div>
    <button class="btn" id="sbtn">添加站点</button></form></div>
   <div class="box"><h2>全部站点</h2><div id="slist"></div></div>
  </div></div></main>`, ADMIN_JS);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const path = url.pathname;
    try {
      await ensure(env);
      if (path === '/api/data') return json(await data(env));
      if (path === '/api/login' && req.method === 'POST') {
        const b = await req.json().catch(() => ({}));
        if (b.username === env.AUTH_USERNAME && b.password === env.AUTH_PASSWORD) {
          const t = await makeToken(env);
          return json({ ok: true }, 200, { 'set-cookie': `cco_session=${encodeURIComponent(t)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800` });
        }
        return json({ error: '账号或密码不正确' }, 401);
      }
      if (path === '/api/logout' && req.method === 'POST')
        return json({ ok: true }, 200, { 'set-cookie': 'cco_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0' });
      if (path.startsWith('/api/')) {
        if (!(await authed(req, env))) return json({ error: '未登录，不能修改' }, 401);
        const gm = path.match(/^\/api\/groups(?:\/(\d+))?$/);
        const sm = path.match(/^\/api\/sites(?:\/(\d+))?$/);
        const b = req.method === 'DELETE' ? {} : await req.json().catch(() => ({}));
        if (gm) {
          if (req.method === 'POST') { if (!b.name) return json({ error: '分组名称必填' }, 400);
            await env.DB.prepare('INSERT INTO groups (name,icon,description,sort) VALUES (?,?,?,?)').bind(b.name, b.icon || '🔗', b.description || '', b.sort || 0).run(); }
          else if (req.method === 'PUT') await env.DB.prepare('UPDATE groups SET name=?,icon=?,description=?,sort=? WHERE id=?').bind(b.name, b.icon || '🔗', b.description || '', b.sort || 0, gm[1]).run();
          else if (req.method === 'DELETE') { await env.DB.prepare('DELETE FROM sites WHERE group_id=?').bind(gm[1]).run(); await env.DB.prepare('DELETE FROM groups WHERE id=?').bind(gm[1]).run(); }
          else return json({ error: 'method' }, 405);
          return json({ ok: true });
        }
        if (sm) {
          if (req.method !== 'DELETE' && (!b.name || !validUrl(b.url))) return json({ error: '名称必填，网址须以 http(s):// 开头' }, 400);
          if (req.method === 'POST') await env.DB.prepare('INSERT INTO sites (group_id,name,url,description,icon,sort) VALUES (?,?,?,?,?,?)').bind(b.group_id, b.name, b.url, b.description || '', b.icon || '', b.sort || 0).run();
          else if (req.method === 'PUT') await env.DB.prepare('UPDATE sites SET group_id=?,name=?,url=?,description=?,icon=?,sort=? WHERE id=?').bind(b.group_id, b.name, b.url, b.description || '', b.icon || '', b.sort || 0, sm[1]).run();
          else if (req.method === 'DELETE') await env.DB.prepare('DELETE FROM sites WHERE id=?').bind(sm[1]).run();
          else return json({ error: 'method' }, 405);
          return json({ ok: true });
        }
        return json({ error: 'not found' }, 404);
      }
      if (path === '/admin/login') return (await authed(req, env)) ? Response.redirect(url.origin + '/admin', 302) : html(loginPage());
      if (path === '/admin') return (await authed(req, env)) ? html(adminPage()) : Response.redirect(url.origin + '/admin/login', 302);
      if (path === '/') return html(homePage());
      return new Response('Not Found', { status: 404 });
    } catch (e) {
      return json({ error: String(e && e.message || e) }, 500);
    }
  },
};

// ooscsoo.cv first deploy: import groups/sites read-only from cco.cc.cd when D1 is empty.
async function ensureImportV1(env) {
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS groups (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, icon TEXT DEFAULT '', description TEXT DEFAULT '', sort INTEGER DEFAULT 0)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS sites (id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE, name TEXT NOT NULL, url TEXT NOT NULL, description TEXT DEFAULT '', icon TEXT DEFAULT '', sort INTEGER DEFAULT 0)`),
  ]);
  const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM groups').first();
  if (c && c.n === 0) {
    const r = await fetch('https://cco.cc.cd/api/data');
    const d = await r.json();
    for (const g of d.groups || []) {
      await env.DB.prepare('INSERT INTO groups (id, name, icon, description, sort) VALUES (?, ?, ?, ?, ?)').bind(g.id, g.name, g.icon || '', g.description || '', g.sort || 0).run();
      for (const s of g.sites || []) {
        await env.DB.prepare('INSERT INTO sites (id, group_id, name, url, description, icon, sort) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(s.id, g.id, s.name, s.url, s.description || '', s.icon || s.icon_url || '', s.sort || 0).run();
      }
    }
  }
}

// Import v2: /api/data returns {groups, sites} separately.
async function ensureImportV2(env) {
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS groups (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, icon TEXT DEFAULT '', description TEXT DEFAULT '', sort INTEGER DEFAULT 0)`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS sites (id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE, name TEXT NOT NULL, url TEXT NOT NULL, description TEXT DEFAULT '', icon TEXT DEFAULT '', sort INTEGER DEFAULT 0)`),
  ]);
  const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM sites').first();
  if (c && c.n === 0) {
    const r = await fetch('https://cco.cc.cd/api/data');
    const d = await r.json();
    await env.DB.prepare('DELETE FROM groups').run();
    for (const g of d.groups || []) {
      await env.DB.prepare('INSERT INTO groups (id, name, icon, description, sort) VALUES (?, ?, ?, ?, ?)').bind(g.id, g.name, g.icon || '', g.description || '', g.sort || 0).run();
    }
    for (const s of d.sites || []) {
      await env.DB.prepare('INSERT INTO sites (id, group_id, name, url, description, icon, sort) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(s.id, s.group_id, s.name, s.url, s.description || '', s.icon || s.icon_url || '', s.sort || 0).run();
    }
  }
}
