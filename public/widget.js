(function () {
  var script = document.currentScript;
  if (!script) return;
  var slug = script.getAttribute("data-workspace");
  if (!slug) return;
  var origin = new URL(script.src).origin;
  if (document.getElementById("open-crm-widget")) return;

  var button = document.createElement("button");
  button.id = "open-crm-widget";
  button.type = "button";
  button.setAttribute("aria-label", "Open chat");
  button.textContent = "Chat";
  button.style.cssText =
    "position:fixed;right:20px;bottom:20px;z-index:2147483000;border:0;border-radius:999px;background:#e11d2e;color:#fff;font:600 14px/1 sans-serif;padding:14px 18px;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.25)";

  var frame = document.createElement("iframe");
  frame.title = "Website chat";
  frame.src = origin + "/chat/" + encodeURIComponent(slug);
  frame.style.cssText =
    "display:none;position:fixed;right:20px;bottom:76px;z-index:2147483000;width:min(380px,calc(100vw - 24px));height:min(560px,calc(100vh - 110px));border:0;border-radius:16px;box-shadow:0 16px 40px rgba(0,0,0,.28);background:#fff";

  button.addEventListener("click", function () {
    var open = frame.style.display !== "none";
    frame.style.display = open ? "none" : "block";
    button.textContent = open ? "Chat" : "Close";
  });

  document.body.appendChild(frame);
  document.body.appendChild(button);
})();
