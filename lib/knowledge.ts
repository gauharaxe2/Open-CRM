import { HttpError } from "./errors";

const BLOCKED_HOSTS = new Set(["localhost", "127.0.0.1", "0.0.0.0", "::1"]);

function isPrivateHost(hostname: string) {
  const host = hostname.toLowerCase();
  if (BLOCKED_HOSTS.has(host) || host.endsWith(".local") || host.endsWith(".internal")) return true;
  if (/^10\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) || /^169\.254\./.test(host)) {
    return true;
  }
  return false;
}

export function extractTextFromHtml(html: string) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 20000);
}

export async function fetchWebsiteText(rawUrl: string) {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new HttpError(400, "Enter a valid website URL");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new HttpError(400, "Website URLs must start with http or https");
  }
  if (isPrivateHost(parsed.hostname)) {
    throw new HttpError(400, "That website address cannot be fetched");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(parsed.toString(), {
      signal: controller.signal,
      redirect: "follow",
      headers: { "User-Agent": "AI CRM SPACE Knowledge Fetcher" },
    });
    if (!response.ok) throw new HttpError(400, `The website returned ${response.status}`);
    const contentType = response.headers.get("content-type") || "";
    const raw = await response.text();
    const text = contentType.includes("html") ? extractTextFromHtml(raw) : raw.replace(/\s+/g, " ").trim().slice(0, 20000);
    if (text.length < 20) throw new HttpError(400, "Could not extract enough text from that page");
    return { url: parsed.toString(), text, title: parsed.hostname };
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, "Could not fetch that website");
  } finally {
    clearTimeout(timer);
  }
}
