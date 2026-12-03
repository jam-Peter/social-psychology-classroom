import { defaultCourse } from "./course.js";

const VERSION = 1;
const STATUS = { independent: "独立完成", supported: "提示后完成", review: "建议复习" };

export function createSession(course, now = new Date()) {
  return {
    id: crypto.randomUUID(),
    course: structuredClone(course),
    startedAt: now.toISOString(),
    progress: course.units.map(() => ({ task: 0, attempts: [], status: null })),
    testStarted: false,
    testDraft: {},
    test: null,
    questions: [],
    requests: [],
    reflection: ""
  };
}

export function createStore() {
  return { schema: VERSION, published: structuredClone(defaultCourse), current: null, history: [] };
}

export function validCourse(course) {
  const hasText = (value) => typeof value === "string" && value.trim().length > 0 && value.length <= 800;
  const validItem = (item) => item && hasText(item.scene) && hasText(item.question)
    && Array.isArray(item.options) && item.options.length >= 2 && item.options.length <= 5
    && Array.isArray(item.evidence) && item.evidence.length >= 2 && item.evidence.length <= 5
    && item.options.every(hasText) && item.evidence.every(hasText)
    && Number.isInteger(item.answer) && item.answer >= 0 && item.answer < item.options.length
    && Number.isInteger(item.reason) && item.reason >= 0 && item.reason < item.evidence.length;
  if (!course || !hasText(course.title) || !hasText(course.description)
    || !Array.isArray(course.units) || course.units.length < 1 || course.units.length > 8
    || !Array.isArray(course.test) || course.test.length !== course.units.length) return false;
  const ids = new Set(course.units.map((unit) => unit?.id));
  return ids.size === course.units.length
    && course.units.every((unit) => unit && typeof unit.id === "string" && /^[a-z][a-z0-9-]{0,25}$/.test(unit.id)
      && [unit.title, unit.goal, unit.concept, unit.summary, unit.source].every(hasText)
      && Array.isArray(unit.hints) && unit.hints.length === 2 && unit.hints.every(hasText)
      && Array.isArray(unit.tasks) && unit.tasks.length === 2 && unit.tasks.every(validItem))
    && new Set(course.test.map((item) => item?.unit)).size === ids.size
    && course.test.every((item) => validItem(item) && ids.has(item.unit));
}

export function activeUnit(session) {
  return session.progress.findIndex((entry) => entry.status === null);
}

export function statusText(status) {
  return STATUS[status] || "待学习";
}

export function scoreItem(item, answer, reason) {
  if (answer !== item.answer || (reason !== -1 && reason !== item.reason)) return 0;
  return reason === item.reason ? 2 : 1;
}

export function teach(session, answer, reason, note) {
  const index = activeUnit(session);
  if (index < 0 || session.testStarted || session.test) return;
  const unit = session.course.units[index];
  const state = session.progress[index];
  const item = unit.tasks[state.task];
  const score = scoreItem(item, answer, reason);
  let feedback;
  let type;
  if (score === 2) {
    state.status = state.attempts.length === 0 ? "independent" : "supported";
    type = "小结";
    feedback = "你找到了关键线索。" + unit.summary;
  } else if (state.task === 1) {
    state.status = "review";
    type = "复习建议";
    feedback = unit.summary + " 学习报告会保留这个待复习目标。";
  } else if (state.attempts.length < 2) {
    type = state.attempts.length ? "提示 2" : "提示 1";
    const prompt = score === 1 ? "你的判断方向正确，再找一条能支持它的证据。" : "先看看下面的线索，再试一次。";
    feedback = prompt + " " + unit.hints[state.attempts.length];
  } else {
    state.task = 1;
    type = "讲解并换题";
    feedback = unit.summary + " 接下来换一个情境练习。";
  }
  state.attempts.push({
    answer: item.options[answer],
    evidence: reason === -1 ? "暂时不确定" : item.evidence[reason],
    note,
    type,
    feedback,
    score
  });
  return { finished: state.status !== null, index };
}

export function gradeTest(session, answers, now = new Date()) {
  if (session.test || !session.testStarted || activeUnit(session) !== -1 || answers.length !== session.course.test.length) return false;
  const items = session.course.test.map((item, index) => ({
    ...answers[index],
    unit: item.unit,
    score: scoreItem(item, answers[index].answer, answers[index].reason)
  }));
  session.test = {
    items,
    total: items.reduce((sum, item) => sum + item.score, 0),
    maximum: items.length * 2,
    submittedAt: now.toISOString()
  };
  session.testDraft = {};
  return true;
}
