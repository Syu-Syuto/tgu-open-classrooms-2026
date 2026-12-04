const PERIOD_TIMES = {
  1: ["08:30", "10:10"],
  2: ["10:20", "12:00"],
  3: ["12:50", "14:30"],
  4: ["14:40", "16:20"],
  5: ["16:30", "18:10"],
  6: ["18:20", "20:00"],
  7: ["20:10", "21:50"],
};

const state = {
  data: null,
  rooms: [],
  day: "水",
  period: 3,
  term: "1",
};

const termLabels = {
  "1": "第1ターム",
  "2": "第2ターム",
  "3": "第3ターム",
  "4": "第4ターム",
};

const activeTerms = {
  "1": new Set(["春学期", "通年", "第1ターム"]),
  "2": new Set(["春学期", "通年", "第2ターム"]),
  "3": new Set(["秋学期", "通年", "第3ターム"]),
  "4": new Set(["秋学期", "通年", "第4ターム"]),
};

const TERM_CALENDAR = [
  { term: "1", start: 407, end: 603 },
  { term: "2", start: 605, end: 724 },
  { term: "3", start: 1015, end: 1208 },
  { term: "4", start: 1211, end: 1231 },
  { term: "4", start: 101, end: 209 },
];

const TOKYO_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const escapeHtml = (value = "") => String(value)
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;")
  .replaceAll("'", "&#039;");

function tokyoParts(date = new Date()) {
  return Object.fromEntries(TOKYO_FORMATTER.formatToParts(date)
    .filter(part => part.type !== "literal")
    .map(part => [part.type, part.value]));
}

function resolveTerm(date = new Date()) {
  const parts = tokyoParts(date);
  const monthDay = Number(parts.month) * 100 + Number(parts.day);
  const active = TERM_CALENDAR.find(range => monthDay >= range.start && monthDay <= range.end);
  if (active) return { term: active.term, isInSession: true };

  if (monthDay <= 406) return { term: "1", isInSession: false };
  if (monthDay === 604) return { term: "2", isInSession: false };
  if (monthDay >= 725 && monthDay <= 1014) return { term: "3", isInSession: false };
  if (monthDay >= 1209 && monthDay <= 1210) return { term: "4", isInSession: false };
  return { term: "1", isInSession: false };
}

function applyAutomaticTerm(date = new Date()) {
  const resolved = resolveTerm(date);
  selectTerm(resolved.term);
  document.getElementById("termAutoNote").textContent = resolved.isInSession
    ? `日本時間の現在日時から${termLabels[state.term]}を選択しています`
    : `授業期間外のため、次の${termLabels[state.term]}を表示しています`;
}

function currentOrNextPeriod(date = new Date()) {
  const parts = tokyoParts(date);
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);
  for (const [period, [start, end]] of Object.entries(PERIOD_TIMES)) {
    const [sh, sm] = start.split(":").map(Number);
    const [eh, em] = end.split(":").map(Number);
    const startMin = sh * 60 + sm;
    const endMin = eh * 60 + em;
    if (minutes <= endMin) return Number(period);
    if (minutes < startMin) return Number(period);
  }
  return 7;
}

function japaneseDay(date = new Date()) {
  const dayMap = { Sun: "日", Mon: "月", Tue: "火", Wed: "水", Thu: "木", Fri: "金", Sat: "土" };
  return dayMap[tokyoParts(date).weekday];
}

function buildSchedule() {
  const schedule = new Map(state.rooms.map(room => [room, new Map()]));
  const terms = activeTerms[state.term];
  state.data.courses.forEach(course => {
    if (!terms.has(course.term)) return;
    course.meetings.forEach(meeting => {
      if (meeting.day !== state.day || !schedule.has(meeting.room)) return;
      const roomSchedule = schedule.get(meeting.room);
      const existing = roomSchedule.get(meeting.period) || [];
      existing.push(course);
      roomSchedule.set(meeting.period, existing);
    });
  });
  return schedule;
}

function availabilityFor(roomSchedule) {
  let lastFree = state.period;
  for (let p = state.period + 1; p <= 7; p += 1) {
    if (roomSchedule.has(p)) break;
    lastFree = p;
  }
  const nextPeriod = lastFree < 7 ? lastFree + 1 : null;
  const nextClasses = nextPeriod ? roomSchedule.get(nextPeriod) : null;
  return { lastFree, nextPeriod, nextClasses };
}

function render() {
  if (!state.data) return;
  const schedule = buildSchedule();
  const available = state.rooms.filter(room => !schedule.get(room).has(state.period));

  document.getElementById("resultCount").textContent = available.length;
  document.getElementById("resultContext").textContent = `${termLabels[state.term]}・${state.day}曜日・${state.period}限`;
  document.querySelector(".results-section").setAttribute("aria-busy", "false");

  const results = document.getElementById("results");
  const floors = [...new Set(state.rooms.map(room => room.slice(1, 2)))].sort();
  const symbols = ["×", "①", "②", "③", "④", "⑤", "⑥", "⑦"];
  results.innerHTML = floors.map(floor => {
    const rows = ["C", "N", "S", "W"].map(building => {
      const rooms = state.rooms.filter(room => room[0] === building && room[1] === floor);
      if (!rooms.length) return "";
      const cells = rooms.map(room => {
        const roomSchedule = schedule.get(room);
        const occupied = roomSchedule.has(state.period);
        const count = occupied ? 0 : availabilityFor(roomSchedule).lastFree - state.period + 1;
        const description = occupied
          ? `${room}・${state.period}限は使用中。タップで授業予定を確認`
          : `${room}・${state.period}限から${count}コマ連続で空き。タップで授業予定を確認`;
        return `<button class="room-card room-cell ${occupied ? "is-occupied" : `free-${Math.min(count, 4)}`}" type="button" data-room="${escapeHtml(room)}" data-free-count="${count}" aria-label="${escapeHtml(description)}" title="${escapeHtml(description)}"><span class="cell-room">${escapeHtml(room)}</span><span class="cell-status" aria-hidden="true">${symbols[count]}</span></button>`;
      }).join("");
      return `<div class="floor-building"><span class="building-label" aria-label="${building}棟">${building}</span><div class="floor-rooms">${cells}</div></div>`;
    }).join("");
    return `<section class="floor-group ${Number(floor) >= 3 ? "upper-floor" : ""}" aria-labelledby="floor-${floor}"><h3 id="floor-${floor}" class="floor-label">${floor}F</h3><div class="floor-content">${rows}</div></section>`;
  }).join("");

  results.querySelectorAll("[data-room]").forEach(button => {
    button.addEventListener("click", () => openRoom(button.dataset.room, schedule.get(button.dataset.room)));
  });
}

function openRoom(room, roomSchedule) {
  const periods = Array.from({ length: 7 }, (_, index) => index + 1).map(period => {
    const classes = roomSchedule.get(period) || [];
    const selected = period === state.period ? " is-selected" : "";
    if (!classes.length) {
      return `<div class="period-item is-free${selected}"><div class="period-label">${period}限</div><div><p class="period-status">空き</p><p class="period-detail">${PERIOD_TIMES[period].join("〜")}</p></div></div>`;
    }
    return `<div class="period-item${selected}"><div class="period-label">${period}限</div><div><p class="period-status">${escapeHtml(classes.map(item => item.courseName).join("／"))}</p><p class="period-detail">${PERIOD_TIMES[period].join("〜")}</p></div></div>`;
  }).join("");

  document.getElementById("dialogContent").innerHTML = `
    <div class="dialog-head"><p>${termLabels[state.term]}・${state.day}曜日</p><h2>${room}</h2></div>
    <div class="daily-list">${periods}</div>`;
  document.getElementById("roomDialog").showModal();
}

function selectDay(day) {
  state.day = day;
  document.querySelectorAll("[data-day]").forEach(button => {
    const selected = button.dataset.day === day;
    button.classList.toggle("active", selected); button.setAttribute("aria-pressed", String(selected));
  });
}

function selectPeriod(period) {
  state.period = Number(period);
  document.querySelectorAll("[data-period]").forEach(button => {
    const selected = Number(button.dataset.period) === state.period;
    button.classList.toggle("active", selected); button.setAttribute("aria-pressed", String(selected));
  });
}

function selectTerm(term) {
  state.term = String(term);
  document.querySelectorAll("[data-term]").forEach(button => {
    const selected = button.dataset.term === state.term;
    button.classList.toggle("active", selected); button.setAttribute("aria-pressed", String(selected));
  });
}

function searchNow() {
  const now = new Date();
  const day = japaneseDay(now);
  if (!["月", "火", "水", "木", "金", "土"].includes(day)) {
    selectDay("月");
  } else {
    selectDay(day);
  }
  applyAutomaticTerm(now);
  selectPeriod(currentOrNextPeriod(now));
  render();
}

async function init() {
  applyAutomaticTerm();
  selectDay(state.day);
  selectPeriod(state.period);

  document.querySelectorAll("[data-day]").forEach(button => button.addEventListener("click", () => {
    selectDay(button.dataset.day);
    render();
  }));
  document.querySelectorAll("[data-period]").forEach(button => button.addEventListener("click", () => {
    selectPeriod(button.dataset.period);
    render();
  }));
  document.querySelectorAll("[data-term]").forEach(button => button.addEventListener("click", () => {
    selectTerm(button.dataset.term);
    document.getElementById("termAutoNote").textContent = "開講期を手動で選択しています";
    render();
  }));
  document.getElementById("nowButton").addEventListener("click", searchNow);

  try {
    const [scheduleResponse, roomsResponse] = await Promise.all([
      fetch("./data/room-schedule-2026.json?v=20260928"),
      fetch("./data/rooms-2026.json?v=20260928"),
    ]);
    if (!scheduleResponse.ok || !roomsResponse.ok) throw new Error("data request failed");
    state.data = await scheduleResponse.json();
    state.rooms = (await roomsResponse.json()).rooms;
    render();
    window.dispatchEvent(new Event("classroomdataready"));
  } catch (error) {
    document.querySelector(".results-section").setAttribute("aria-busy", "false");
    document.getElementById("results").innerHTML = '<div class="empty-state">データを読み込めませんでした。ページを再読み込みしてください。</div>';
  }
}

init();
