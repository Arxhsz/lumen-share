// Fetches the encrypted pieces of one clip and decrypts them here in the browser.
// The key is in the part of the address after #, which is never sent anywhere.
"use strict";
// The page lives at <account>.github.io, and the clips in that account's lumen-share.
const owner = /^([a-z0-9-]+)\.github\.io$/i.exec(location.hostname);
const HOME = `https://raw.githubusercontent.com/${owner ? owner[1] : "Arxhsz"}/lumen-share/`;
const status = document.getElementById("status");

function fail(message) {
  status.textContent = message;
  status.hidden = false;
}

async function show() {
  document.getElementById("view").replaceChildren();
  const found = /^#(\d{9,11})\.([0-9a-f]{32})\.(\d{1,2})\.([A-Za-z0-9_-]{43})$/.exec(location.hash);
  if (!found) return fail("This page shows clips shared with Lumen. Open a full share link to see one.");
  const [, expiresText, name, countText, keyText] = found;
  const expires = Number(expiresText), count = Number(countText);
  if (count < 2 || count > 40) return fail("This link is not valid.");
  if (Date.now() / 1000 >= expires) return fail("This link has expired.");
  if (!window.crypto || !crypto.subtle) return fail("This browser cannot open encrypted clips.");

  const raw = Uint8Array.from(atob(keyText.replace(/-/g, "+").replace(/_/g, "/") + "="), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
  const pieces = [];
  for (let index = 0; index < count; index++) {
    status.textContent = count > 2 && index > 0 ? `Loading ${index} of ${count - 1}...` : "Loading...";
    const reply = await fetch(`${HOME}s-${expires}-${name}/${index}`, { cache: "no-store", credentials: "omit" });
    if (!reply.ok) return fail("This clip is no longer shared.");
    // Each piece is tied to its number and the total, so none can be swapped or left out.
    const nonce = new Uint8Array(12), extra = new Uint8Array(8);
    new DataView(nonce.buffer).setUint32(8, index);
    new DataView(extra.buffer).setUint32(0, index);
    new DataView(extra.buffer).setUint32(4, count);
    pieces.push(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce, additionalData: extra }, key, await reply.arrayBuffer()));
  }

  const about = new DataView(pieces.shift());
  const video = about.getUint8(0) === 1;
  if (Number(about.getBigUint64(1)) !== expires) return fail("This link is not valid.");
  const address = URL.createObjectURL(new Blob(pieces, { type: video ? "video/mp4" : "image/png" }));
  const element = document.createElement(video ? "video" : "img");
  if (video) { element.controls = true; element.autoplay = true; element.muted = false; element.playsInline = true; }
  element.alt = "Shared screenshot";
  element.src = address;
  document.getElementById("view").append(element);
  status.hidden = true;

  const note = document.getElementById("about");
  note.textContent = `This link works until ${new Date(expires * 1000).toLocaleString()}.`;
  note.hidden = false;
  const save = document.getElementById("save");
  save.href = address;
  const two = (n) => String(n).padStart(2, "0");
  const now = new Date();
  const when = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}.${two(now.getMinutes())}`;
  save.download = video ? `Lumen clip ${when}.mp4` : `Lumen screenshot ${when}.png`;
  save.hidden = false;

  // Stop showing it the moment it runs out, even if the page was left open.
  setTimeout(() => { element.remove(); save.hidden = true; note.hidden = true; URL.revokeObjectURL(address); fail("This link has expired."); },
    Math.min(expires * 1000 - Date.now(), 2 ** 31 - 1));
}

addEventListener("hashchange", () => location.reload());
show().catch(() => fail("Could not open this clip. The link may be incomplete."));
