import { readFile, writeFile, mkdir } from "node:fs/promises";

const apiBase = "https://api.cfwidget.com";
const profileUrl = "https://www.curseforge.com/members/_kevinzin_tuga_/projects";
const authorUrl = apiBase + "/author/search/_Kevinzin_tuga_";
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
    // Fetch both public projects first so the author lookup can include them.
    const [autoLoot, tdah] = await Promise.all([
      json(autoLootUrl),
      json(tdahUrl)
    ]);
    const author = await json(authorUrl);

    const autolootDownloads = readTotal(autoLoot, "AutoLoot Selector");
    const tdahDownloads = readTotal(tdah, "TDAH Helper");
    const downloads = autolootDownloads + tdahDownloads;

    const authorProjects = Array.isArray(author.projects) ? author.projects : null;
    const projectIds = new Set(
      (authorProjects ?? [])
        .map(project => Number(project?.id))
        .filter(Number.isSafeInteger)
    );
    const knownProjectIds = [Number(autoLoot.id), Number(tdah.id)]
      .filter(Number.isSafeInteger);
    const projects = authorProjects
      ? authorProjects.length
      : previous.projects;

    if (
      !Number.isSafeInteger(downloads) ||
      !Number.isSafeInteger(projects) ||
      projects < 2 ||
      knownProjectIds.some(id => !projectIds.has(id))
    ) {
      throw new Error("CFWidget author data did not include both published projects.");
    }

    // CFWidget's public author endpoint does not expose follower totals.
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
    const history = Array.isArray(previous.history) ? previous.history : [];
    const last = history.at(-1);

    if (
      !last ||
      last.downloads !== downloads ||
      last.followers !== followers ||
      last.projects !== projects
    ) {
      history.push(snapshot);
    }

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
    // GitHub Actions runners are blocked by CurseForge's public site (HTTP 403).
    // If CFWidget is temporarily unavailable too, preserve the last verified snapshot
    // instead of replacing it with zeros or failing the whole workflow.
    if (
      Number.isSafeInteger(previous.downloads) &&
      Number.isSafeInteger(previous.projects) &&
      Number.isSafeInteger(previous.autolootDownloads) &&
      Number.isSafeInteger(previous.tdahDownloads)
    ) {
      console.warn("Could not refresh CurseForge counters:", error.message);
      console.warn("Keeping the last verified counters; no data was overwritten.");
      return;
    }
    throw error;
  }
}

await main();
