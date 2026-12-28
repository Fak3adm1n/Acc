(() => {
  const cfg = window.APP_CONFIG || {};
  const api = (cfg.API_BASE_URL || "").replace(/\/+$/, "");
  const $ = (id) => document.getElementById(id);
  const form = $("recordForm");
  const message = $("formMessage");
  const submit = $("submitButton");
  let records = [];

  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const setMessage = (text, type="") => { message.textContent = text; message.className = `message ${type}`; };

  async function request(path, options={}) {
    if (!api || api.includes("YOUR-WORKER-NAME")) throw new Error("请先在 docs/config.js 中配置 Worker 地址。");
    const res = await fetch(`${api}${path}`, options);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `请求失败（${res.status}）`);
    return data;
  }

  function filtered() {
    const q = $("searchInput").value.trim().toLowerCase();
    const duration = $("durationFilter").value;
    const reason = $("reasonFilter").value;
    return records.filter(r =>
      (!q || `${r.phoneModel} ${r.androidVersion}`.toLowerCase().includes(q)) &&
      (!duration || r.banDuration === duration) &&
      (!reason || r.banReason === reason)
    );
  }

  function render() {
    const list = filtered();
    $("recordsBody").innerHTML = list.length ? list.map(r => `<tr>
      <td>${esc(r.eventDate)}</td><td>${esc(r.phoneModel)}</td><td>${esc(r.androidVersion)}</td>
      <td>${esc(r.banDuration)}</td><td>${esc(r.banReason)}</td></tr>`).join("")
      : `<tr><td colspan="5" class="empty">没有符合条件的记录</td></tr>`;
    $("totalCount").textContent = records.length;
    const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 30);
    $("recentCount").textContent = records.filter(r => new Date(`${r.eventDate}T00:00:00`) >= cutoff).length;
    const latest = [...records].sort((a,b) => b.createdAt.localeCompare(a.createdAt))[0];
    $("lastUpdated").textContent = latest ? new Date(latest.createdAt).toLocaleDateString() : "暂无";
    $("loadMessage").textContent = `当前显示 ${list.length} 条，共 ${records.length} 条记录。`;
  }

  async function load() {
    $("recordsBody").innerHTML = `<tr><td colspan="5" class="empty">正在加载…</td></tr>`;
    try {
      const data = await request("/api/records");
      records = Array.isArray(data.records) ? data.records : [];
      render();
    } catch (e) {
      $("recordsBody").innerHTML = `<tr><td colspan="5" class="empty">${esc(e.message)}</td></tr>`;
      $("loadMessage").textContent = "无法读取样本。请检查 Worker 部署和 GitHub 仓库权限。";
      $("totalCount").textContent = "—"; $("recentCount").textContent = "—"; $("lastUpdated").textContent = "—";
    }
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (form.elements.website.value) return;
    const fd = new FormData(form);
    const payload = {
      phoneModel: String(fd.get("phoneModel") || "").trim(),
      androidVersion: String(fd.get("androidVersion") || "").trim(),
      banDuration: String(fd.get("banDuration") || ""),
      banReason: String(fd.get("banReason") || ""),
      eventDate: String(fd.get("eventDate") || "")
    };
    submit.disabled = true; submit.textContent = "提交中…"; setMessage("");
    try {
      await request("/api/records", {
        method: "POST",
        headers: {"Content-Type":"application/json"},
        body: JSON.stringify(payload)
      });
      form.reset();
      setMessage("提交成功，记录已写入 GitHub。", "ok");
      await load();
    } catch (e) {
      setMessage(e.message, "error");
    } finally {
      submit.disabled = false; submit.textContent = "提交记录";
    }
  });

  ["searchInput","durationFilter","reasonFilter"].forEach(id => $(id).addEventListener("input", render));
  $("refreshButton").addEventListener("click", load);
  $("exportButton").addEventListener("click", () => {
    const rows = filtered();
    const cols = ["eventDate","phoneModel","androidVersion","banDuration","banReason"];
    const header = ["日期","手机型号","安卓版本","封禁时长","封禁理由"];
    const quote = v => `"${String(v ?? "").replace(/"/g,'""')}"`;
    const csv = "\uFEFF" + [header, ...rows.map(r => cols.map(k => r[k]))].map(row => row.map(quote).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], {type:"text/csv;charset=utf-8"}));
    const a = document.createElement("a"); a.href = url; a.download = "ban-records.csv"; a.click(); URL.revokeObjectURL(url);
  });

  load();
})();
