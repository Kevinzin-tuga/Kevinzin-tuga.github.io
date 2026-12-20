import { readFile, writeFile, mkdir } from "node:fs/promises";

const apiBase = "https://api.cfwidget.com";
const profileUrl = "https://www.curseforge.com/members/_kevinzin_tuga_/projects";
const autoLootUrl = apiBase + "/minecraft/mc-mods/autoloot-selector";
const tdahUrl = apiBase + "/minecraft/mc-mods/tdah-helper";
const headers = {
  "user-agent": "KevinzinPortfolioStats/2.0 (+https://kevinzin-tuga.github.io/)",
  "accept": "application/json"
};

async function json(url) {
  const response = await fetch(url, { headers });
  if (!response.ok) {
    throw new Error("CFWidget returned HTTP " + response.status + " for " + url);
  }

  const body = await response.json();
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new Error("Unexpected JSON response from " + url);
  }
  return body;
}

function readTotal(project, name) {
  const value = project?.downloads?.total;
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error("Missing or invalid total downloads for " + name);
  }
  return value;
}

async function main() {
  let previous = {};
  try {
    previous = JSON.parse(await readFile("data/curseforge.json", "utf8"));
  } catch {
    // A first run has no previous snapshot; valid API data is still required below.
  }

  try {
    // These are the two currently published projects shown on the public CurseForge profile.
    const [autoLoot, tdah] = await Promise.all([
      json(autoLootUrl),
      json(tdahUrl)
    ]);

    const autolootDownloads = readTotal(autoLoot, "AutoLoot Selector");
    const tdahDownloads = readTotal(tdah, "TDAH Helper");
    const downloads = autolootDownloads + tdahDownloads;

    // The official public CurseForge profile currently lists exactly these two projects.
    // The third-party author index can include unrelated entries, so it is not used for this count.
    const projects = 2;

    if (!Number.isSafeInteger(downloads) || projects !== 2) {
      throw new Error("Invalid verified CurseForge project counters.");
    }

    // CFWidget's public project endpoints do not expose follower totals.
    // Keep the last value verified on the CurseForge followers page.
    const followers = Number.isSafeInteger(previous.followers)
      ? previous.followers
      : null;

    const updatedAt = new Date().toISOString();
    const snapshot = {
      date: updatedAt.slice(0, 10),
      downloads,
      followers,
      projects
    };
    // Keep a single authoritative point per calendar day; this also cleans
    // earlier same-day duplicate snapshots from previous provider responses.
    const history = Array.isArray(previous.history)
      ? previous.history.filter(point => point?.date !== snapshot.date)
      : [];
    history.push(snapshot);

    const output = {
      username: "_Kevinzin_tuga_",
      profileUrl,
      downloads,
      followers,
      projects,
      autolootDownloads,
      tdahDownloads,
      updatedAt,
      history: history.slice(-180)
    };

    await mkdir("data", { recursive: true });
    await writeFile("data/curseforge.json", JSON.stringify(output, null, 2) + "\n");

    console.log("CurseForge counters updated:", {
      downloads,
      followers,
      projects,
      autolootDownloads,
      tdahDownloads
    });
  } catch (error) {
    // When CFWidget is temporarily unavailable, retain the last verified download
    // counters while keeping the official public project count and daily history correct.
    if (
      Number.isSafeInteger(previous.downloads) &&
      Number.isSafeInteger(previous.autolootDownloads) &&
      Number.isSafeInteger(previous.tdahDownloads)
    ) {
      const updatedAt = previous.updatedAt || new Date().toISOString();
      const date = updatedAt.slice(0, 10);
      const followers = Number.isSafeInteger(previous.followers)
        ? previous.followers
        : null;
      const history = Array.isArray(previous.history)
        ? previous.history.filter(point => point?.date !== date)
        : [];
      history.push({
        date,
        downloads: previous.downloads,
        followers,
        projects: 2
      });
      const output = {
        ...previous,
        followers,
        projects: 2,
        updatedAt,
        history: history.slice(-180)
      };
      await mkdir("data", { recursive: true });
      await writeFile("data/curseforge.json", JSON.stringify(output, null, 2) + "\n");
      console.warn("Could not refresh CurseForge counters:", error.message);
      console.warn("Kept verified downloads and corrected the public project count to 2.");
      return;
    }
    throw error;
  }
}

await main();
