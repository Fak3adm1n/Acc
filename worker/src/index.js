const GH_API = "https://api.github.com";
const allowedDurations = new Set(["1天", "3天", "7天", "30天", "永久", "其他/不明确"]);
const allowedReasons = new Set(["第三方工具", "网络波动", "异常环境", "其他", "不确定"]);

function corsHeaders(origin, env) {
  const allowed = env.ALLOWED_ORIGIN || "";
  const headers = {
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin"
  };
  if (origin && origin === allowed) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}
function json(data, status, origin, env) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {"Content-Type":"application/json; charset=utf-8", "Cache-Control":"no-store", ...corsHeaders(origin, env)}
  });
}
function cleanText(value, max) {
  return typeof value === "string" ? value.trim().replace(/[<>]/g, "").slice(0, max) : "";
}
function validDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0,10) === s;
}
function ghHeaders(env) {
  return {
    "Authorization": `Bearer ${env.GITHUB_TOKEN}`,
    "Accept": "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "anonymous-ban-stats-worker"
  };
}
function repoPath(env) {
  return `/repos/${encodeURIComponent(env.GITHUB_OWNER)}/${encodeURIComponent(env.GITHUB_REPO)}`;
}

async function listRecords(env) {
  const url = `${GH_API}${repoPath(env)}/contents/data/records?ref=${encodeURIComponent(env.GITHUB_BRANCH || "main")}`;
  const res = await fetch(url, {headers: ghHeaders(env)});
  if (res.status === 404) return [];
  if (!res.ok) throw new Error(`GitHub 读取失败：${res.status}`);
  const files = await res.json();
  if (!Array.isArray(files)) return [];
  const jsonFiles = files.filter(f => f.type === "file" && f.name.endsWith(".json")).slice(0, 500);
  const out = [];
  // Keep concurrency modest to avoid bursts against the GitHub API.
  for (let i = 0; i < jsonFiles.length; i += 8) {
    const batch = await Promise.all(jsonFiles.slice(i, i + 8).map(async f => {
      const r = await fetch(f.download_url, {headers: {"User-Agent":"anonymous-ban-stats-worker"}});
      if (!r.ok) return null;
      try { return await r.json(); } catch { return null; }
    }));
    out.push(...batch.filter(Boolean));
  }
  return out.sort((a,b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

async function saveRecord(record, env) {
  const id = crypto.randomUUID();
  const path = `data/records/${id}.json`;
  const content = btoa(unescape(encodeURIComponent(JSON.stringify(record, null, 2) + "\n")));
  const url = `${GH_API}${repoPath(env)}/contents/${path}`;
  const res = await fetch(url, {
    method: "PUT",
    headers: {...ghHeaders(env), "Content-Type":"application/json"},
    body: JSON.stringify({
      message: `Add anonymous ban record ${id}`,
      content,
      branch: env.GITHUB_BRANCH || "main"
    })
  });
  if (!res.ok) {
    const detail = await res.text();
    throw new Error(`GitHub 写入失败：${res.status} ${detail.slice(0,250)}`);
  }
  return id;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const headers = corsHeaders(origin, env);
    if (request.method === "OPTIONS") return new Response(null, {status:204, headers});
    if (origin && origin !== env.ALLOWED_ORIGIN) return json({error:"Origin not allowed"}, 403, origin, env);

    const url = new URL(request.url);
    if (url.pathname === "/api/health" && request.method === "GET") {
      return json({ok:true}, 200, origin, env);
    }
    if (url.pathname === "/api/records" && request.method === "GET") {
      try {
        const records = await listRecords(env);
        return json({records}, 200, origin, env);
      } catch (e) {
        return json({error:e.message}, 502, origin, env);
      }
    }
    if (url.pathname === "/api/records" && request.method === "POST") {
      const length = Number(request.headers.get("Content-Length") || 0);
      if (length > 5000) return json({error:"请求内容过大"}, 413, origin, env);
      let body;
      try { body = await request.json(); } catch { return json({error:"JSON 格式无效"}, 400, origin, env); }

      // Honeypot: silently reject automated form submissions.
      if (body.website) return json({ok:true}, 200, origin, env);
      const record = {
        phoneModel: cleanText(body.phoneModel, 80),
        androidVersion: cleanText(body.androidVersion, 40),
        banDuration: cleanText(body.banDuration, 20),
        banReason: cleanText(body.banReason, 20),
        eventDate: cleanText(body.eventDate, 10),
        createdAt: new Date().toISOString()
      };
      if (!record.phoneModel || !record.androidVersion || !validDate(record.eventDate) ||
          !allowedDurations.has(record.banDuration) || !allowedReasons.has(record.banReason)) {
        return json({error:"请检查必填字段或选项"}, 400, origin, env);
      }
      try {
        const id = await saveRecord(record, env);
        return json({ok:true, id}, 201, origin, env);
      } catch (e) {
        return json({error:e.message}, 502, origin, env);
      }
    }
    return json({error:"Not found"}, 404, origin, env);
  }
};
