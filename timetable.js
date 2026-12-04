(() => {
  "use strict";
  const KEY = "tgu-personal-timetable-2026-v1";
  const days = ["日", "月", "火", "水", "木", "金", "土"];
  const terms = ["春学期", "秋学期", "通年", "第1ターム", "第2ターム", "第3ターム", "第4ターム"];
  const $ = id => document.getElementById(id);
  let entries = [], courses = [], editId = null, storageError = "";
  const valid = item => item && typeof item.id === "string" && terms.includes(item.term)
    && days.slice(1).includes(item.day) && Number.isInteger(item.period) && item.period >= 1 && item.period <= 7
    && typeof item.name === "string" && item.name.length <= 150 && typeof item.room === "string" && item.room.length <= 80;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "[]");
    if (!Array.isArray(saved) || !saved.every(valid)) throw new Error("invalid data");
    entries = saved;
  } catch { storageError = "保存済みの時間割を読み込めませんでした。ブラウザの保存設定をご確認ください。"; }

  const dialog = document.createElement("dialog");
  dialog.className = "room-dialog timetable-dialog";
  dialog.setAttribute("aria-labelledby", "timetableTitle");
  dialog.innerHTML = `<form method="dialog"><button class="dialog-close" aria-label="閉じる">×</button></form>
    <div class="dialog-head"><h2 id="timetableTitle">時間割を登録・編集</h2></div>
    <div class="timetable-body">
      <label class="field">授業データから探す<input id="courseSearch" type="search" maxlength="100" placeholder="授業名・教室・科目コード"></label>
      <p id="courseSearchNote" class="term-auto-note">読み込み中です。手入力でも登録できます。</p><div id="courseMatches"></div>
      <form id="timetableForm" class="timetable-fields">
        <label class="field">開講期<select id="personalTerm">${terms.map(t => `<option>${t}</option>`).join("")}</select></label>
        <label class="field">曜日<select id="personalDay">${days.slice(1).map(d => `<option>${d}</option>`).join("")}</select></label>
        <label class="field">時限<select id="personalPeriod">${Object.keys(PERIOD_TIMES).map(p => `<option value="${p}">${p}限</option>`).join("")}</select></label>
        <label class="field">授業名<input id="personalName" required maxlength="150"></label>
        <label class="field">教室<input id="personalRoom" required maxlength="80" placeholder="例：N203"></label>
        <button class="now-button" id="savePersonal" type="submit">追加する</button><button id="cancelPersonalEdit" type="button" hidden>編集をやめる</button>
      </form>
      <p id="personalMessage" role="status"></p><div id="personalEntries"></div>
      <details class="timetable-transfer">
        <summary>時間割を別の端末へ移す・バックアップ</summary>
        <p>この端末でJSONを書き出し、ファイルを別の端末へ送って、同じサイトから読み込んでください。</p>
        <button id="exportTimetable" type="button">JSONを書き出す</button>
        <label class="field">JSONを読み込む<input id="importTimetable" type="file" accept=".json,application/json" aria-describedby="timetableTransferNote"></label>
        <p id="timetableTransferNote" class="term-auto-note">読み込むと全学期の時間割を置き換えます。自動同期はされません。ファイルには授業名・教室が含まれるため、共有先にご注意ください。</p>
      </details>
      <button id="clearTimetable" type="button">時間割をすべて削除</button>
      <p class="term-auto-note">2026年度用。このブラウザに保存されます。サイトデータの削除で時間割も消えるため、JSONでバックアップできます。</p>
    </div>`;
  document.body.append(dialog);
  const seasonalClear = document.createElement("button");
  seasonalClear.type = "button";
  seasonalClear.id = "seasonalClearTimetable";
  seasonalClear.textContent = "学期末：時間割をすべて削除";
  seasonalClear.hidden = true;
  $("personalUpcoming").after(seasonalClear);
  function persist(next) {
    try { localStorage.setItem(KEY, JSON.stringify(next)); }
    catch { $("personalMessage").textContent = "保存できませんでした。ブラウザの保存設定や空き容量をご確認ください。"; return false; }
    entries = next; storageError = ""; renderEntries(); renderUpcoming(); window.dispatchEvent(new Event("timetablechange")); return true;
  }
  function resetForm() { editId = null; $("timetableForm").reset(); $("savePersonal").textContent = "追加する"; $("cancelPersonalEdit").hidden = true; }
  function renderEntries() {
    $("personalEntries").innerHTML = entries.length ? entries.map(e => `<div class="personal-entry"><div><strong>${escapeHtml(e.name)}</strong><br>${escapeHtml(e.term)}・${e.day}曜${e.period}限 ／ ${escapeHtml(e.room)}</div><div><button type="button" data-edit="${escapeHtml(e.id)}">編集</button> <button type="button" data-delete="${escapeHtml(e.id)}">削除</button></div></div>`).join("") : "<p>時間割はまだ登録されていません。</p>";
    $("clearTimetable").disabled = !entries.length;
    $("exportTimetable").disabled = !entries.length;
  }
  $("exportTimetable").addEventListener("click", () => {
    if (!entries.length) return;
    const data = { format: "tgu-personal-timetable", version: 1, academicYear: 2026,
      exportedAt: new Date().toISOString(), entries };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url; link.download = "tgu-timetable-2026.json";
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    $("personalMessage").textContent = "JSONの書き出しを開始しました。保存したファイルを別の端末で読み込めます。";
  });
  $("importTimetable").addEventListener("change", async event => {
    const input = event.target, file = input.files[0];
    input.value = "";
    if (!file) return;
    input.disabled = true;
    try {
      if (file.size > 1024 * 1024) throw new Error("ファイルは1MB以下のJSONを選んでください。");
      let data;
      try { data = JSON.parse(await file.text()); }
      catch { throw new Error("JSONを読み込めませんでした。書き出したファイルを選び直してください。"); }
      if (!data || data.format !== "tgu-personal-timetable" || data.version !== 1 || data.academicYear !== 2026) {
        throw new Error("このファイルは対応する2026年度の時間割JSONではありません。");
      }
      if (!Array.isArray(data.entries) || data.entries.length > 1000
        || !data.entries.every(e => valid(e) && e.id.trim() && e.id.length <= 100 && e.name.trim() && e.room.trim())
        || new Set(data.entries.map(e => e.id)).size !== data.entries.length) {
        throw new Error("時間割の授業データが不正です。登録済みの時間割は変更していません。");
      }
      const next = data.entries.map(({ id, term, day, period, name, room }) => ({ id, term, day, period, name, room }));
      if (!confirm(`${next.length}件の授業を読み込みます。${entries.length ? `このブラウザの全学期の時間割（${entries.length}件）を置き換えます。必要なら先にJSONを書き出してください。` : "このブラウザに保存します。"}よろしいですか？`)) {
        $("personalMessage").textContent = "読み込みをキャンセルしました。"; return;
      }
      if (persist(next)) { resetForm(); $("personalMessage").textContent = `${next.length}件の授業を読み込み、このブラウザに保存しました。`; }
    } catch (error) { $("personalMessage").textContent = error.message; }
    finally { input.disabled = false; }
  });
  function roomUsage(room, period, date, label) {
    if (!state.data) return `<p class="next-room-status is-unknown">${escapeHtml(label)}：利用予定を読み込み中…</p>`;
    if (!state.rooms.includes(room)) return `<p class="next-room-status is-unknown">${escapeHtml(label)}：教室データの対象外です。現地でご確認ください。</p>`;
    const session = resolveTerm(date);
    const classes = state.data.courses.filter(course => activeTerms[session.term].has(course.term)
      && course.meetings.some(meeting => meeting.room === room && meeting.day === japaneseDay(date) && meeting.period === period));
    const names = [...new Set(classes.map(course => course.courseName))];
    return names.length
      ? `<p class="next-room-status room-in-use"><strong>${escapeHtml(label)}：使用中（時間割上）</strong><span>${escapeHtml(names.join("／"))}</span></p>`
      : `<p class="next-room-status room-is-free"><strong>${escapeHtml(label)}：空き（時間割上）</strong></p>`;
  }
  function nextRoomStatus(entry, date, minute) {
    if (entry.offset !== 0) return "";
    const currentPeriod = Object.entries(PERIOD_TIMES).find(([, times]) => {
      const [start, end] = times.map(time => { const [h,m] = time.split(":").map(Number); return h*60+m; });
      return start <= minute && minute < end;
    });
    let html = currentPeriod ? roomUsage(entry.room, Number(currentPeriod[0]), date, `今の${currentPeriod[0]}限`)
      : '<p class="next-room-status is-unknown">現在は授業時間外です。実際の利用状況は現地でご確認ください。</p>';
    if (entry.period > 1 && Number(currentPeriod?.[0]) !== entry.period - 1) {
      // "使用中" applies only to the current period; past/future slots are plans.
      html += roomUsage(entry.room, entry.period - 1, date, `直前の${entry.period-1}限`)
        .replace("使用中（時間割上）", "授業あり（時間割上）");
    }
    return `<div class="next-room-usage" aria-label="教室の利用予定">${html}</div>`;
  }
  function renderUpcoming(date = new Date()) {
    const banner = $("nextClassBanner");
    banner.hidden = !entries.length;
    banner.textContent = "次の授業を確認しています。";
    const calendar = tokyoParts(date);
    const monthDay = Number(calendar.month) * 100 + Number(calendar.day);
    seasonalClear.hidden = !entries.length || !((monthDay >= 710 && monthDay <= 831) || (monthDay >= 201 && monthDay <= 331));
    if (storageError) { banner.hidden = true; $("personalUpcoming").textContent = storageError; return; }
    if (!entries.length) { $("personalUpcoming").textContent = "「登録・編集」から時間割を登録すると、次の授業と教室を表示します。"; return; }
    const parts = tokyoParts(date), resolved = resolveTerm(date);
    if (!resolved.isInSession || !(Number(parts.year) === 2026 || (Number(parts.year) === 2027 && Number(parts.month) <= 2))) {
      banner.textContent = "現在は2026年度の授業期間外です。登録した時間割はページ下部から確認できます。";
      $("personalUpcoming").textContent = "2026年度の授業期間外です。登録した時間割は「登録・編集」から確認できます。"; return;
    }
    const today = days.indexOf(japaneseDay(date)), minute = Number(parts.hour) * 60 + Number(parts.minute);
    const todayDate = new Date(`${parts.year}-${parts.month}-${parts.day}T00:00:00+09:00`);
    const events = [];
    for (let offset = 0; offset <= 7; offset++) {
      const target = new Date(todayDate.getTime() + offset * 86400000), session = resolveTerm(target);
      if (!session.isInSession) continue;
      for (const e of entries) {
        if (e.day !== days[(today + offset) % 7] || !activeTerms[session.term].has(e.term)) continue;
        const mins = PERIOD_TIMES[e.period].map(time => { const [h,m] = time.split(":").map(Number); return h*60+m; });
        events.push({ ...e, offset, start: mins[0], end: mins[1] });
      }
    }
    events.sort((a,b) => a.offset-b.offset || a.start-b.start);
    const current = events.filter(e => e.offset === 0 && e.start <= minute && minute < e.end);
    const nextEvent = events.find(e => e.offset > 0 || e.start > minute);
    const next = nextEvent ? events.filter(e => e.offset === nextEvent.offset && e.start === nextEvent.start) : [];
    const card = (label, items) => `<div class="personal-class"><strong>${label}</strong>${items.map(e => `<p>${escapeHtml(e.name)} ／ <b>${escapeHtml(e.room)}</b><br><small>${e.offset === 0 ? "今日" : e.offset === 1 ? "明日" : `${e.day}曜日` }・${e.period}限（${PERIOD_TIMES[e.period].join("〜")}）</small></p>`).join("")}</div>`;
    const remaining = nextEvent && nextEvent.offset === 0 ? `開始まであと${nextEvent.start-minute}分` : "";
    banner.innerHTML = next.length
      ? `<strong class="next-class-heading">次の授業 <span>${remaining}</span></strong>${next.map(e => `<div class="next-class-detail"><p class="next-class-room">${escapeHtml(e.room)}</p><p class="next-class-name">${escapeHtml(e.name)}</p><p class="next-class-time">${e.offset === 0 ? "今日" : e.offset === 1 ? "明日" : `${e.day}曜日`}・${e.period}限（${PERIOD_TIMES[e.period].join("〜")}）</p>${nextRoomStatus(e,date,minute)}</div>`).join("")}<small>シラバス上の予定です。休講・補講・教室変更や、実際の空室は反映・保証されません。</small>`
      : "今後1週間に登録された次の授業はありません。";
    const week = events.filter(e => (e.offset > 0 || e.start > minute) && (e.offset < 7 || e.start <= minute));
    const weekDays = [...new Set(week.map(e => e.offset))];
    const weekList = weekDays.map(offset => {
      const dayParts = tokyoParts(new Date(todayDate.getTime() + offset * 86400000));
      const label = `${Number(dayParts.month)}月${Number(dayParts.day)}日（${days[(today + offset) % 7]}）${offset === 0 ? "・今日" : offset === 1 ? "・明日" : ""}`;
      return card(label, week.filter(e => e.offset === offset));
    }).join("");
    $("personalUpcoming").innerHTML = (current.length ? card("現在の授業", current) : "")
      + "<h3>これから1週間の授業</h3>"
      + (week.length ? weekList : "<p>今後1週間に登録された授業はありません。</p>")
      + "<small>日本時間・通常の曜日の時間割で案内しています。祝日・授業振替は反映されません。</small>";
  }
  $("editTimetable").addEventListener("click", () => { renderEntries(); dialog.showModal(); });
  $("cancelPersonalEdit").addEventListener("click", resetForm);
  $("timetableForm").addEventListener("submit", event => {
    event.preventDefault();
    const entry = { id: editId || crypto.randomUUID(), term: $("personalTerm").value, day: $("personalDay").value,
      period: Number($("personalPeriod").value), name: $("personalName").value.trim(), room: $("personalRoom").value.trim() };
    if (!entry.name || !entry.room || !valid(entry)) { $("personalMessage").textContent = "授業名と教室を入力してください。"; return; }
    if (entries.some(e => e.id !== entry.id && e.term === entry.term && e.day === entry.day && e.period === entry.period && e.name === entry.name && e.room === entry.room)) {
      $("personalMessage").textContent = "同じ授業は登録済みです。"; return;
    }
    if (persist([...entries.filter(e => e.id !== entry.id), entry])) { resetForm(); $("personalMessage").textContent = "このブラウザに保存しました。"; }
  });
  $("personalEntries").addEventListener("click", event => {
    const edit = event.target.closest("[data-edit]"), remove = event.target.closest("[data-delete]");
    if (edit) {
      const e = entries.find(item => item.id === edit.dataset.edit); if (!e) return;
      editId = e.id;
      for (const [id, value] of Object.entries({ personalTerm:e.term, personalDay:e.day, personalPeriod:e.period, personalName:e.name, personalRoom:e.room })) $(id).value = value;
      $("savePersonal").textContent = "変更を保存"; $("cancelPersonalEdit").hidden = false; $("personalName").focus();
    }
    if (remove && confirm("この授業を時間割から削除しますか？") && persist(entries.filter(e => e.id !== remove.dataset.delete))) { resetForm(); $("personalMessage").textContent = "削除しました。"; }
  });
  function clearAll() {
    if (confirm("このブラウザに保存した全学期の時間割をすべて削除しますか？この操作は元に戻せません。") && persist([])) {
      resetForm(); $("personalMessage").textContent = "時間割をすべて削除しました。";
    }
  }
  $("clearTimetable").addEventListener("click", clearAll);
  seasonalClear.addEventListener("click", clearAll);
  let matches = [];
  $("courseSearch").addEventListener("input", () => {
    const query = $("courseSearch").value.trim().toLocaleLowerCase();
    const all = query ? courses.filter(c => `${c.courseName} ${c.courseCode} ${c.meetings.map(m => m.room).join(" ")}`.toLocaleLowerCase().includes(query)) : [];
    matches = all.slice(0, 20);
    $("courseSearchNote").textContent = query ? `${all.length}件（先頭20件まで表示）。選択後に教室等を修正できます。` : "授業名・教室・科目コードで検索できます。見つからない授業は下で手入力できます。";
    $("courseMatches").innerHTML = matches.map((c,i) => `<button type="button" data-course="${i}">${escapeHtml(c.courseName)}<small>${escapeHtml(c.term)}・クラス${escapeHtml(c.class)}・${escapeHtml(c.teacher)} ／ ${escapeHtml(c.meetings.map(m => `${m.day}${m.period}限 ${m.room}`).join("／"))}</small></button>`).join("");
  });
  $("courseMatches").addEventListener("click", event => {
    const button = event.target.closest("[data-course]"); if (!button) return;
    const course = matches[Number(button.dataset.course)], meeting = course.meetings[0]; if (!meeting) return;
    resetForm(); $("personalTerm").value = course.term; $("personalDay").value = meeting.day; $("personalPeriod").value = meeting.period;
    $("personalName").value = course.courseName; $("personalRoom").value = meeting.room;
    $("personalMessage").textContent = "内容を確認して「追加する」を押してください。複数の曜日・時限がある授業は、それぞれ登録してください。";
  });
  fetch("./data/room-schedule-2026.json?v=20260928").then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(data => {
    courses = data.courses.filter(c => terms.includes(c.term) && c.meetings.length);
    $("courseSearchNote").textContent = "授業名・教室・科目コードで検索できます。見つからない授業は手入力できます。";
  }).catch(() => { $("courseSearchNote").textContent = "授業データを読み込めませんでした。手入力で登録できます。"; });
  window.addEventListener("storage", event => { if (event.key === KEY || event.key === null) { try { const data = JSON.parse(localStorage.getItem(KEY) || "[]"); if (Array.isArray(data) && data.every(valid)) { entries = data; storageError = ""; renderEntries(); renderUpcoming(); } } catch {} } });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) renderUpcoming(); });
  window.addEventListener("classroomdataready", () => renderUpcoming());
  let displayedMinute = "";
  setInterval(() => {
    const minute = new Date().toISOString().slice(0, 16);
    if (minute !== displayedMinute) { displayedMinute = minute; renderUpcoming(); }
  }, 1000);
  renderUpcoming();
})();
