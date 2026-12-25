import {check} from "./engine.mjs";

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
const editor = $("editor"), path = $("childPath");
const tabs = [...document.querySelectorAll("[data-key]")];
const t = (en,zh) => cn ? zh : en;
const translations = {
  play:"交互演示", kicker:"脚本检查", title:"README 里的命令<br><em>真的存在吗？</em>",
  intro:"检查示例命令是否在对应的 package.json 中定义，支持 <code>cd</code> 切换目录。<br>可直接修改示例或粘贴自己的文件，内容只在当前标签页处理。",
  dir:"子目录",load:"打开本地文件",reset:"重置示例",report:"检查结果",live:"实时检查",copy:"复制报告",
  limit:"检查 Markdown 代码块中的 npm、pnpm、Yarn 和 Bun 脚本名称。不会执行命令。命令行版还支持本地文件和 Make 目标。",
  next:"每次提交 PR 时自动检查",steps:"添加只读 GitHub Action，无需模型 API 密钥。",workflow:"获取工作流 ↗",case:"查看真实修复 ↗",
  feedback:"报告误判 ↗",source:"查看源码 ↗",share:"复制演示链接",tools:"更多工具"
};
const labels = [...document.querySelectorAll("[data-t]")].map(el=>[el,el.innerHTML]);
function localize(){
  document.documentElement.lang=cn?"zh-CN":"en";
  document.title=t("README script checker","README 脚本检查")+" · codex-oss-kit";
  for(const [el,original] of labels) el.innerHTML=cn?translations[el.dataset.t]:original;
  $("lang").textContent=t("简体中文","English");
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
  const name=path.value.trim()||"…";
  $("childTab").textContent=name+"/package.json";
  editor.setAttribute("aria-label",tabs.find(t=>t.dataset.key===active).textContent);
  const checks=$("checks"),summary=$("summary");
  checks.replaceChildren(); $("hint").textContent="";
  let error;
  try{ rows=check(fields.readme,fields.root,fields.child,path.value); }
  catch(e){rows=[];error=e.message}
  const bad=rows.filter(r=>r.status==="fail"),skipped=rows.filter(r=>r.status==="skip");
  const passed=rows.length-bad.length-skipped.length;
  syncNumbers();
  if(error){
    summary.textContent=error==="path"?t("Enter a relative subdirectory.","请输入相对子目录名。"):
      (error==="root"?"":name+"/")+"package.json"+t(" needs valid JSON."," 需要有效的 JSON 对象。");
    checks.append(element("p","",t("Use an object with a scripts property. Leave the child file empty to skip it.","请使用含 scripts 属性的对象。子目录文件可留空。")));
  }else if(!rows.length){
    summary.textContent=t("No script calls found","没有找到脚本调用");
    checks.append(element("p","",t("Add a fenced shell example containing a command like npm run build.","请在 Markdown 的 Shell 代码块内加入 npm run build 等命令。")));
  }else{
    summary.textContent=t(passed+" passed  ·  "+bad.length+" missing  ·  "+skipped.length+" skipped",
      "通过 "+passed+" 条  ·  缺失 "+bad.length+" 条  ·  跳过 "+skipped.length+" 条");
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
        if(r.command==="npm run build"&&r.cwd==="web"&&r.available.includes("bundle")&&
          fields.readme.split("\n")[r.line-1]?.trim()===r.command){
          const fix=element("button","fix",t("Try npm run bundle →","试用 npm run bundle →"));
          fix.onclick=()=>{
            const source=fields.readme.split("\n");source[r.line-1]=source[r.line-1].replace("npm run build","npm run bundle");
            fields.readme=source.join("\n");go(r.line);
          };
          card.append(fix);
        }
      }else if(r.status==="skip")card.append(element("p","",r.cwd==="?"?t("Unknown working directory.","工作目录不确定。"):t("Supply "+pkg+" to check this command.","请提供 "+pkg+" 以检查此命令。")));
      checks.append(card);
    }
    if(rows.length>60)checks.append(element("p","",t("Showing 60 results. Copy the report for all lines.","当前显示 60 条，复制报告可查看全部。")));
  }
  report=[summary.textContent,...rows.map(r=>r.status.toUpperCase()+"  README.md:"+r.line+"  ["+r.cwd+"] "+r.command)].join("\n");
}
function go(line){
  switchTo("readme");
  const lines=editor.value.split("\n");
  const start=lines.slice(0,line-1).reduce((sum,s)=>sum+s.length+1,0);
  editor.focus();editor.setSelectionRange(start,start+lines[line-1].length);
  editor.scrollTop=Math.max(0,(line-3)*parseFloat(getComputedStyle(editor).lineHeight));
}
for(const tab of tabs)tab.onclick=()=>switchTo(tab.dataset.key);
editor.oninput=()=>{fields[active]=editor.value;render()};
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
path.oninput=render;
$("reset").onclick=()=>{
  if((Object.keys(sample).some(k=>sample[k]!==fields[k])||path.value!=="web")&&
    !confirm(t("Replace all edits with the example?","用示例替换所有编辑内容？")))return;
  Object.assign(fields,sample);path.value="web";switchTo("readme");
};
$("load").onclick=()=>$("file").click();
$("file").onchange=async e=>{
  const file=e.target.files[0],key=active;e.target.value="";
  if(!file)return;
  try{
    if(file.size>200000)throw new Error();
    fields[key]=(await file.text()).replace(/\r\n?/g,"\n");
    switchTo(key);
  }catch{$("hint").textContent=t("Use a text file under 200 KB.","请选择小于 200 KB 的文本文件。")}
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
$("share").onclick=()=>copy("https://zuythu3-sudo.github.io/codex-oss-kit/"+(cn?"?lang=zh":"?lang=en"),$("share"));
switchTo("readme");localize();
