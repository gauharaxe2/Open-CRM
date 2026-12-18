/** Full page load so a new session cookie is visible to the server layout. */
export function go(path: string) {
  window.location.assign(path);
}

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(url, { ...init, headers });
  if (response.status === 401 && typeof window !== "undefined" && !url.startsWith("/api/auth/login")) {
    go("/login");
  }
  const text = await response.text();
  let data: { error?: string } = {};
  if (text) {
    try {
      data = JSON.parse(text) as { error?: string };
    } catch {
      throw new Error("Unexpected response");
    }
  }
  if (!response.ok) throw new Error(data.error || "Request failed");
  return data as T;
}

export async function downloadCsv(url: string) {
  const response = await fetch(url);
  if (response.status === 401) {
    go("/login");
    return;
  }
  if (!response.ok) {
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error || "Export failed");
  }
  const blob = await response.blob();
  const match = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") || "");
  const anchor = document.createElement("a");
  const href = URL.createObjectURL(blob);
  anchor.href = href;
  anchor.download = match?.[1] || "contacts.csv";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(href);
}
