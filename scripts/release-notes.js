// Release notes for the canary → main pull request and the GitHub release:
// pending changesets grouped by bump, then the pull requests and commits in the range
import { spawnSync } from "node:child_process";

import { pendingChangesets } from "./changesets.js";

/** @type {[string, string][]} */
const GROUPS = [
  ["major", "Major changes"],
  ["minor", "Minor changes"],
  ["patch", "Patch changes"],
];

/**
 * @typedef {{ number: string, title: string, author: string }} PullRequest
 * @typedef {(repository: string, since: string) => string | undefined} PullsLookup
 */

/** Longest commit list kept in the notes: GitHub caps a pull request body at 65,536 characters */
const MAX_COMMITS = 100;

/**
 * @param {string[]} args Git arguments
 * @returns {string} Its trimmed output, empty when git fails
 */
const git = (args) => {
  const result = spawnSync("git", args, { encoding: "utf-8" });

  return result.status === 0 ? result.stdout.trim() : "";
};

/**
 * Pull requests merged since a date (GitHub search returns at most 1,000), in one paginated `gh` query: a lookup per commit takes
 * an hour and hits the API rate limit on a long range, like a first release
 *
 * @type {PullsLookup}
 * @returns {string | undefined} One `number<TAB>title<TAB>author<TAB>base<TAB>merge commit` line
 *   each, or undefined when the call fails
 */
const githubPulls = (repository, since) => {
  const result = spawnSync(
    "gh",
    [
      "pr",
      "list",
      "--repo",
      repository,
      "--state",
      "merged",
      "--search",
      `merged:>=${since}`,
      "--limit",
      "1000",
      "--json",
      "number,title,author,baseRefName,mergeCommit",
      "--jq",
      ".[] | [.number, .title, .author.login, .baseRefName, .mergeCommit.oid] | @tsv",
    ],
    { encoding: "utf-8" },
  );

  return result.status === 0 ? result.stdout : undefined;
};

/**
 * Pull requests merged by a commit of the range, release pull requests (into main) excluded
 *
 * @param {{ from: string, to: string, repository: string | undefined, pulls: PullsLookup }} options The
 *   range, the GitHub `owner/name`, and the pull requests lookup
 * @returns {PullRequest[]} The pull requests, sorted by number
 */
const pullRequests = ({ from, to, repository, pulls }) => {
  const since = git(["log", "-1", "--format=%cI", from]);

  if (repository === undefined || repository === "" || since === "") {
    return [];
  }

  const range = new Set(git(["rev-list", `${from}..${to}`]).split("\n"));
  const output = pulls(repository, since) ?? "";
  /** @type {Map<string, PullRequest>} */
  const seen = new Map();

  for (const line of output.split("\n").filter((entry) => entry !== "")) {
    const [number = "", title = "", author = "", baseRef = "", mergeCommit = ""] = line.split("\t");

    if (baseRef !== "main" && range.has(mergeCommit)) {
      seen.set(number, { author, number, title });
    }
  }

  return [...seen.values()].toSorted((a, b) => Number(a.number) - Number(b.number));
};

/**
 * @returns {string[]} The pending changesets, grouped by bump
 */
const changesetLines = () => {
  const changesets = pendingChangesets();
  const lines = [];

  for (const [type, title] of GROUPS) {
    const entries = changesets.filter(({ releases }) =>
      releases.some((release) => release.type === type),
    );

    if (entries.length > 0) {
      lines.push(`### ${title}`, "");

      for (const { summary } of entries) {
        const [first, ...rest] = summary.split("\n");

        lines.push(`- ${first}`, ...rest.map((line) => (line.trim() === "" ? "" : `  ${line}`)));
      }

      lines.push("");
    }
  }

  if (changesets.length === 0) {
    lines.push("_No pending changeset._", "");
  }

  return lines;
};

/**
 * @param {{ from: string, to: string, repository?: string, pulls?: PullsLookup }} options The
 *   range, the GitHub `owner/name`, and the pull requests lookup (the GitHub API through `gh`)
 * @returns {string} The Markdown release notes
 */
export const releaseNotes = ({ from, to, repository, pulls = githubPulls }) => {
  const lines = ["## Release notes", "", ...changesetLines()];

  const log = git(["log", "--no-merges", "--format=%H%x09%h%x09%s%x09%an", `${from}..${to}`]);
  const commits = log === "" ? [] : log.split("\n").map((line) => line.split("\t"));

  const prs = pullRequests({ from, pulls, repository, to });

  if (prs.length > 0) {
    lines.push("### Pull requests", "");

    for (const { number, title, author } of prs) {
      lines.push(`- #${number} ${title} (${author})`);
    }

    lines.push("");
  }

  lines.push("### Commits", "");

  if (commits.length === 0) {
    lines.push("_No commit._");
  }

  for (const [, short = "", subject = "", author = ""] of commits.slice(0, MAX_COMMITS)) {
    lines.push(`- \`${short}\` ${subject} (${author})`);
  }

  if (commits.length > MAX_COMMITS) {
    lines.push(`- _…and ${commits.length - MAX_COMMITS} earlier commits._`);
  }

  lines.push("");

  return lines.join("\n");
};
