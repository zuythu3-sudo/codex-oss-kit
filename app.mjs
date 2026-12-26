import {check} from "./engine.mjs?v=2";
import {importProject,projectLink,readProjectLink} from "./github-import.mjs?v=4";
import {setup} from "./setup.mjs";
import {suggest} from "./suggestions.mjs";

const $ = id => document.getElementById(id);
const zh = new URLSearchParams(location.search).get("lang") === "zh" ||
  (!location.search && navigator.language.startsWith("zh"));
let cn = zh;
const sample = {
  readme: ["# Check the site", "", "```sh", "npm test", "cd web", "npm run build", "```"].join("\n"),
  root: JSON.stringify({scripts: {test: "node --test", build: "cd web && npm run bundle"}},null,2),
  child: JSON.stringify({scripts: {bundle: "esbuild src/index.js --bundle"}},null,2)
};
const fields = {...sample};
let active = "readme";
let source = "example", dirty = false, undo = null, revision = 0, pending;
const repo = $("repo");
const guide = $("guide");
// A new selection does not change the active report until import succeeds.
let loadedGuide = "README.md";
const empty = {readme:"",root:"",child:"",path:""};
const editor = $("editor"), path = $("childPath");
const tabs = [...document.querySelectorAll("[data-key]")];
const t = (en,zh) => cn ? zh : en;
const translations = {
  play:"交互演示", kicker:"脚本检查", title:"README 里的命令<br><em>真的存在吗？</em>",
  intro:"按实际目录核对 package.json 中的脚本名，支持 <code>cd</code> 和 <code>&amp;&amp;</code> 命令链。",
  run:"检查仓库",cancel:"取消",clear:"使用本地文件",undo:"撤销修改",copyReadme:"复制文档",
  privacy:"点击检查后，从 GitHub 读取所选文档和最多两份 package.json。本地编辑的内容不会上传。",
  dir:"子目录",load:"打开文件",reset:"重置示例",report:"检查结果",live:"实时检查",copy:"复制报告",
  limit:"检查 Markdown 代码块中的 npm、pnpm、Yarn 和 Bun 脚本名。不会执行命令。请确认建议符合原意再复制。命令行版还支持本地文件和 Make 目标。",
  prefill:"仓库和文档已预填。点击「检查仓库」才会读取默认分支，目前尚未请求文件。",
  tryExample:"实测 ReproPack 的 AGENTS.md",
  shareRepo:"复制仓库检查链接",shareHint:"链接只预填公开仓库和文档名。对方可以重新检查默认分支的最新内容，链接不包含文件内容或编辑记录。",
  next:"每次提交 PR 时自动检查",steps:"先在本地复查，再添加只读的 GitHub Action。",workflow:"设置自动检查",copyWorkflow:"复制 YAML",case:"查看真实修复 ↗",
  allGuides:"检查根目录的所有主要指南和翻译版本",strict:"未检查到项目命令时返回失败",
  localCheck:"1 · 在项目根目录运行",copyCommand:"复制命令",installFlow:"2 · 添加工作流",download:"下载 docs-drift.yml",
  where:"在分支中将文件保存至 <code>.github/workflows/docs-drift.yml</code>。提交 PR 后，在 Actions 中查看检查摘要。",
  feedback:"报告误判 ↗",source:"查看源码 ↗",share:"复制演示链接",tools:"更多工具"
};
const labels = [...document.querySelectorAll("[data-t]")].map(el=>[el,el.innerHTML]);
const [headline,originalHeadline]=labels.find(([el])=>el.dataset.t==="title");
function localize(){
  document.documentElement.lang=cn?"zh-CN":"en";
  document.title=t("README script checker","README 脚本检查")+" · codex-oss-kit";
  for(const [el,original] of labels) el.innerHTML=cn?translations[el.dataset.t]:original;
  $("lang").textContent=t("简体中文","English");
  repo.placeholder=t("Public GitHub URL or owner/repo","公开仓库网址或 owner/repo");
  repo.setAttribute("aria-label",t("Public GitHub repository","公开 GitHub 仓库"));
  guide.setAttribute("aria-label",t("Guide to import","要导入的文档"));
  $("tabs").setAttribute("aria-label",t("Files","文件"));
  $("notice").textContent="";
  $("hint").textContent="";
  render();
}
function element(tag,cls,text){
  const el=document.createElement(tag);el.className=cls;el.textContent=text;return el;
}
function switchTo(key){
  active=key;
  for(const tab of tabs) tab.setAttribute("aria-pressed",tab.dataset.key===key);
  editor.value=fields[key];editor.scrollTop=0;editor.scrollLeft=0;
  $("pathControls").hidden=key!=="child";
  $("file").accept=key==="readme"?".md,.markdown,.txt":".json";
  render();
}
let rows=[],report="";
function render(){
  const name=path.value.trim()||t("subdir","子目录");
  $("guideTab").textContent=loadedGuide;
  const title=(document.body.classList.contains("prefilled")?guide.value:loadedGuide)==="README.md"?t(originalHeadline,translations.title):
    t("Do these script<br>names <em>exist?</em>","文档里的脚本<br><em>真的存在吗？</em>");
  if(headline.innerHTML!==title)headline.innerHTML=title;
  updateShare();
  $("source").textContent=(source==="example"?t("Example","示例"):source==="local"?t("Local files","本地文件"):source)
    +(dirty?t(" · edited"," · 已编辑"):"");
  $("undo").hidden=!undo;
  $("tryExample").hidden=source!=="example"||dirty;
  $("copyReadme").disabled=!fields.readme;
  editor.placeholder=active==="readme"?t("Paste your Markdown guide or open a local file.","粘贴 Markdown 文档或打开本地文件。"):
    t("Paste the matching package.json or open it below.","粘贴对应的 package.json 或点击下方按钮打开文件。");
  $("childTab").textContent=name+"/package.json";
  editor.setAttribute("aria-label",tabs.find(t=>t.dataset.key===active).textContent);
  const checks=$("checks"),summary=$("summary");
  checks.replaceChildren(); $("hint").textContent="";
  let error;
  try{ rows=check(fields.readme,fields.root,fields.child,path.value); }
  catch(e){rows=[];error=e.message}
  const bad=rows.filter(r=>r.status==="fail"),skipped=rows.filter(r=>r.status==="skip");
  const passed=rows.length-bad.length-skipped.length;
  updateSetup();
  syncNumbers();
  if(error){
    summary.textContent=error==="path"?t("Enter a relative subdirectory.","请输入相对子目录名。"):
      (error==="root"?"":name+"/")+"package.json"+t(" needs valid JSON."," 需要有效的 JSON 对象。");
    checks.append(element("p","",t("Use an object with a scripts property. Leave the child file empty to skip it.","请使用含 scripts 属性的对象。子目录文件可留空。")));
  }else if(!rows.length){
    summary.textContent=t("No script calls found","没有找到脚本调用");
    const noCalls=t("Add a fenced shell example containing a command like npm run build.","请在 Markdown 的 Shell 代码块内加入 npm run build 等命令。");
    const tryAnother=t("No package scripts to verify in "+loadedGuide+". Select another guide above and check the repo again.",
      loadedGuide+" 中没有可核对的包脚本。可以在上方选择其他文档，再点击检查仓库。");
    checks.append(element("p","",source.includes("/")?tryAnother:noCalls));
    if (!fields.readme) supply(checks,"readme");
  }else{
    summary.textContent=t(passed+" passed  ·  "+bad.length+" missing  ·  "+skipped.length+" skipped",
      "通过 "+passed+" 条  ·  缺失 "+bad.length+" 条  ·  跳过 "+skipped.length+" 条");
    const lines=fields.readme.split("\n");
    for(const r of [...bad,...skipped,...rows.filter(r=>r.status==="pass")].slice(0,60)){
      const card=element("div","row "+r.status,""),line=element("div","line","");
      const symbol=element("span","status",{pass:"✓",fail:"!",skip:"–"}[r.status]);
      const pos=element("button","pos",t("Line ","第 ")+r.line+t(""," 行"));
      pos.onclick=()=>go(r.line);
      line.append(symbol,element("code","",r.command),pos);
      card.append(line);
      const pkg=(r.cwd==="."?"":r.cwd+"/")+"package.json";
      if(r.status==="fail"){
        const available=r.available.slice(0,6).join(", ").slice(0,110);
        card.append(element("p","",t(pkg+" has no “"+r.script+"” script.",pkg+" 中没有 “"+r.script+"” 脚本。")+
          (available?t(" Available scripts include "+available+".","可用脚本包括 "+available+"。"):"")));
        const candidate=suggest(lines[r.line-1],r);
        if(candidate){
          const fix=element("button","fix",t("Try ","试用 ")+candidate.command+" →");
          fix.onclick=()=>{
            const previous={readme:fields.readme,dirty,line:r.line};
            lines[r.line-1]=candidate.line;
            fields.readme=lines.join("\n");
            changed();
            undo=previous;
            go(r.line);
          };
          card.append(fix);
        }
      }else if(r.status==="skip"){
        const detail=r.reason==="scope"?t("Package selector detected. Use a literal cd to check this package.","命令指定了其他包。可改用明确的 cd 路径再检查。"):
          r.cwd==="?"?t("Unknown working directory.","工作目录不确定。"):t("Supply "+pkg+" to check this command.","请提供 "+pkg+" 以检查此命令。");
        card.append(element("p","",detail));
        if(r.cwd===".")supply(card,"root");
        else if(r.cwd!=="?"&&!fields.child.trim()&&r.cwd.length<=100)supply(card,"child",r.cwd);
      }
      checks.append(card);
    }
    if(rows.length>60)checks.append(element("p","",t("Showing 60 results. Copy the report for all lines.","当前显示 60 条，复制报告可查看全部。")));
  }
  report=[$("source").textContent+" · "+loadedGuide,summary.textContent,...rows.map(r=>{
    let detail="";
    if(r.status==="skip")detail=r.reason==="scope"?t("package selector","指定了包范围"):
      r.cwd==="?"?t("unknown directory","目录不确定"):t("package.json not supplied","未提供 package.json");
    if(r.status==="fail")detail=t("missing script ","缺少脚本 ")+r.script;
    return r.status.toUpperCase()+"  "+loadedGuide+":"+r.line+"  ["+r.cwd+"] "+r.command+(detail?" — "+detail:"");
  })].join("\n");
}
function supply(card,key,dir){
  const filename=key==="readme"?loadedGuide:(dir?dir+"/":"")+"package.json";
  const button=element("button","supply",t("Add ","添加 ")+filename+" →");
  button.onclick=()=>{
    if(dir)path.value=dir;
    switchTo(key);
    editor.focus();
  };
  card.append(button);
}
function go(line){
  switchTo("readme");
  const lines=editor.value.split("\n");
  const start=lines.slice(0,line-1).reduce((sum,s)=>sum+s.length+1,0);
  editor.focus();editor.setSelectionRange(start,start+lines[line-1].length);
  editor.scrollTop=Math.max(0,(line-3)*parseFloat(getComputedStyle(editor).lineHeight));
}
for(const tab of tabs)tab.onclick=()=>switchTo(tab.dataset.key);
function changed(){
  revision++;
  undo=null;
  dirty=true;
  $("notice").textContent="";
}
function replaceProject(data,origin,filename="README.md"){
  leavePrefill();
  guide.value=loadedGuide=filename;
  for(const k of Object.keys(sample))fields[k]=data[k];
  path.value=data.path??"web";
  source=origin;
  changed();
  dirty=false;
  switchTo("readme");
}
function discardEdits(){
  return !dirty||confirm(t("Replace your current edits?","替换你当前的修改？"));
}
function startLocal(){
  leavePrefill();
  guide.value=loadedGuide="README.md";
  Object.assign(fields,{readme:"",root:"",child:""});
  path.value="";
  source="local";
}
// Replacing a whole sample file by pasting must not validate the user's
// document against the example manifests.
let pasteOverExample=false;
editor.addEventListener("beforeinput",event=>{
  pasteOverExample=source==="example"&&!dirty&&event.inputType==="insertFromPaste"&&
    editor.selectionStart===0&&editor.selectionEnd===editor.value.length;
});
editor.oninput=()=>{
  if(pasteOverExample||(source==="example"&&!dirty&&!editor.value))startLocal();
  pasteOverExample=false;
  fields[active]=editor.value;
  changed();
  render();
};
function syncNumbers(){
  const errors=new Set(rows.filter(r=>r.status==="fail").map(r=>r.line));
  const gutter=$("numbers"), lines=editor.value.split("\n").length;
  const height=parseFloat(getComputedStyle(editor).lineHeight);
  const start=Math.max(0,Math.floor(editor.scrollTop/height)-2);
  const visible=Array.from({length:Math.min(24,Math.max(0,lines-start))},(_,i)=>{
    const n=start+i+1;return element("span",active==="readme"&&errors.has(n)?"bad":"",n);
  });
  gutter.style.paddingTop=17+start*height+"px";
  gutter.replaceChildren(...visible);gutter.scrollTop=editor.scrollTop;
}
editor.onscroll=syncNumbers;
path.oninput=()=>{changed();render()};
$("undo").onclick=()=>{
  if(!undo)return;
  const previous=undo;
  fields.readme=previous.readme;
  changed();
  dirty=previous.dirty;
  go(previous.line);
};
$("reset").onclick=()=>{
  if(!discardEdits())return;
  repo.value="";
  replaceProject(sample,"example");
};
$("clear").onclick=()=>{
  if(!discardEdits())return;
  repo.value="";
  replaceProject(empty,"local");
  editor.focus();
};
$("load").onclick=()=>$("file").click();
$("file").onchange=async e=>{
  const file=e.target.files[0],key=active,at=revision;e.target.value="";
  if(!file)return;
  try{
    if(file.size>200000)throw new Error();
    const text=(await file.text()).replace(/\r\n?/g,"\n");
    if(at!==revision)return;
    if(source==="example"){
      if(!discardEdits())return;
      startLocal();
    }else if(dirty&&fields[key]&&!confirm(t("Replace this file?","替换当前文件？")))return;
    if(key==="readme"){
      const known=[...guide.options].some(o=>o.value===file.name);
      guide.value=known?file.name:"README.md";
      loadedGuide=file.name.replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,"_");
    }
    fields[key]=text;
    changed();
    switchTo(key);
  }catch{$("hint").textContent=t("Use a text file under 200 KB.","请选择小于 200 KB 的文本文件。")}
};
const messages={
  input:()=>t("Use owner/repo or a public https://github.com/owner/repo link.","请输入 owner/repo 或公开的 https://github.com/owner/repo 链接。"),
  readme:()=>t("Could not read "+guide.value+" on the default branch. Choose another guide or open a local file.",
    "默认分支没有可读取的 "+guide.value+"。请选择其他文档或打开本地文件。"),
  manifest:()=>t("No package.json found at the root or in the first script directory. Try local files.","根目录和第一个脚本目录都没有找到 package.json。可以改用本地文件。"),
  size:()=>t("Import supports files up to 200 KB each. Paste a smaller example.","单个文件不能超过 200 KB。可以粘贴一段较短的示例。"),
  network:()=>t("GitHub could not be reached. Try again or open local files.","未能从 GitHub 读取文件。请重试或打开本地文件。"),
  changed:()=>t("Import stopped because you edited the files.","导入时检测到新修改，已保留当前内容。"),
};
$("cancel").onclick=()=>pending?.abort();
repo.oninput=()=>{$("notice").textContent="";updateShare()};
guide.onchange=repo.oninput;
$("importForm").onsubmit=async event=>{
  event.preventDefault();
  if(pending)return;
  const at=revision;
  const requested=guide.value;
  const controller=new AbortController();
  pending=controller;
  updateShare();
  $("prefill").hidden=true;
  const timer=setTimeout(()=>controller.abort("timeout"),15000);
  repo.disabled=guide.disabled=$("checkRepo").disabled=true;
  $("checkRepo").hidden=true;
  $("cancel").hidden=false;
  $("tryExample").disabled=true;
  $("notice").textContent=t("Reading GitHub files…","正在读取 GitHub 文件…");
  try{
    const data=await importProject(repo.value,{guide:requested,signal:controller.signal});
    controller.signal.throwIfAborted();
    if(at!==revision)throw new Error("changed");
    $("notice").textContent="";
    if(!discardEdits())return;
    repo.value=data.repo;
    replaceProject(data,data.repo,requested);
  }catch(error){
    $("notice").textContent=error?.name==="AbortError"?"":(messages[error?.message]??messages.network)();
  }finally{
    clearTimeout(timer);
    repo.disabled=guide.disabled=$("checkRepo").disabled=false;
    $("checkRepo").hidden=false;
    $("cancel").hidden=true;
    $("tryExample").disabled=false;
    pending=null;
    updateShare();
  }
};
$("tryExample").onclick=()=>{
  if(pending||source!=="example"||dirty)return;
  repo.value="zuythu3-sudo/repropack";
  guide.value="AGENTS.md";
  $("importForm").requestSubmit();
};
$("lang").onclick=()=>{cn=!cn;localize()};
async function copy(text,button){
  try{await navigator.clipboard.writeText(text)}
  catch{prompt(t("Copy this text","请复制下方内容"),text);return}
  const initial=button.dataset.t;
  button.textContent=t("Copied ✓","已复制 ✓");
  setTimeout(()=>{button.textContent=cn?translations[initial]:labels.find(([el])=>el===button)[1]},1600);
}
$("copy").onclick=()=>copy(report,$("copy"));
$("copyReadme").onclick=()=>copy(fields.readme,$("copyReadme"));
$("workflow").onclick=()=>{
  const panel=$("recipe");
  panel.hidden=!panel.hidden;
  $("workflow").setAttribute("aria-expanded",String(!panel.hidden));
  if(!panel.hidden)panel.scrollIntoView({block:"nearest"});
};
function updateSetup(){
  const all=$("allGuides").checked,strict=$("strict").checked;
  const {command,yaml,reviewPath}=setup(loadedGuide,{all,strict,zh:cn,local:source==="local"});
  $("command").textContent=command;
  $("yaml").textContent=yaml;
  const hints=[];
  if(all)hints.push(t("Includes README.md, AGENTS.md, CONTRIBUTING.md and language variants at the root.","包括根目录的 README.md、AGENTS.md、CONTRIBUTING.md 和翻译版本。"));
  if(reviewPath)hints.push(t("Check the Markdown file path in both examples before use.","使用前请核对命令和工作流中的 Markdown 文件路径。"));
  if(strict&&!all&&!rows.some(r=>r.status!=="skip"))hints.push(t("No package scripts verified here. Try all guides or check locally for other command types.","当前文档没有可核对的包脚本。可以选择全部指南，或在本地检查其他类型的命令。"));
  $("setupHint").textContent=hints.join(" ");
}
$("allGuides").onchange=$("strict").onchange=updateSetup;
$("copyCommand").onclick=()=>copy($("command").textContent,$("copyCommand"));
$("copyWorkflow").onclick=()=>copy($("yaml").textContent,$("copyWorkflow"));
$("download").onclick=()=>{
  const url=URL.createObjectURL(new Blob([$("yaml").textContent],{type:"application/yaml"}));
  const link=document.createElement("a");
  link.download="docs-drift.yml";
  link.href=url;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
};
function shareURL(){
  if(dirty||pending||source!==repo.value||guide.value!==loadedGuide)return null;
  return projectLink(source,loadedGuide,cn?"zh":"en");
}
function updateShare(){
  $("shareRepo").hidden=!shareURL();
  $("shareHint").hidden=true;
}
$("shareRepo").onclick=()=>{
  const url=shareURL();
  if(!url)return;
  $("shareHint").hidden=false;
  copy(url,$("shareRepo"));
};
function leavePrefill(){
  $("prefill").hidden=true;
  document.body.classList.remove("prefilled");
  if(readProjectLink(location.hash))history.replaceState(null,"",location.pathname+location.search);
}
$("share").onclick=()=>copy("https://zuythu3-sudo.github.io/codex-oss-kit/"+(cn?"?lang=zh":"?lang=en"),$("share"));
switchTo("readme");localize();
const prefill=readProjectLink(location.hash);
if(prefill){
  repo.value=prefill.repo;
  guide.value=prefill.guide;
  $("prefill").hidden=false;
  document.body.classList.add("prefilled");
  render();
}
