import { activeUnit, createSession, createStore, gradeTest, statusText, teach, validCourse } from "./engine.js";

const storageKey = "scaffold-classroom:v1";
const routes = {
  overview: "课堂概览",
  lesson: "学习对话",
  test: "独立测验",
  report: "学习报告",
  teacher: "教师工作台"
};
const unitIcons = ["circle", "people", "method", "spark"];
const main = document.querySelector("#main");
const notice = document.querySelector("#notice");
let store;
let route;
let recap = null;
let teacherTab = "course";
let noticeTimer;
let ai = { phase: "idle", detail: "", engine: null, worker: null, busy: false };

function announce(message) {
  notice.textContent = message;
  notice.classList.add("visible");
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => notice.classList.remove("visible"), 5000);
}

try {
  const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
  store = saved?.schema === 1 && validCourse(saved.published) ? saved : createStore();
} catch {
  store = createStore();
}

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(store));
  } catch {
    announce("浏览器无法保存记录，可在报告页下载当前学习结果。");
  }
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]
  ));
}

function icon(name) {
  return `<span data-icon="${name}" aria-hidden="true"></span>`;
}

function label(text, kind = "") {
  return `<span class="label ${kind}">${esc(text)}</span>`;
}

function unitLabel(status) {
  return label(statusText(status), status === "independent" ? "good" : status === "review" ? "warning" : status ? "active" : "");
}

function routeLink(destination, text, className = "button", arrow = false) {
  return `<a href="#${destination}" class="${className}">${esc(text)}${arrow ? ' <span aria-hidden="true">→</span>' : ""}</a>`;
}

function pageHeader(title, description, action = "") {
  return `<header class="page-header"><div><h1>${esc(title)}</h1><p>${esc(description)}</p></div>${action}</header>`;
}

function startButton() {
  if (!store.current) return '<button class="button light" data-action="start">开始学习 <span aria-hidden="true">→</span></button>';
  if (store.current.test) return routeLink("report", "查看学习报告", "button light", true);
  return activeUnit(store.current) < 0
    ? routeLink("test", "进入独立测验", "button light", true)
    : routeLink("lesson", "继续学习", "button light", true);
}

function progressCard(course, session) {
  const complete = session?.progress.filter((entry) => entry.status).length || 0;
  const percentage = Math.round(complete / course.units.length * 100);
  return `<section class="card">
    <h2>学习进度</h2>
    <div class="progress-meta"><span>已完成学习单元</span><strong>${complete} / ${course.units.length}</strong></div>
    <div class="track" role="progressbar" aria-label="学习进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percentage}"><span style="width:${percentage}%"></span></div>
    <div class="stats"><div><strong>${complete}</strong><small>已练习</small></div><div><strong>${session?.test ? "已提交" : "未提交"}</strong><small>独立测验</small></div></div>
  </section>`;
}

function overview() {
  const session = store.current;
  const course = session?.course || store.published;
  const next = session ? activeUnit(session) : 0;
  return `<section class="hero" aria-labelledby="course-title">
    <div class="hero-content">
      <p class="eyebrow">研究生课程 · 单堂课教学</p>
      <h1 id="course-title">${esc(course.title)}</h1>
      <p class="intro">${esc(course.description)}</p>
      <div class="hero-actions">${startButton()}<span class="quiet">${course.units.length} 个学习单元 · ${course.test.length} 道独立应用题</span></div>
    </div>
    <div class="hero-art" aria-hidden="true"><div class="orbit"><div class="sphere"></div><div class="planet"></div><div class="planet small"></div><i></i><i></i><i></i><i></i></div></div>
  </section>
  <div class="columns">
    <section class="stack" aria-labelledby="units-title">
      <div class="section-header"><div><h2 id="units-title">学习路径</h2><p>先独立判断，按需获得提示，再尝试新情境。</p></div></div>
      <div class="units">${course.units.map((unit, index) => {
        const status = session?.progress[index].status;
        return `<article class="unit ${index === next ? "current" : ""}">
          <div class="unit-icon">${icon(unitIcons[index % unitIcons.length])}</div>
          <div><h3>${esc(unit.title)}</h3><p>${esc(unit.goal)}</p></div>
          ${status ? unitLabel(status) : index === next ? label("当前单元", "active") : label("待学习")}
        </article>`;
      }).join("")}</div>
    </section>
    <aside class="rail stack" aria-label="课堂进度与测验">
      ${progressCard(course, session)}
      <section class="card test-card">
        <h2>独立应用测验</h2>
        <p>用未练过的情境检查理解。答题时不显示提示和笔记。</p>
        ${routeLink(session?.test ? "report" : "test", session?.test ? "查看测验结果" : "查看测验要求", "button secondary full")}
      </section>
    </aside>
  </div>`;
}

function field(caption, name, value = "", options = {}) {
  const required = options.required ? "required" : "";
  const maxlength = options.maxlength || 800;
  const input = options.area
    ? `<textarea name="${name}" maxlength="${maxlength}" ${required}>${esc(value)}</textarea>`
    : `<input name="${name}" value="${esc(value)}" maxlength="${maxlength}" ${required}>`;
  return `<label class="field"><span>${esc(caption)}</span>${input}</label>`;
}

function question(item, key, note = false, draft = {}) {
  return `<p class="scene">${esc(item.scene)}</p>
    <h3>${esc(item.question)}</h3>
    <fieldset class="choices" aria-label="选择你的判断">${item.options.map((choice, index) =>
      `<label class="choice"><input type="radio" name="${key}-answer" value="${index}" required ${draft[`${key}-answer`] === String(index) ? "checked" : ""}><span>${esc(choice)}</span></label>`
    ).join("")}</fieldset>
    <label class="field">判断依据
      <select name="${key}-reason" required>
        <option value="">请选择一条依据</option>
        ${item.evidence.map((entry, index) => `<option value="${index}" ${draft[`${key}-reason`] === String(index) ? "selected" : ""}>${esc(entry)}</option>`).join("")}
        <option value="-1" ${draft[`${key}-reason`] === "-1" ? "selected" : ""}>暂时不确定</option>
      </select>
    </label>
    ${note ? field("用自己的话补充（选填）", "reason-note", "", { maxlength: 360 }) : ""}`;
}

function bubble(text, student = false, source = "") {
  return `<div class="message${student ? " student" : ""}">
    ${student ? "" : '<div class="avatar" aria-hidden="true">学</div>'}
    <div class="bubble"><p>${esc(text)}</p>${source ? `<small class="source">${esc(source)}</small>` : ""}</div>
  </div>`;
}

function aiCard() {
  const captions = {
    idle: "启用本地 AI",
    loading: "正在加载模型",
    ready: "本地 AI 已就绪",
    failed: "重试加载本地 AI",
    unavailable: "设备暂不支持本地 AI"
  };
  return `<section class="card compact"><h2>可选本地 AI</h2>
    <p>支持 WebGPU 的设备可下载 Qwen 模型，用另一种说法解释已有提示。提示规则和评分由课程控制。</p>
    <button class="button outline small" data-action="enable-ai" ${["loading", "ready", "unavailable"].includes(ai.phase) ? "disabled" : ""}>${captions[ai.phase]}</button>
    <p class="helper" id="ai-detail" role="status">${esc(ai.detail || "首次使用需下载模型文件。作答记录保存在本机。")}</p>
  </section>`;
}

function lessonRail(session) {
  const notes = session.course.units.filter((_, index) => session.progress[index].status);
  return `<aside class="rail stack" aria-label="课堂辅助功能">
    ${progressCard(session.course, session)}
    <section class="card compact"><h2>课堂笔记</h2>
      ${notes.length ? `<ul class="note-list">${notes.map((unit) => `<li><strong>${esc(unit.concept)}</strong><br>${esc(unit.summary)}</li>`).join("")}</ul>`
        : '<p>完成一个单元后，这里会保留教师材料中的核心概念。</p>'}
    </section>
    <section class="card compact" id="question-card"><h2>旁支提问</h2><p>记录好奇的问题，随时可以回到主课。</p>
      <div class="chips">${["从众和服从有什么区别？", "怎样让问题可检验？"].map((text) =>
        `<button class="chip" type="button" data-action="quick-question" data-question="${esc(text)}">${esc(text)}</button>`).join("")}</div>
      <form data-form="side">${field("你的问题", "question", "", { required: true, maxlength: 300 })}<button class="button secondary small">提交问题</button></form>
      ${session.questions.slice(-3).reverse().map((entry) => `<div class="qa"><strong>${esc(entry.text)}</strong><p class="muted">${esc(entry.reply)}</p></div>`).join("")}
    </section>
    <section class="card compact" id="request-card"><h2>师生直通</h2><p>问题与回复在同一浏览器中演示。提交前可以选择附上当前单元名称。</p>
      <form data-form="request">${field("给教师的留言", "question", "", { required: true, area: true, maxlength: 400 })}
        <label class="field"><span><input type="checkbox" name="attach"> 附上当前单元名称</span></label>
        <button class="button secondary small">提交留言</button>
      </form>
      ${session.requests.slice(-3).reverse().map((entry) => `<div class="qa"><strong>${esc(entry.text)}</strong><p class="muted">${esc(entry.reply || "等待教师回复")}</p></div>`).join("")}
    </section>
    ${aiCard()}
  </aside>`;
}

function lesson() {
  const session = store.current;
  const header = pageHeader("学习对话", "根据你的作答调整提示，留出独立思考的时间。", routeLink("overview", "返回课堂概览", "button outline"));
  if (!session) return header + `<section class="card gate"><h2>准备开始课堂</h2><p>学习记录会留在这个浏览器。你可以随时返回继续。</p><button class="button" data-action="start">开始学习</button></section>`;
  if (session.test) return header + `<section class="card gate"><h2>本次课堂已结束</h2><p>你的独立作答与学习过程已写入报告。</p>${routeLink("report", "打开学习报告")}</section>`;
  if (session.testStarted) return header + `<section class="card gate"><h2>独立测验进行中</h2><p>提交测验前，主对话、提示和笔记暂时关闭。</p>${routeLink("test", "继续独立测验")}</section>`;
  const active = activeUnit(session);
  const index = recap ?? active;
  if (index < 0) return header + `<section class="card gate"><h2>学习单元已完成</h2><p>接下来可以进入独立测验。测验期间辅助功能会关闭。</p>${routeLink("test", "进入独立测验")}</section>`;
  const unit = session.course.units[index];
  const state = session.progress[index];
  const recapMode = recap !== null;
  const review = state.attempts.at(-1);
  const canRewrite = !recapMode && /^提示/.test(review?.type || "") && ai.phase === "ready";
  return header + `<div class="columns page-columns"><section class="card">
    <div class="lesson-head"><div class="unit-icon">${icon(unitIcons[index % unitIcons.length])}</div><div><small>单元 ${index + 1} / ${session.course.units.length}</small><h2>${esc(unit.title)}</h2></div>${recapMode ? unitLabel(state.status) : label("学习中", "active")}</div>
    <div class="dialog">${bubble(unit.goal)}
      ${state.attempts.length ? `<div class="attempts" tabindex="0" aria-label="本单元作答记录">
        ${state.attempts.map((entry) => bubble([entry.answer, entry.evidence, entry.note].filter(Boolean).join(" · "), true) + bubble(entry.feedback, false, entry.type + " · " + unit.source)).join("")}
      </div>` : ""}
    </div>
    ${review?.rewrite ? bubble(review.rewrite, false, "本地 AI 对提示的补充表达") : ""}
    ${canRewrite && !review.rewrite ? `<button class="button outline small" data-action="rewrite" ${ai.busy ? "disabled" : ""}>${ai.busy ? "正在改写…" : "用本地 AI 换一种说法"}</button>` : ""}
    ${recapMode ? `<div class="item-box"><h3>本单元小结</h3><p class="scene">${esc(unit.summary)}</p><button class="button" data-action="next">${active < 0 ? "前往独立测验" : "进入下一单元"} <span aria-hidden="true">→</span></button></div>`
    : `<form class="item-box" data-form="lesson">${question(unit.tasks[state.task], "lesson", true)}<button class="button">提交作答 <span aria-hidden="true">→</span></button><p class="helper">评分依据是你选择的判断与情境线索。文字补充会保留在作答记录中。</p></form>`}
  </section>${lessonRail(session)}</div>`;
}

function test() {
  const session = store.current;
  const header = pageHeader("独立测验", "阅读新的情境，选择判断与依据。提交后查看结果。");
  if (!session || activeUnit(session) >= 0) return header + `<section class="card gate"><h2>先完成学习路径</h2><p>学习单元结束后可开始测验。每题 0–2 分，判断和依据都正确时得满分。</p>${routeLink(session ? "lesson" : "overview", session ? "继续学习" : "返回课堂概览")}</section>`;
  if (session.test) return header + `<section class="card gate"><h2>测验已提交</h2><p>你可以在学习报告检查每道题的判断依据。</p>${routeLink("report", "查看测验结果")}</section>`;
  if (!session.testStarted) return header + `<section class="card gate"><h2>准备好独立作答了吗？</h2><p>共 ${session.course.test.length} 道新情境题。开始后，课堂笔记和旁支助教会暂停，进度会自动保存。</p><button class="button" data-action="start-test">开始独立测验</button></section>`;
  return header + `<form class="test-items" data-form="test">
    ${session.course.test.map((item, index) => `<section class="card item-box"><h2>新情境 ${index + 1} / ${session.course.test.length}</h2>${question(item, `test-${index}`, false, session.testDraft)}</section>`).join("")}
    <div class="actions"><button class="button">提交独立测验</button><span class="helper">本次教学演示共 ${session.course.test.length * 2} 分。提交后答案会写入本机报告。</span></div>
  </form>`;
}

function report() {
  const session = store.current;
  const header = pageHeader("学习报告", "查看课堂练习和独立测验各自提供的学习证据。",
    session ? '<button class="button outline" data-action="export-report">下载报告</button>' : "");
  if (!session) return header + `<section class="card gate"><h2>还没有学习记录</h2><p>开始课堂后，这里会更新你的学习进度。</p>${routeLink("overview", "前往课堂概览")}</section>`;
  const testResults = session.test;
  return header + `<div class="columns page-columns">
    <div class="stack"><section class="card"><h2>课堂学习证据</h2>
      ${session.course.units.map((unit, index) => `<div class="report-row"><div class="line"><h3>${esc(unit.title)}</h3>${unitLabel(session.progress[index].status)}</div><p class="muted">${esc(unit.goal)}</p></div>`).join("")}
    </section>
    ${testResults ? `<section class="card"><h2>独立测验反馈</h2>
      ${testResults.items.map((result, index) => {
        const item = session.course.test[index];
        return `<div class="report-row"><div class="line"><h3>第 ${index + 1} 题 · ${esc(session.course.units.find((unit) => unit.id === item.unit).title)}</h3>${label(`${result.score} / 2 分`, result.score === 2 ? "good" : "warning")}</div>
          <p class="muted">你的判断：${esc(item.options[result.answer])}</p>
          <p class="muted">正确判断：${esc(item.options[item.answer])}</p>
          <p class="muted">关键依据：${esc(item.evidence[item.reason])}</p></div>`;
      }).join("")}
    </section>` : ""}
    ${testResults ? `<section class="card"><h2>我的拓展问题</h2><p class="muted">挑一个你关心的真实场景，写下想比较的条件和想观察的行为。</p>
      <form data-form="reflection">${field("写下一个可继续研究的问题", "reflection", session.reflection, { area: true, maxlength: 600 })}<button class="button secondary">保存拓展问题</button></form>
    </section>` : ""}</div>
    <aside class="stack rail">${testResults ? `<section class="score"><h2>即时独立应用</h2><p><strong>${testResults.total}</strong> / ${testResults.maximum} 分</p><small>${testResults.items.length} 道新情境题 · 课程版本 v${session.course.version}</small></section>`
      : `${progressCard(session.course, session)}<section class="card compact"><h2>独立测验未提交</h2><p>完成学习单元后，测验反馈会显示在这里。</p>${routeLink(activeUnit(session) < 0 ? "test" : "lesson", activeUnit(session) < 0 ? "前往测验" : "继续学习", "button secondary")}</section>`}
      ${testResults ? '<section class="card compact"><h2>再练习一轮</h2><p>旧报告会保留在本机教师端。</p><button class="button outline" data-action="restart">开启新会话</button></section>' : ""}
    </aside>
  </div>`;
}

function courseEditor(course) {
  return `<div class="columns page-columns">
    <section class="card"><h2>课程材料</h2><p class="muted">发布后生成新版本。正在进行的会话继续使用开课时的材料。</p>
      <form data-form="course">
        ${field("课程标题", "title", course.title, { required: true, maxlength: 70 })}
        ${field("课程导语", "description", course.description, { required: true, area: true })}
        ${course.units.map((unit, index) => `<details class="edit-unit" ${index === 0 ? "open" : ""}>
          <summary>${index + 1}. ${esc(unit.title)}</summary>
          <div class="form-grid">${field("单元标题", `u${index}-title`, unit.title, { required: true })}
          ${field("学习目标", `u${index}-goal`, unit.goal, { required: true })}
          ${field("核心概念", `u${index}-concept`, unit.concept, { required: true })}
          ${field("材料来源", `u${index}-source`, unit.source, { required: true })}
          ${field("第一级提示", `u${index}-hint0`, unit.hints[0], { required: true })}
          ${field("第二级提示", `u${index}-hint1`, unit.hints[1], { required: true })}</div>
          ${field("课后小结", `u${index}-summary`, unit.summary, { required: true, area: true })}
        </details>`).join("")}
        <div class="actions"><button class="button">发布新版本</button><span class="helper">当前已发布 v${course.version}</span></div>
      </form>
    </section>
    <aside class="stack rail">
      <section class="card compact"><h2>课程 JSON</h2><p>下载完整题库和评分表。导入会先校验必填项，然后发布为新版本。</p>
        <div class="actions"><button class="button outline small" data-action="export-course">下载课程</button><button class="button secondary small" data-action="pick-course">导入并发布</button></div>
        <input id="course-file" type="file" accept=".json,application/json" hidden>
      </section>
      <section class="card compact"><h2>应用边界</h2><p>这是公开教学演示。教师功能、试题与结果在浏览器内，适合展示流程和规则。</p></section>
    </aside>
  </div>`;
}

function instructorReports() {
  const all = store.current ? [store.current, ...store.history] : store.history;
  return `<section class="card"><h2>本机学习报告</h2><p class="muted">仅统计此浏览器中的记录。公开网页没有共享班级数据库。</p>
    ${all.length ? all.map((session) => `<div class="report-row">
      <div class="line"><h3>${esc(session.course.title)} · v${session.course.version}</h3>${session.test ? label(`${session.test.total} / ${session.test.maximum} 分`, "good") : label("进行中", "active")}</div>
      <p class="muted">${esc(new Date(session.startedAt).toLocaleString("zh-CN"))} · ${session.progress.filter((entry) => entry.status).length} / ${session.course.units.length} 个单元已练习</p>
      <ul class="note-list">${session.course.units.map((unit, index) => {
        const score = session.test?.items.find((item) => item.unit === unit.id)?.score;
        return `<li>${esc(unit.title)} · ${statusText(session.progress[index].status)}${score === undefined ? "" : ` · 独立作答 ${score} / 2 分`}</li>`;
      }).join("")}</ul>
      ${session.reflection ? `<p class="muted">拓展问题：${esc(session.reflection)}</p>` : ""}
      <button class="button outline small" data-action="export-report" data-session="${session.id}">下载此报告</button>
    </div>`).join("") : '<p class="muted">这里会显示此浏览器中创建的课程会话。</p>'}</section>`;
}

function instructorInbox() {
  const all = store.current ? [store.current, ...store.history] : store.history;
  const requests = all.flatMap((session) => session.requests.map((request) => ({ session, request }))).reverse();
  return `<section class="card"><h2>师生收件箱</h2><p class="muted">这里只接收本浏览器提交的演示留言。</p>
    ${requests.length ? requests.map(({ session, request }) => `<article class="report-row">
      <div class="line"><h3>${esc(request.text)}</h3>${request.reply ? label("已回复", "good") : label("待回复", "active")}</div>
      ${request.unit ? `<p class="muted">学生附上的单元：${esc(request.unit)}</p>` : ""}
      <form data-form="reply" data-session="${session.id}" data-request="${request.id}">
        ${field("教师回复", "reply", request.reply, { area: true, required: true, maxlength: 600 })}<button class="button secondary small">${request.reply ? "更新回复" : "发送回复"}</button>
      </form>
    </article>`).join("") : '<p class="muted">还没有学生留言。</p>'}</section>`;
}

function teacher() {
  if (store.current?.testStarted && !store.current.test) {
    return pageHeader("教师工作台", "当前浏览器正在进行独立测验。") + `<section class="card gate"><h2>测验结束后可以返回教师端</h2>${routeLink("test", "继续独立测验")}</section>`;
  }
  const tabs = [["course", "课程配置"], ["reports", "学习记录"], ["inbox", "师生收件箱"]];
  return pageHeader("教师工作台", "设置学习目标、发布教学材料，并查看本机演示记录。") + `<div class="teacher-tabs" aria-label="教师工作台选项">
    ${tabs.map(([key, title]) => `<button class="button outline" aria-pressed="${teacherTab === key}" data-action="teacher-tab" data-tab="${key}">${title}</button>`).join("")}
  </div>${teacherTab === "reports" ? instructorReports() : teacherTab === "inbox" ? instructorInbox() : courseEditor(store.published)}`;
}

const renderers = { overview, lesson, test, report, teacher };

function render({ focus = false } = {}) {
  route = location.hash.slice(1) || "overview";
  if (!Object.hasOwn(routes, route)) route = "overview";
  document.querySelector("#page-name").textContent = routes[route];
  document.querySelectorAll("[data-route]").forEach((link) => {
    if (link.dataset.route === route) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  document.title = `${routes[route]} · 支架课堂`;
  main.innerHTML = renderers[route]();
  if (focus) {
    main.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

function go(destination) {
  if (location.hash === `#${destination}`) render();
  else location.hash = destination;
}

function start() {
  if (!store.current) store.current = createSession(store.published);
  recap = null;
  save();
  go("lesson");
}

function readAnswer(data, key) {
  return { answer: Number(data.get(`${key}-answer`)), reason: Number(data.get(`${key}-reason`)) };
}

function findSession(id) {
  if (!id || id === store.current?.id) return store.current;
  return store.history.find((session) => session.id === id);
}

function addQuestion(text) {
  const session = store.current;
  const matches = [
    [/从众|服从|同伴|指令/u, "influence"], [/实验|设计|结果|匿名/u, "method"],
    [/迁移|检验|拓展|怎么研究/u, "transfer"], [/情境|研究对象|社会心理/u, "scope"]
  ];
  const concept = matches.find(([pattern]) => pattern.test(text))?.[1];
  const unit = session.course.units.find((entry) => entry.id === concept);
  const reply = unit ? `${unit.summary}（${unit.source}）` : "已记录你的问题。课程材料里没有匹配的解释，可以通过师生直通继续追问。";
  session.questions.push({ text, reply });
  save();
  render();
  document.querySelector("#question-card input")?.focus({ preventScroll: true });
}

function download(name, content) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(content, null, 2) + "\n"], { type: "application/json" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}

function publish(course) {
  if (!validCourse(course)) {
    announce("课程未发布。请检查所有文字字段、题目、答案索引和目标关联。");
    return;
  }
  course.version = store.published.version + 1;
  store.published = course;
  save();
  render();
  announce(`已发布课程 v${course.version}，下一次新会话将使用此版本。`);
}

function keepLessonPosition() {
  const history = document.querySelector(".attempts");
  if (history) history.scrollTop = history.scrollHeight;
}

main.addEventListener("submit", (event) => {
  const form = event.target;
  if (!form.matches("form[data-form]")) return;
  event.preventDefault();
  const data = new FormData(form);
  const getText = (name) => String(data.get(name) ?? "").trim();
  const session = store.current;
  switch (form.dataset.form) {
    case "lesson": {
      const { answer, reason } = readAnswer(data, "lesson");
      const result = teach(session, answer, reason, getText("reason-note"));
      if (!result) return;
      if (result.finished) recap = result.index;
      save();
      render();
      keepLessonPosition();
      main.querySelector(result.finished ? "[data-action=next]" : "form[data-form=lesson] input")?.focus({ preventScroll: true });
      break;
    }
    case "test": {
      if (gradeTest(session, session.course.test.map((_, index) => readAnswer(data, `test-${index}`)))) {
        save();
        go("report");
        announce("独立测验已提交。");
      }
      break;
    }
    case "side":
      if (getText("question")) addQuestion(getText("question"));
      break;
    case "request":
      if (!getText("question")) return;
      session.requests.push({
        id: crypto.randomUUID(),
        text: getText("question"),
        unit: data.has("attach") ? session.course.units[recap ?? activeUnit(session)]?.title || "" : "",
        reply: ""
      });
      save();
      render();
      announce("留言已进入本机教师收件箱。");
      break;
    case "reflection":
      session.reflection = getText("reflection");
      save();
      announce("拓展问题已保存。");
      break;
    case "course": {
      const course = structuredClone(store.published);
      course.title = getText("title");
      course.description = getText("description");
      course.units.forEach((unit, index) => {
        for (const key of ["title", "goal", "concept", "source", "summary"]) unit[key] = getText(`u${index}-${key}`);
        unit.hints = [getText(`u${index}-hint0`), getText(`u${index}-hint1`)];
      });
      publish(course);
      break;
    }
    case "reply": {
      const target = findSession(form.dataset.session)?.requests.find((request) => request.id === form.dataset.request);
      if (target && getText("reply")) {
        target.reply = getText("reply");
        save();
        render();
        announce("教师回复已保存。");
      }
      break;
    }
  }
});

main.addEventListener("click", async (event) => {
  const control = event.target.closest("[data-action]");
  if (!control) return;
  switch (control.dataset.action) {
    case "start": start(); break;
    case "start-test":
      if (store.current && activeUnit(store.current) < 0 && !store.current.test) {
        store.current.testStarted = true;
        save();
        render({ focus: true });
      }
      break;
    case "next": {
      recap = null;
      if (activeUnit(store.current) < 0) go("test");
      else render({ focus: true });
      break;
    }
    case "restart":
      store.history.unshift(store.current);
      store.current = null;
      start();
      break;
    case "quick-question": addQuestion(control.dataset.question); break;
    case "teacher-tab": teacherTab = control.dataset.tab; render(); break;
    case "pick-course": document.querySelector("#course-file").click(); break;
    case "export-course": download(`social-psychology-v${store.published.version}.json`, store.published); break;
    case "export-report": {
      const session = findSession(control.dataset.session);
      if (session) download(`learning-report-${session.id.slice(0, 8)}.json`, {
        title: session.course.title, version: session.course.version, startedAt: session.startedAt,
        goals: session.course.units.map((unit, index) => ({
          title: unit.title,
          goal: unit.goal,
          status: statusText(session.progress[index].status),
          attempts: session.progress[index].attempts
        })),
        test: session.test, reflection: session.reflection
      });
      break;
    }
    case "enable-ai": await enableAI(); break;
    case "rewrite": await rewriteHint(); break;
  }
});

main.addEventListener("change", async (event) => {
  if (event.target.form?.dataset.form === "test") {
    store.current.testDraft = Object.fromEntries(new FormData(event.target.form));
    save();
    return;
  }
  if (event.target.id !== "course-file") return;
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    if (file.size > 160000) throw new Error("文件过大");
    publish(JSON.parse(await file.text()));
  } catch {
    announce("无法导入课程，请使用小于 160 KB 的有效 JSON 文件。");
  } finally {
    event.target.value = "";
  }
});

async function enableAI() {
  if (!navigator.gpu) {
    ai.phase = "unavailable";
    ai.detail = "当前浏览器没有 WebGPU，可继续使用课堂提示。";
    render();
    return;
  }
  ai.phase = "loading";
  ai.detail = "正在准备本地模型。你可以继续学习。";
  render();
  try {
    const { CreateWebWorkerMLCEngine } = await import("https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm@0.2.89/+esm");
    ai.worker = new Worker(new URL("./model-worker.js", import.meta.url), { type: "module" });
    ai.engine = await CreateWebWorkerMLCEngine(ai.worker, "Qwen3-0.6B-q4f16_1-MLC", {
      initProgressCallback: ({ progress }) => {
        ai.detail = `模型准备进度 ${Math.round(progress * 100)}%`;
        const line = document.querySelector("#ai-detail");
        if (line) line.textContent = ai.detail;
      }
    });
    ai.phase = "ready";
    ai.detail = "在课堂给出提示后，可以请求本地 AI 补充解释。";
  } catch {
    ai.worker?.terminate();
    ai.worker = null;
    ai.phase = "failed";
    ai.detail = "模型启动失败，可继续按预设提示学习。";
  }
  if (route === "lesson" && !main.querySelector("input:focus, textarea:focus, select:focus")) render();
  else announce(ai.detail);
}

async function rewriteHint() {
  const session = store.current;
  const index = activeUnit(session);
  const entry = session.progress[index]?.attempts.at(-1);
  if (!entry || !/^提示/.test(entry.type) || !ai.engine || ai.busy) return;
  ai.busy = true;
  render();
  try {
    const result = await ai.engine.chat.completions.create({
      messages: [
        { role: "system", content: "你是社会心理学助教。只把给定提示用更简短的中文转述为一个引导性问题，保持事实不变，不给题目答案。直接输出一句。/no_think" },
        { role: "user", content: entry.feedback }
      ],
      temperature: 0.3,
      max_tokens: 160
    });
    const text = result.choices[0]?.message?.content?.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
    if (!text || text.includes("<think>")) throw new Error("Empty model output");
    entry.rewrite = text.slice(0, 260);
    save();
  } catch {
    announce("本地 AI 暂时无法补充说明，原提示仍可使用。");
  } finally {
    ai.busy = false;
    if (route === "lesson" && currentHint(session, index) === entry) render();
  }
}

function currentHint(session, index) {
  if (store.current !== session || activeUnit(session) !== index) return null;
  return session.progress[index]?.attempts.at(-1);
}

window.addEventListener("hashchange", () => render({ focus: location.hash !== "#main" }));
render();
