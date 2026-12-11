// Storybook Splitter: all the extension's work, served by book.pomoshnik.ai.
// The extension (4.0 and newer) is only a shell: it runs these functions in the Telegram and Gemini tabs as they are sent
// from here, so a fix needs only a new version of the site. Extensions 3.0 and older keep their own copy and ignore this file.
(() => {
const SB = window.SB = window.SB || {};
SB.ver = "13.6";
const TG = "https://web.telegram.org/a/", TG_FIND = "https://web.telegram.org/*", BOT = "@aethergeminibot";
const GEMINI = "^https://gemini\\.google\\.com/";
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------- functions that run inside the Telegram / Gemini tab (each one is self-contained) ---------- */
async function tgSend(img, text, autoSend, chat){
  const wait = async (fn, ms) => { for(let t = 0; t < ms; t += 250){ const v = fn(); if(v) return v; await new Promise(r => setTimeout(r, 250)); } return null; };
  if(!await wait(() => document.querySelector("#LeftColumn"), 30000)) return {status: "login"};
  const title = () => ((document.querySelector(".MiddleHeader .fullName, .ChatInfo .fullName") || {}).textContent || "").trim();
  const norm = s => (s || "").trim().replace(/^@/, "").toLowerCase();
  if(chat){
    // the bot opens only by its @username (tg://resolve) and the chat id is checked: nothing is ever written to another chat
    const BOT_ID = "#7174781044", want = norm(chat);
    const isBot = () => location.hash === BOT_ID && document.querySelector("#editable-message-text") && title();
    const fresh = Date.now() - (+sessionStorage.sbBotTry || 0) < 60000;
    if(!await wait(isBot, fresh ? 20000 : 1000)){
      if(fresh){ sessionStorage.removeItem("sbBotTry"); return {status: "nochat"}; }
      sessionStorage.sbBotTry = Date.now();
      const q = new URLSearchParams(location.search); q.set("sb", Date.now());
      setTimeout(() => location.replace(location.origin + location.pathname + "?" + q + "#?tgaddr=" + encodeURIComponent("tg://resolve?domain=" + want)), 200);
      return {status: "reload"};
    }
    sessionStorage.removeItem("sbBotTry");
    if(/[?&]sb=/.test(location.search)){ const q = new URLSearchParams(location.search); q.delete("sb"); history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash); }
  }
  const box = await wait(() => document.querySelector("#editable-message-text"), 4000);
  if(!box) return {status: "nochat"};
  window.__sbBotHash = location.hash;
  const before = Math.max(0, ...[...document.querySelectorAll(".Message[data-message-id]")].map(m => +m.dataset.messageId || 0));
  // Telegram takes at most 1024 characters under a picture; a longer text would go out as a separate message
  if(img && (text || "").length > 1024) return {status: "toolong"};
  if(img){
    const dt = new DataTransfer();
    (Array.isArray(img) ? img : [img]).forEach((one, n) => {
      const [head, b64] = one.split(","); const bin = atob(b64); const arr = new Uint8Array(bin.length); for(let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      const blob = new Blob([arr], {type: (head.match(/:(.*?);/) || [, "image/png"])[1]});
      dt.items.add(new File([blob], "scene" + (n + 1) + "." + (blob.type.split("/")[1] || "png"), {type: blob.type}));
    });
    await new Promise(r => setTimeout(r, 800));
    let cap = null;
    for(let k = 0; k < 3 && !cap; k++){
      const b2 = document.querySelector("#editable-message-text") || box;
      b2.focus();
      b2.dispatchEvent(new ClipboardEvent("paste", {clipboardData: dt, bubbles: true, cancelable: true}));
      // a big picture can take several seconds to open: wait before pasting again, or it becomes an album of two
      cap = await wait(() => document.querySelector("#editable-message-text-modal"), k ? 4000 : 10000);
    }
    if(!cap) return {status: "err"};
    // put the caption in and check it is really there: a caption that silently failed would send the picture without the command
    const chead = (text || "").trim().slice(0, 24);
    const capHas = () => { const c = document.querySelector("#editable-message-text-modal"); return !chead || (c && (c.innerText || "").includes(chead)); };
    for(let k = 0; k < 5 && !capHas(); k++){
      const c = document.querySelector("#editable-message-text-modal") || cap;
      c.dispatchEvent(new MouseEvent("mousedown", {bubbles: true})); c.click(); c.focus();
      const sel = window.getSelection(); sel.selectAllChildren(c); sel.collapseToEnd();
      if(k < 3) document.execCommand("insertText", false, text);
      else{
        // fallback: a paste of plain text into the caption field
        const d2 = new DataTransfer(); d2.setData("text/plain", text);
        c.dispatchEvent(new ClipboardEvent("paste", {clipboardData: d2, bubbles: true, cancelable: true}));
      }
      await new Promise(r => setTimeout(r, 500));
    }
    if(!capHas()){
      // never send a bare picture: close the window and report the failure
      document.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", code: "Escape", keyCode: 27, bubbles: true}));
      return {status: "err"};
    }
    if(autoSend){
      // press Send until the picture window closes: click first, then Enter in the caption
      for(let k = 0; k < 6 && document.querySelector("#editable-message-text-modal"); k++){
        await new Promise(r => setTimeout(r, 1200));
        const s = document.querySelector(".Modal button.primary");
        if(k % 2 === 0 && s){ s.dispatchEvent(new MouseEvent("mousedown", {bubbles: true})); s.click(); }
        else{ const c2 = document.querySelector("#editable-message-text-modal"); if(c2){ c2.focus(); ["keydown","keypress","keyup"].forEach(t => c2.dispatchEvent(new KeyboardEvent(t, {key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true}))); } }
      }
      if(document.querySelector("#editable-message-text-modal")) return {status: "inserted", title: title(), before};
    }
  }else{
    // the search field can keep the focus after the chat opens: take it away, put the caret into the message field and check the text landed there
    const si = document.querySelector("#telegram-search-input"); if(si && document.activeElement === si) si.blur();
    const head = text.trim().slice(0, 24);
    const has = () => { const b = document.querySelector("#editable-message-text"); return b && (b.innerText || "").includes(head); };
    for(let k = 0; k < 4 && !has(); k++){
      const b = document.querySelector("#editable-message-text") || box;
      b.dispatchEvent(new MouseEvent("mousedown", {bubbles: true})); b.click(); b.focus();
      const sel = window.getSelection(); sel.selectAllChildren(b); sel.collapseToEnd();
      if(document.activeElement === b) document.execCommand("insertText", false, text);
      await new Promise(r => setTimeout(r, 400));
    }
    if(!has()){ if(si && si.value){ Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(si, ""); si.dispatchEvent(new Event("input", {bubbles: true})); } return {status: "err"}; }
    if(autoSend){
      // send and make sure our message really appeared in the chat
      const mine = () => [...document.querySelectorAll(".Message.own[data-message-id]")].some(m => +m.dataset.messageId > before && ((m.querySelector(".text-content") || {}).innerText || "").includes(head));
      for(let k = 0; k < 6 && !mine(); k++){
        const s = document.querySelector(".Composer button.send, button.send"); if(s){ s.dispatchEvent(new MouseEvent("mousedown", {bubbles: true})); s.click(); }
        for(let t = 0; t < 2000 && !mine(); t += 250) await new Promise(r => setTimeout(r, 250));
        if(mine() || !has()) break;
      }
      if(!mine()) return {status: "err"};
    }
  }
  return {status: autoSend ? "sent" : "inserted", title: title(), before};
}
async function gridPoll(after, last, again){
  const sleep2 = ms => new Promise(r => setTimeout(r, ms));
  const ms = [...document.querySelectorAll(".Message[data-message-id]")].filter(m => +m.dataset.messageId > after && !m.classList.contains("own"));
  const media = ms.filter(m => m.querySelector(".File, .media-inner, img.full-media"));
  // last = true: the newest picture from the bot (an answer that is already in the chat), otherwise the first one after our message
  const mm = last ? media[media.length - 1] : media[0];
  if(!mm){
    for(const m of ms){ const t = ((m.querySelector(".text-content") || {}).innerText || "");
      if(/перегружен|overload|не удалось|failed|недостаточно|лимит|неверн|не поддерживается|неизвестн|нельзя|error|ошибк|слишком много|попробуйте позже|в очереди уже|too many|try again later/i.test(t)) return {status: "busy", text: t.slice(0, 300)}; }
    return {status: "wait"};
  }
  const viewer = () => document.querySelector("#MediaViewer, .MediaViewer");
  // a picture sent as a file (--nocompress) gets its thumbnail only once the message is on screen; a click on the thumbnail opens the viewer
  mm.scrollIntoView({block: "center"});
  // for a file the viewer opens from the eye icon on its thumbnail; a photo opens from the photo itself
  const fileEl = mm.querySelector(".File");
  // only the eye icon opens the viewer; the arrow icon on a file without a preview saves it to the computer, so it is never clicked
  const pick = () => fileEl ? mm.querySelector(".File .icon-eye") : mm.querySelector(".media-inner, img.full-media");
  for(let t = 0; t < 4000 && !pick(); t += 250) await sleep2(250);
  await sleep2(400);
  // a file of this message was already tried once: never clicked again
  const tried = (() => { try{ return JSON.parse(sessionStorage.sbFileTried || "[]"); }catch(e){ return []; } })();
  if(fileEl && !pick() && !again && tried.includes(+mm.dataset.messageId)) return {status: "nofile", again: true};
  if(fileEl && !pick()){
    try{ sessionStorage.sbFileTried = JSON.stringify(tried.concat(+mm.dataset.messageId).slice(-50)); }catch(e){}
    const fname = ((fileEl.querySelector(".file-title") || {}).textContent || "").trim();
    // a big picture sent as a file has no preview: a click on it saves the file to the computer, again with every click.
    // Telegram hands the finished file to the browser through a link: the file is taken from that link here, once, and nothing lands in Downloads
    const href = await new Promise(ok => {
      const P = HTMLAnchorElement.prototype, hadC = Object.prototype.hasOwnProperty.call(P, "click"), hadD = Object.prototype.hasOwnProperty.call(P, "dispatchEvent");
      const oc = P.click, od = P.dispatchEvent; let done = false, late = false;
      const restore = () => { if(hadC) P.click = oc; else delete P.click; if(hadD) P.dispatchEvent = od; else delete P.dispatchEvent; };
      // after the wait the catch stays on for 10 more minutes for this file's own save link only: a late download is swallowed, not saved
      const fin = v => { if(done) return; done = true; if(v){ restore(); } else { late = true; setTimeout(restore, 600000); } ok(v); };
      // any save link (a blob or Telegram's own address) is caught: the click never reaches the browser's download
      const take = a => { if(!(a && a.hasAttribute && a.hasAttribute("download"))) return false; if(late){ if(!fname || a.getAttribute("download") === fname){ return true; } return false; } fin(a.href || ""); return true; };
      P.click = function(){ if(take(this)) return; return oc.apply(this, arguments); };
      P.dispatchEvent = function(e){ if(e && e.type === "click" && take(this)) return true; return od.apply(this, arguments); };
      fileEl.scrollIntoView({block: "center"});
      const t = fileEl.querySelector(".action-icon") || fileEl.querySelector(".file-icon-container") || fileEl;
      t.dispatchEvent(new MouseEvent("mousedown", {bubbles: true})); t.click();
      setTimeout(() => fin(""), 120000);
    });
    if(!href) return {status: "nofile"};
    try{
      const b = await (await fetch(href)).blob();
      if(!/^image\//.test(b.type) && !/\.(png|jpe?g|webp)$/i.test(fname)) return {status: "nofile"};
      const im = await createImageBitmap(b);
      const img = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); });
      return {status: "done", img, w: im.width, h: im.height, id: +mm.dataset.messageId, file: true};
    }catch(e){ return {status: "nofile"}; }
  }
  // one click at most on a file: a second one would only save it to the computer again
  for(let k = 0; k < (fileEl ? 1 : 3) && !viewer(); k++){
    const target = pick();
    if(!target) break;
    target.scrollIntoView({block: "center"});
    target.dispatchEvent(new MouseEvent("mousedown", {bubbles: true})); target.click();
    for(let t = 0; t < 3000 && !viewer(); t += 250) await sleep2(250);
  }
  if(!viewer()) return {status: "noview"};
  let best = null, lastW = 0;
  for(let t = 0; t < 60000; t += 500){
    const v = viewer();
    if(v){ const im = [...v.querySelectorAll("img")].filter(i => i.src.startsWith("blob:")).sort((a, b) => b.naturalWidth - a.naturalWidth)[0];
      if(im && im.naturalWidth > 1000){ if(im.naturalWidth === lastW){ best = im; break; } lastW = im.naturalWidth; } }
    await sleep2(500);
  }
  if(!best){ const v = viewer(); if(v) best = [...v.querySelectorAll("img")].filter(i => i.src.startsWith("blob:")).sort((a, b) => b.naturalWidth - a.naturalWidth)[0]; }
  let img = "";
  if(best){ const b = await (await fetch(best.src)).blob();
    img = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); }); }
  // close only the viewer: Escape with no viewer open would close the chat itself
  if(viewer()) document.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", code: "Escape", keyCode: 27, bubbles: true}));
  // the viewer opened but showed no picture: said once, not clicked again every 15 s
  return img ? {status: "done", img, w: best.naturalWidth, h: best.naturalHeight, id: +mm.dataset.messageId} : {status: "noview"};
}
async function gridPeek(after){
  // the chat may have been left scrolled up (a scan of older videos): then the answer is below the screen and would never be seen
  const down = () => [...document.querySelectorAll("button[aria-label]")].find(b => /go to bottom|вниз/i.test(b.getAttribute("aria-label")) && b.parentElement && getComputedStyle(b.parentElement).opacity !== "0");
  for(let k = 0; k < 8 && down(); k++){ const b = down(); ["mousedown", "mouseup", "click"].forEach(t => b.dispatchEvent(new MouseEvent(t, {bubbles: true, cancelable: true, button: 0}))); await new Promise(r => setTimeout(r, 600)); }
  const ms = [...document.querySelectorAll(".Message[data-message-id]")].filter(m => +m.dataset.messageId > after && !m.classList.contains("own"));
  if(ms.find(m => m.querySelector(".File, .media-inner, img.full-media"))) return {status: "ready"};
  for(const m of ms){ const t = ((m.querySelector(".text-content") || {}).innerText || "");
    if(/перегружен|overload|не удалось|failed|недостаточно|лимит|неверн|не поддерживается|неизвестн|нельзя|error|ошибк|слишком много|попробуйте позже|в очереди уже|too many|try again later/i.test(t)) return {status: "busy", text: t.slice(0, 300)}; }
  return {status: "wait"};
}
async function tgOpen(chat){
  const wait = async (fn, ms) => { for(let t = 0; t < ms; t += 250){ const v = fn(); if(v) return v; await new Promise(r => setTimeout(r, 250)); } return null; };
  if(!await wait(() => document.querySelector("#LeftColumn"), 30000)) return {status: "login"};
  const title = () => ((document.querySelector(".MiddleHeader .fullName, .ChatInfo .fullName") || {}).textContent || "").trim();
  const norm = s => (s || "").trim().replace(/^@/, "").toLowerCase();
  if(chat){
    // the bot opens only by its @username (tg://resolve) and the chat id is checked: nothing is ever written to another chat
    const BOT_ID = "#7174781044", want = norm(chat);
    const isBot = () => location.hash === BOT_ID && document.querySelector("#editable-message-text") && title();
    const fresh = Date.now() - (+sessionStorage.sbBotTry || 0) < 60000;
    if(!await wait(isBot, fresh ? 20000 : 1000)){
      if(fresh){ sessionStorage.removeItem("sbBotTry"); return {status: "nochat"}; }
      sessionStorage.sbBotTry = Date.now();
      const q = new URLSearchParams(location.search); q.set("sb", Date.now());
      setTimeout(() => location.replace(location.origin + location.pathname + "?" + q + "#?tgaddr=" + encodeURIComponent("tg://resolve?domain=" + want)), 200);
      return {status: "reload"};
    }
    sessionStorage.removeItem("sbBotTry");
    if(/[?&]sb=/.test(location.search)){ const q = new URLSearchParams(location.search); q.delete("sb"); history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash); }
  }
  window.__sbBotHash = location.hash;
  return {status: "ok", title: title()};
}
async function tgFeed(n, shown){
  // the latest messages are at the bottom: get there first (an earlier scan may have left the chat scrolled up)
  const list = document.querySelector(".MessageList");
  // Telegram shows "Go to bottom" while older messages are on screen (a scan may have left them there): then it is pressed and the newest are waited for;
  // already at the newest messages: no sleeping at all (a background tab's timers can be slowed to once a minute)
  const atEnd = () => !list || list.scrollHeight - list.scrollTop - list.clientHeight < 8;
  const down = () => [...document.querySelectorAll("button[aria-label]")].find(b => /go to bottom|вниз/i.test(b.getAttribute("aria-label")) && b.parentElement && getComputedStyle(b.parentElement).opacity !== "0");
  const press = b => ["mousedown", "mouseup", "click"].forEach(t => b.dispatchEvent(new MouseEvent(t, {bubbles: true, cancelable: true, button: 0})));
  // in a tab that is not on screen Telegram draws nothing new: the site asks again with the tab shown
  const later = !!down() && document.hidden && !shown;
  for(let k = 0; k < 12 && list && down() && !later; k++){ press(down()); for(let t = 0; t < 8 && down(); t++) await new Promise(r => setTimeout(r, 250)); }
  for(let k = 0; k < 30 && list && !atEnd() && !later; k++){ const h = list.scrollTop; list.scrollTop = list.scrollHeight; if(atEnd() && !down()) break; await new Promise(r => setTimeout(r, 400)); if(Math.abs(list.scrollTop - h) < 5 && !down()) break; }
  return {status: "ok", notLatest: later || !!down(), items: [...document.querySelectorAll(".Message[data-message-id]")].slice(-(n || 25)).map(m => {
    const dur = m.querySelector(".message-media-duration");
    // a document (a picture, video or sound sent as a file): its name and size, e.g. imagen.png, 13.4 MB
    const f = [...m.querySelectorAll(".File")].find(x => !x.closest(".EmbeddedMessage"));
    const ft = s2 => ((f && f.querySelector(s2)) || {}).textContent || "";
    const fname = f ? ft(".file-title").trim() : "", fsize = f ? (ft(".file-subtitle").match(/[\d.,]+\s*[KMG]?B|[\d.,]+\s*[КМГ]?Б/i) || [ft(".file-subtitle").trim()])[0] : "";
    return {id: +m.dataset.messageId, me: m.classList.contains("own"), kind: f ? "file" : dur ? "video" : m.querySelector(".Audio, audio") ? "audio" : [...m.querySelectorAll("img.full-media, .media-inner img")].some(im => !im.closest(".EmbeddedMessage")) ? "photo" : "text",
      name: fname.slice(0, 120), size: fsize.slice(0, 20), dur: dur ? dur.innerText.trim() : "", time: ((m.querySelector(".message-time") || {}).innerText || "").trim().slice(0, 5), quote: ((m.querySelector(".EmbeddedMessage") || {}).innerText || "").slice(0, 80).replace(/\n/g, " "),
      text: ((m.querySelector(".text-content") || {}).innerText || "").replace(/\s*\d\d:\d\d\s*$/, "").slice(0, 700).replace(/\n/g, " "),
      buttons: [...m.querySelectorAll(".InlineButtons button, .inline-button, .Button.bot-button")].map(b => b.innerText.trim()).filter(Boolean).slice(0, 12)};
  })};
}
async function tgMedia(op, after, id, skip){
  const sleep2 = ms => new Promise(r => setTimeout(r, ms));
  const hashOf = im => { try{ const c = document.createElement("canvas"); c.width = 9; c.height = 8; const x = c.getContext("2d"); x.drawImage(im, 0, 0, 9, 8);
    const d = x.getImageData(0, 0, 9, 8).data; let h = ""; for(let y = 0; y < 8; y++) for(let k = 0; k < 8; k++){ const i = (y * 9 + k) * 4, j = i + 4; h += (d[i] + d[i+1] + d[i+2]) > (d[j] + d[j+1] + d[j+2]) ? "1" : "0"; } return h; }catch(e){ return ""; } };
  const bot = () => [...document.querySelectorAll(".Message[data-message-id]")].filter(m => +m.dataset.messageId > (after || 0) && !m.classList.contains("own"));
  const ids = () => [...document.querySelectorAll(".Message[data-message-id]")].map(m => +m.dataset.messageId);
  const list = document.querySelector(".MessageList");
  const reach = async want => { for(let k = 0; k < (want ? 40 : 6) && list; k++){ const v = ids(); if(!v.length || Math.min(...v) <= want) return; list.scrollTop = 0; await sleep2(900); } };
  if(op === "list"){
    // the chat keeps only a window of messages in the page: start at the bottom and go up, collecting as we go
    const seen = new Map();
    const scan = () => { for(const m of bot()){ const id = +m.dataset.messageId; if(seen.has(id)) continue;
      const isVid = !!m.querySelector(".message-media-duration") && !!m.querySelector(".media-inner"), isAud = !!m.querySelector(".Audio, audio");
      if(!isVid && !isAud) continue;
      const th = m.querySelector(".EmbeddedMessage img");
      seen.set(id, {id, kind: isVid ? "video" : "audio", dur: ((m.querySelector(".message-media-duration") || {}).innerText || "").trim(), hash: th && th.complete && th.naturalWidth ? hashOf(th) : "", quote: ((m.querySelector(".EmbeddedMessage") || {}).innerText || "").slice(0, 200)}); } };
    const toBottom = async () => { for(let k = 0; k < 30 && list; k++){ const h = list.scrollTop; list.scrollTop = list.scrollHeight; await sleep2(500); if(Math.abs(list.scrollTop - h) < 5) break; } };
    await toBottom();
    for(let k = 0; k < 30 && list; k++){
      scan(); const v = ids(); if(!v.length || Math.min(...v) <= (after || 0) || (!after && k >= 8)) break;
      list.scrollTop = 0; await sleep2(900);
    }
    const out = [...seen.values()].sort((a, b) => a.id - b.id);
    // which of our messages each video answers: a click on the quote makes Telegram jump to it and mark it "focused"; its full text tells the page
    // newest first: after a jump to the quoted message the next (older) video is usually already on the page
    const find = async id => { const q = () => document.querySelector('.Message[data-message-id="' + id + '"]'); let m = q(); if(m) return m;
      let v = ids(); if(v.length && Math.max(...v) < id) await toBottom();
      for(let k = 0; k < 20 && list && !(m = q()); k++){ v = ids(); if(!v.length || Math.min(...v) < id) break; list.scrollTop = 0; await sleep2(700); }
      return q(); };
    // videos already known to the site are skipped; the others (up to 40) are all resolved
    const known = new Set(skip || []);
    for(const it of out.filter(x => x.kind === "video" && !known.has(x.id)).slice(skip ? -40 : -16).reverse()){
      if(it.kind !== "video") continue;
      try{
        const m = await find(it.id), e = m && m.querySelector(".EmbeddedMessage"); if(!e) continue;
        m.scrollIntoView({block: "center"}); await sleep2(300);
        document.querySelectorAll(".Message.focused").forEach(x => x.classList.remove("focused"));
        e.dispatchEvent(new MouseEvent("mousedown", {bubbles: true})); e.click();
        let f = null; for(let t = 0; t < 2000 && !f; t += 200){ await sleep2(200); f = document.querySelector(".Message.focused[data-message-id]"); }
        if(f && f.dataset.messageId !== String(it.id)){ it.replyTo = +f.dataset.messageId; it.replyText = ((f.querySelector(".text-content") || {}).innerText || "").slice(0, 3000); }
      }catch(_){}
    }
    // the chat is left at its newest messages (the next reading of the chat starts there at once)
    const down = () => [...document.querySelectorAll("button[aria-label]")].find(b => /go to bottom|вниз/i.test(b.getAttribute("aria-label")) && b.parentElement && getComputedStyle(b.parentElement).opacity !== "0");
    for(let k = 0; k < 12 && down(); k++){ const b = down(); ["mousedown", "mouseup", "click"].forEach(t => b.dispatchEvent(new MouseEvent(t, {bubbles: true, cancelable: true, button: 0}))); await sleep2(700); }
    await toBottom();
    return {status: "ok", items: out};
  }
  // the message may be below or above what is on screen now: from the bottom, go up until it is there
  let m = document.querySelector('.Message[data-message-id="' + id + '"]');
  if(!m){ for(let k = 0; k < 30 && list; k++){ const h = list.scrollTop; list.scrollTop = list.scrollHeight; await sleep2(500); if(Math.abs(list.scrollTop - h) < 5) break; }
    for(let k = 0; k < 30 && list; k++){ m = document.querySelector('.Message[data-message-id="' + id + '"]'); if(m) break; const v = ids(); if(!v.length || Math.min(...v) < id) break; list.scrollTop = 0; await sleep2(900); }
    m = document.querySelector('.Message[data-message-id="' + id + '"]'); }
  if(!m) return {status: "gone"};
  // a document (sent as a file): its only button saves it to the computer, so it is not pressed here
  const fl = [...m.querySelectorAll(".File")].find(x => !x.closest(".EmbeddedMessage"));
  if(fl && !m.querySelector(".message-media-duration, .Audio")) return {status: "file", name: ((fl.querySelector(".file-title") || {}).textContent || "").trim(), size: ((fl.querySelector(".file-subtitle") || {}).textContent || "").trim()};
  m.scrollIntoView({block: "center"}); await sleep2(500);
  let src = "";
  if(m.querySelector(".message-media-duration")){
    // the video plays right in the chat: its file address is already there, no need to open the viewer
    // Telegram may redraw the message while it scrolls: look it up again every time
    const cur = () => document.querySelector('.Message[data-message-id="' + id + '"]') || m;
    for(let t = 0; t < 15000 && !src; t += 250){ const mm = cur(); if(t % 3000 === 0 && t) mm.scrollIntoView({block: "center"}); const v = mm.querySelector("video.full-media, video"); if(v && v.src && /progressive|blob:/.test(v.src)) src = v.src; else await sleep2(250); }
    m = cur();
    if(!src){
      const mi = m.querySelector(".media-inner"); if(!mi) return {status: "nofile"};
      mi.dispatchEvent(new MouseEvent("mousedown", {bubbles: true})); mi.click();
      // the viewer keeps an empty video next to the real one: take the one that has a file
      for(let t = 0; t < 10000 && !src; t += 250){ const v = [...document.querySelectorAll("#MediaViewer video, .MediaViewer video")].find(v => v.src); if(v) src = v.src; else await sleep2(250); }
      if(document.querySelector("#MediaViewer, .MediaViewer")) document.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", code: "Escape", keyCode: 27, bubbles: true}));
    }
  }else{
    // Telegram plays audio through an element that is not in the page: catch it when it starts playing
    const P = HTMLMediaElement.prototype, orig = P.play; let el = null;
    P.play = function(){ if(!el && /progressive|blob:/.test(this.currentSrc || this.src || "")) el = this; return orig.apply(this, arguments); };
    try{
      // Telegram's buttons react to a full press, not to a bare click
      const b = m.querySelector(".Audio .toggle-play, .Audio button, .Audio .Button");
      if(b) ["pointerdown", "mousedown", "pointerup", "mouseup", "click"].forEach(t => b.dispatchEvent(new MouseEvent(t, {bubbles: true, cancelable: true, button: 0})));
      for(let t = 0; t < 20000 && !src; t += 250){
        const a = el || [...document.querySelectorAll("audio")].find(a => a.src && /progressive|blob:/.test(a.src));
        if(a){ src = a.currentSrc || a.src; a.pause(); } else await sleep2(250);
      }
    }finally{ P.play = orig; }
  }
  if(!src) return {status: "nofile"};
  // Telegram streams files in pieces; ask for every piece and glue them together
  const parts = []; let pos = 0, total = Infinity, type = "";
  const t0 = Date.now();
  while(pos < total){
    if(Date.now() - t0 > 150000) return {status: "slow"};
    const ac = new AbortController(), to = setTimeout(() => ac.abort(), 40000);
    let r; try{ r = await fetch(src, {headers: {Range: "bytes=" + pos + "-"}, signal: ac.signal}); }catch(e){ clearTimeout(to); return {status: "slow"}; }
    if(r.status === 200){ let b; try{ b = await r.blob(); }catch(e){ return {status: "slow"}; } clearTimeout(to); parts.push(b); type = b.type; break; }
    const cr = r.headers.get("content-range") || ""; const mm = cr.match(/\/(\d+)/); if(mm) total = +mm[1];
    type = r.headers.get("content-type") || type;
    let buf; try{ buf = await r.arrayBuffer(); }catch(e){ return {status: "slow"}; } clearTimeout(to); if(!buf.byteLength) break; parts.push(buf); pos += buf.byteLength;
  }
  const blob = new Blob(parts, {type: type || (m.querySelector(".message-media-duration") ? "video/mp4" : "audio/mpeg")});
  // the chat is left at its newest messages again
  for(let k = 0; k < 12; k++){ const b = [...document.querySelectorAll("button[aria-label]")].find(b => /go to bottom|вниз/i.test(b.getAttribute("aria-label")) && b.parentElement && getComputedStyle(b.parentElement).opacity !== "0"); if(!b) break; ["mousedown", "mouseup", "click"].forEach(t => b.dispatchEvent(new MouseEvent(t, {bubbles: true, cancelable: true, button: 0}))); await sleep2(700); }
  const data = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); });
  return {status: "ok", data, size: blob.size};
}
async function grab(){
  try{
    const base = (location.pathname.match(/^\/u\/\d+/) || [""])[0];
    const at = (window.WIZ_global_data || {}).SNlM0e || "";
    let m = location.pathname.match(/\/share\/([0-9a-f]{8,})/), rpc, arg;
    if(m){ rpc = "ujx1Bf"; arg = [null, m[1]]; }
    else{
      m = location.pathname.match(/\/([0-9a-f]{12,})\/?$/);
      if(!m) return {err: "nobook"};
      rpc = "hNvQHb"; arg = ["c_" + m[1], 10, null, 1, [0], [4], null, 1];
    }
    const body = new URLSearchParams({"f.req": JSON.stringify([[[rpc, JSON.stringify(arg), null, "generic"]]]), at});
    const r = await fetch(base + "/_/BardChatUi/data/batchexecute?rpcids=" + rpc + "&rt=c", {method: "POST", body, headers: {"content-type": "application/x-www-form-urlencoded;charset=UTF-8"}});
    const t = await r.text();
    if(!t.includes("lh3.googleusercontent")) return {err: "nodata"};
    return {raw: t};
  }catch(e){ return {err: "err"}; }
}

/* ---------- Gemini: a new storybook made from the site (text + pictures), then taken back ---------- */
async function gemMake(text, imgs){
  const W = ms => new Promise(r => setTimeout(r, ms));
  const wait = async (fn, ms) => { for(let t = 0; t < ms; t += 250){ const v = fn(); if(v) return v; await W(250); } return null; };
  const ed = await wait(() => document.querySelector("rich-textarea .ql-editor"), 30000);
  if(!ed) return {status: "gem_login"};
  if(/\/storybook\/[0-9a-f]{8,}/.test(location.pathname)) return {status: "gem_busy"};
  ed.focus();
  if(imgs && imgs.length){
    const dt = new DataTransfer();
    imgs.forEach((d, n) => { const [h, b64] = d.split(","); const bin = atob(b64); const a = new Uint8Array(bin.length); for(let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
      const type = (h.match(/:(.*?);/) || [, "image/jpeg"])[1]; dt.items.add(new File([a], "picture" + (n + 1) + "." + (type.split("/")[1] || "jpg"), {type})); });
    ed.dispatchEvent(new ClipboardEvent("paste", {clipboardData: dt, bubbles: true, cancelable: true}));
    // every picture must show up as attached and finish loading before sending
    const ok = await wait(() => document.querySelectorAll("uploader-file-preview").length >= imgs.length && !document.querySelector("uploader-file-preview mat-progress-spinner, uploader-file-preview .loading, uploader-file-preview [role=progressbar]"), 60000);
    if(!ok) return {status: "gem_upload"};
    await W(1500);
  }
  ed.focus(); const sel = getSelection(); sel.selectAllChildren(ed); sel.collapseToEnd();
  document.execCommand("insertText", false, text);
  if(!(ed.innerText || "").includes(text.trim().slice(0, 20))) return {status: "gem_err"};
  await W(600);
  const send = await wait(() => { const b = [...document.querySelectorAll("button[aria-label]")].find(b => /отправить сообщение|send message/i.test(b.getAttribute("aria-label"))); return b && !b.disabled && b.getAttribute("aria-disabled") !== "true" ? b : null; }, 20000);
  if(!send) return {status: "gem_err"};
  send.click();
  // the chat gets its own address once Gemini starts the book
  const url = await wait(() => /\/[0-9a-f]{12,}\/?$/.test(location.pathname) ? location.href.split("?")[0] : null, 60000);
  return url ? {status: "sent", url} : {status: "gem_err"};
}
function gemBusy(){
  const stop = [...document.querySelectorAll("button[aria-label]")].some(b => /остановить|stop response|stop generating/i.test(b.getAttribute("aria-label")));
  return {busy: stop, url: location.href.split("?")[0]};
}
/* ---------- Runway: one GPT Image 2.6 Sunburst picture from the storyboard (credits, not unlimited) ---------- */
async function rwStart(img, prompt){
  const T = 57787605, tok = localStorage.RW_USER_TOKEN;
  if(!tok) return {status: "rw_login"};
  const H = {Authorization: "Bearer " + tok, "X-Runway-Workspace": String(T), "Content-Type": "application/json"};
  const api = async (p, b) => { const r = await fetch("https://api.runwayml.com/v1/" + p, {method: "POST", headers: H, body: JSON.stringify(b)}); const t = await r.text(); let j = null; try{ j = JSON.parse(t); }catch(e){} return {s: r.status, j, t}; };
  const blob = await (await fetch(img)).blob();
  const bm = await createImageBitmap(blob);
  const name = "storyboard_" + Date.now() + ".jpg";
  // upload the storyboard the same way the Runway page does
  const u = await api("uploads", {filename: name, numberOfParts: 1, type: "DATASET"});
  if(u.s !== 200 || !u.j) return {status: "busy", text: "upload " + u.s};
  const put = await fetch(u.j.uploadUrls[0], {method: "PUT", body: blob, headers: u.j.uploadHeaders || {}});
  const etag = (put.headers.get("ETag") || "").replace(/"/g, "");
  const c = await api("uploads/" + u.j.id + "/complete", {parts: [{PartNumber: 1, ETag: etag}]});
  if(c.s !== 200) return {status: "busy", text: "upload " + c.s};
  const ds = await api("datasets", {fileCount: 1, name, uploadId: u.j.id, previewUploadIds: [u.j.id], metadata: {size: {width: bm.width, height: bm.height}}, type: {name: "image", type: "image", isDirectory: false}, asTeamId: T, privateInTeam: true});
  const d = ds.j && ds.j.dataset; if(!d) return {status: "busy", text: "dataset " + ds.s};
  const sid = new URLSearchParams(location.search).get("sessionId");
  const body = {taskType: "gpt_narwhal", options: {prompt, size: "1", aspectRatio: "3:4", quality: "high", reasoningEffort: "high", numImages: 1,
    referenceImages: [{url: d.url, assetId: d.id, width: bm.width, height: bm.height, tag: "reference"}],
    name: "GPT Image 2_6 Sunburst - storyboard", exploreMode: false, creationSource: "tool-mode"}, asTeamId: T};
  if(sid) body.sessionId = sid;
  const t = await api("tasks", body);
  if(t.s !== 200 || !t.j || !t.j.task) return {status: "busy", text: ((t.j && (t.j.error || t.j.message)) || t.t || "").toString().slice(0, 200)};
  return {status: "sent", id: t.j.task.id};
}
async function rwPoll(id){
  const T = 57787605, tok = localStorage.RW_USER_TOKEN;
  if(!tok) return {status: "rw_login"};
  const r = await fetch("https://api.runwayml.com/v1/tasks/" + id + "?asTeamId=" + T, {headers: {Authorization: "Bearer " + tok, "X-Runway-Workspace": String(T)}});
  const j = await r.json().catch(() => null); const task = j && j.task;
  if(!task) return {status: "wait"};
  if(task.status === "SUCCEEDED"){
    const a = (task.artifacts || [])[0]; if(!a || !a.url) return {status: "busy", text: "no picture"};
    const b = await (await fetch(a.url)).blob();
    const img = await new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(b); });
    return {status: "done", img};
  }
  if(task.status === "FAILED" || task.status === "CANCELLED") return {status: "busy", text: (task.error && (task.error.message || task.error.reason)) || task.progressText || task.status};
  return {status: "wait", progress: task.progressRatio || 0, st: task.status};
}
/* ---------- Runway Seed Audio: one sound track for the whole film (credits) ---------- */
// spec comes from the site: {taskType, options}; the task is made the same way the Runway tool page makes it
async function rwAudioStart(spec){
  const T = 57787605, tok = localStorage.RW_USER_TOKEN;
  if(!tok) return {status: "rw_login"};
  const H = {Authorization: "Bearer " + tok, "X-Runway-Workspace": String(T), "Content-Type": "application/json"};
  const sid = new URLSearchParams(location.search).get("sessionId");
  const body = {taskType: spec.taskType, options: Object.assign({exploreMode: false, creationSource: "tool-mode"}, spec.options || {}), asTeamId: T};
  if(sid) body.sessionId = sid;
  const r = await fetch("https://api.runwayml.com/v1/tasks", {method: "POST", headers: H, body: JSON.stringify(body)});
  const t = await r.text(); let j = null; try{ j = JSON.parse(t); }catch(e){}
  if(r.status !== 200 || !j || !j.task) return {status: "busy", text: ((j && (j.error || j.message)) || t || "").toString().slice(0, 300)};
  return {status: "sent", id: j.task.id};
}
// the state of the task as Runway shows it; when it is done every file of it (the track and, if any, its separate parts) comes back
async function rwAudioPoll(id){
  const T = 57787605, tok = localStorage.RW_USER_TOKEN;
  if(!tok) return {status: "rw_login"};
  const r = await fetch("https://api.runwayml.com/v1/tasks/" + id + "?asTeamId=" + T, {headers: {Authorization: "Bearer " + tok, "X-Runway-Workspace": String(T)}});
  const j = await r.json().catch(() => null); const task = j && j.task;
  if(!task) return {status: "wait", st: "unknown"};
  if(task.status === "SUCCEEDED"){
    const files = [];
    for(const a of (task.artifacts || [])){ if(!a || !a.url) continue;
      const b = await (await fetch(a.url)).blob();
      files.push({name: a.name || a.filename || "", type: b.type, size: b.size, data: await new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(b); })}); }
    return files.length ? {status: "done", files} : {status: "busy", text: "no file"};
  }
  if(task.status === "FAILED" || task.status === "CANCELLED") return {status: "busy", text: (task.error && (task.error.message || task.error.reason)) || task.progressText || task.status};
  return {status: "wait", st: task.status, progress: task.progressRatio || 0, text: task.progressText || ""};
}
/* ---------- talking to the shell ---------- */
const inFrame = window.parent !== window;
let shellVer = document.documentElement.dataset.sbShell || "";
SB.shell = () => shellVer || document.documentElement.dataset.sbShell || "";
// one request to the shell; "dead" if it does not answer (extension reloaded: the page needs F5)
SB.call = (q, ms) => new Promise(ok => {
  const id = Math.random().toString(36).slice(2);
  const src = inFrame ? window.parent : window;
  let tm = null;
  const f = e => { if(e.source === src && e.data && e.data.sbCallRes && e.data.sbCallRes.id === id){ removeEventListener("message", f); clearTimeout(tm); ok(e.data.sbCallRes.res || {err: "dead"}); } };
  addEventListener("message", f);
  tm = setTimeout(() => { removeEventListener("message", f); ok({err: "dead"}); }, ms || 15 * 60000);
  const msg = {sbCall: Object.assign({}, q, {id})};
  if(inFrame) window.parent.postMessage(msg, "*"); else window.postMessage(msg, location.origin);
});
// run one of the functions above in a tab
const run0 = (fn, args, where) => SB.call(Object.assign({op: "run", code: fn.toString(), args}, where));
// when the Wi-Fi drops, the Telegram tab shows Chrome's error page and nothing can run there: open Telegram again in a new tab and go on
async function run(fn, args, where){
  let r = await run0(fn, args, where);
  // a message is never sent twice: only reading and downloading are tried again
  if(!r.ok && r.err === "exec" && /error page/i.test(r.msg || "") && where && /web\.telegram\.org/.test(where.find || "") && fn !== tgSend && fn !== tgPick){
    const acc = await tgAccLoad();
    for(let k = 0; k < 3; k++){
      await SB.call({op: "run", code: "async () => { for(let i = 0; i < 40 && !document.querySelector('.chat-list, #LeftColumn'); i++) await new Promise(r => setTimeout(r, 500)); return 1; }", args: [], open: TG + (acc !== "1" ? "?account=" + acc : "")}, 60000).catch(() => {});
      r = await run0(fn, args, where);
      if(r.ok || !/error page/i.test(r.msg || "")) break;
      await new Promise(ok => setTimeout(ok, 10000));
    }
  }
  return r;
}
// the bot is used in one Telegram account (the one with the subscription, e.g. Amanda's account=3): only that account's tab is ever used,
// never another Telegram tab that happens to be open (another account, another chat)
let TG_ACC = "1";
const tgFind = () => TG_ACC !== "1" ? TG + "?account=" + TG_ACC + "*" : TG_FIND;
// the bot account is fixed (sbBotAcc, Amanda's account=3 by default): the last Telegram tab the person looked at does not change it
const BOT_ACC_DEFAULT = "3";
const tgAccLoad = async () => { const g = await SB.call({op: "get", keys: ["sbBotAcc"]}); TG_ACC = String((g.data && g.data.sbBotAcc) || BOT_ACC_DEFAULT); return TG_ACC; };
const tgTab = {get find(){ return tgFind(); }};
// shell problems turn into the statuses the page already knows (+ us_off / us_old: the user scripts switch)
const bad = r => /^us_/.test(r.err) ? r.err : r.err === "dead" ? "dead" : null;
SB.state = () => SB.call({op: "state"}, 5000);

// presses the bot's settings buttons in order (e.g. Music -> Lyria 3.5); a step already ticked with ✓ is not pressed again
async function tgPick(before, steps){
  const W = ms => new Promise(r => setTimeout(r, ms));
  const press = b => ["mousedown", "mouseup", "click"].forEach(t => b.dispatchEvent(new MouseEvent(t, {bubbles: true, cancelable: true, button: 0})));
  const find = async (re, ms) => { for(let t = 0; t < ms; t += 300){
    const m = [...document.querySelectorAll(".Message[data-message-id]")].filter(x => +x.dataset.messageId > before && !x.classList.contains("own")).pop();
    const b = m && [...m.querySelectorAll("button")].find(x => re.test(x.innerText.trim())); if(b) return b; await W(300); } return null; };
  for(let k = 0; k < steps.length; k++){
    const b = await find(new RegExp(steps[k]), 15000); if(!b) return {status: "nomenu", step: k};
    if(k === steps.length - 1 && /✓/.test(b.innerText)) break;
    press(b); await W(1200);
  }
  // close the menu so it does not stay in the chat
  for(const re of [/^Назад/, /^Закрыть/]){ const b = await find(re, 4000); if(b){ press(b); await W(1000); } }
  return {status: "ok"};
}
/* ---------- the order of steps (was background.js of the extension) ---------- */
// Telegram is reloaded once straight into the bot chat when it shows another chat: then the step runs again
async function runTg(fn, args, opts){
  let r = await run(fn, args, opts);
  for(let k = 0; k < 2 && r.ok && r.result && r.result.status === "reload"; k++){ await new Promise(ok => setTimeout(ok, 5000)); r = await run(fn, args, opts); }
  if(r.ok && r.result && r.result.status === "reload") r.result = {status: "nochat"};
  return r;
}
async function send(msg){
  const g = await SB.call({op: "get", keys: ["sbSettings"]});
  const sbSettings = (g.data && g.data.sbSettings) || {};
  // always the bot account's tab (opened in that account if there is none)
  const acc = await tgAccLoad();
  const openTg = TG + (acc !== "1" ? "?account=" + acc : "");
  const autoSend = msg.force || sbSettings.tgAuto !== false;
  // reuses an open Telegram tab and brings it to the front, opens one if there is none
  const r = await runTg(tgSend, [msg.img || "", msg.text || "", autoSend, BOT], {find: tgFind(), open: openTg, show: true});
  if(r.ok) return r.result || {status: "err"};
  return {status: bad(r) || "err"};
}
// music always on Lyria 3.5 (the full model, not Lyria 3 Clip): chosen in the bot's /settings before every /song
async function musicModel(model){
  const st = await send({force: true, img: "", text: "/settings"});
  if(st.status !== "sent") return st;
  const want = /clip/i.test(model || "") ? "^Lyria 3 Clip" : "^Lyria 3\\.5";
  const r = await run(tgPick, [st.before || 0, ["^.{0,3}Музыка:", want]], Object.assign({show: true}, tgTab));
  return (r.ok && r.result) || {status: "err"};
}
async function poll(msg){
  // Telegram draws new messages only while its tab is on screen: keep it in front for the whole wait
  const acc = await tgAccLoad();
  let pk = await run(gridPeek, [msg.after || 0], Object.assign({show: true, settle: 1500}, tgTab));
  if(!pk.ok && pk.err === "notab"){
    // the Telegram tab was closed while the bot was drawing: open the bot chat again and look once more, the wait must not go blind
    const o2 = await runTg(tgOpen, [BOT], {find: tgFind(), open: TG + (acc !== "1" ? "?account=" + acc : ""), show: true});
    if(!o2.ok || !o2.result || o2.result.status !== "ok") return {status: (!o2.ok && bad(o2)) || "login"};
    pk = await run(gridPeek, [msg.after || 0], Object.assign({show: true, settle: 2500}, tgTab));
  }
  if(!pk.ok) return {status: bad(pk) || (pk.err === "notab" ? "login" : "wait")};
  const peek = pk.result;
  if(!peek || peek.status === "wait") return {status: "wait"};
  if(peek.status === "busy") return peek;
  const op = await runTg(tgOpen, [BOT], tgTab);
  if(!op.ok || !op.result || op.result.status !== "ok") return {status: (!op.ok && bad(op)) || "wait"};
  const r = await run(gridPoll, [msg.after || 0, !!msg.last, !!msg.again], tgTab);
  if(!r.ok) return {status: bad(r) || "wait"};
  return r.result || {status: "wait"};
}
async function media(msg){
  // no Telegram tab yet: open one in the account used last (reading the bot must never fail just because the tab was closed)
  const acc = await tgAccLoad();
  const op = await runTg(tgOpen, [BOT], {find: tgFind(), open: TG + (acc !== "1" ? "?account=" + acc : "")});
  if(!op.ok) return {status: bad(op) || (op.err === "notab" ? "login" : "err")};
  if(!op.result || op.result.status !== "ok") return {status: (op.result && op.result.status) || "nochat"};
  // Chrome slows the timers of a tab in the background to once a minute: the scan and the download run with Telegram on screen, then the book comes back
  // a reading of the chat normally stays in the background; "show" puts Telegram on screen for a moment (it draws brand-new messages only when shown)
  let r = msg.op === "feed" ? await run(tgFeed, [msg.n || 25, !!msg.show], msg.show ? {find: tgFind(), show: true, settle: 300} : tgTab) : await run(tgMedia, [msg.op, msg.after || 0, msg.id || 0, msg.skip || null], {find: tgFind(), show: true, settle: 300});
  if(msg.op === "feed" && !msg.show && r.ok && r.result && r.result.notLatest){ r = await run(tgFeed, [msg.n || 25, true], {find: tgFind(), show: true, settle: 800}); await back(); }
  if(msg.op !== "feed" || msg.show) await back();
  if(!r.ok) return {status: bad(r) || "err"};
  return r.result || {status: "err"};
}
// when the whole job is done: back to the book page
const back = () => SB.call({op: "show", sender: true}).then(() => ({status: "ok"}), () => ({status: "ok"}));

// The page asks with the same messages as before ({sbTg}, {sbGrid}, {sbMedia}); with the shell they are answered here.
// With an old extension (no shell mark on the page) its own bridge.js answers them, as before.
if(!inFrame){
  const on = (key, fn) => addEventListener("message", e => {
    if(e.source !== window || !e.data || !e.data[key] || !SB.shell()) return;
    fn(e.data[key]);
  });
  const reply = (key, id, v) => window.postMessage({[key]: v, id}, location.origin);
  // the site's Stop: a request that is still being worked on here (settings, then the song) sends nothing after it
  addEventListener("message", e => { if(e.source === window && e.data && e.data.sbStop) SB.stopAt = Date.now(); });
  const late = t0 => (SB.stopAt || 0) >= t0;
  on("sbTg", q => send({img: q.img, text: q.text}).then(r => reply("sbTgStatus", q.id, (r && r.status) || "err"), () => reply("sbTgStatus", q.id, "err")));
  on("sbGrid", q => {
    const p = q.back ? back() : q.poll ? poll({after: q.after, last: q.last, again: q.again}).catch(() => ({status: "wait"})) : send({img: q.img, text: q.text, force: true}).catch(() => ({status: "err"}));
    p.then(r => reply("sbGridStatus", q.id, r || {status: "err"}));
  });
  // Runway: start a picture from the storyboard, then ask how it is going
  const RW = {find: "https://app.runwayml.com/*", open: "https://app.runwayml.com/video-tools/teams/Olga959595/ai-tools/generate?mode=tools&tool=image"};
  on("sbRw", q => {
    const p = q.poll ? run(rwPoll, [q.poll], RW) : run(rwStart, [q.img, q.prompt], RW);
    p.then(r => r.ok ? (r.result || {status: "err"}) : {status: bad(r) || (r.err === "notab" ? "rw_login" : "err"), msg: r.msg || ""}, () => ({status: "err"}))
     .then(r => reply("sbRwStatus", q.id, r));
  });
  // Runway Seed Audio: start a track, then ask how the task is going (the Runway tab is opened in Tool mode if there is none)
  on("sbRwAudio", q => {
    const W = {find: "https://app.runwayml.com/*", open: q.open || RW.open};
    const p = q.poll ? run(rwAudioPoll, [q.poll], W) : run(rwAudioStart, [q.spec || {}], W);
    p.then(r => r.ok ? (r.result || {status: "err"}) : {status: bad(r) || (r.err === "notab" ? "rw_login" : "err"), msg: r.msg || ""}, () => ({status: "err"}))
     .then(r => reply("sbRwAudioStatus", q.id, r));
  });
  // a new book in Gemini from the site: make, ask how it goes, take it back with its pictures
  const GEM_NEW = "https://gemini.google.com/gem/storybook";
  on("sbGem", q => {
    const p = (async () => {
      if(q.make){
        const r = await run(gemMake, [q.text || "", q.imgs || []], {find: GEM_NEW, open: GEM_NEW, show: true});
        if(!r.ok) return {status: bad(r) || "gem_err", msg: r.msg || ""};
        return Object.assign({tab: r.tab && r.tab.id}, r.result || {status: "gem_err"});
      }
      if(q.poll){ const r = await run(gemBusy, [], {tabId: q.tab}); return r.ok ? Object.assign({status: "ok"}, r.result) : {status: bad(r) || "gem_gone"}; }
      if(q.grab){
        const r = await run(grab, [], {tabId: q.tab});
        if(!r.ok || !r.result || !r.result.raw) return {status: (r.result && r.result.err) || bad(r) || "gem_err"};
        const raw = r.result.raw, flat = raw.replace(/\\+\//g, "/");
        const urls = [...new Set((flat.match(/https:\/\/lh3\.googleusercontent\.com\/gg[A-Za-z0-9_\-\/]*/g) || []).map(u => u + "=s0"))];
        if(q.count) return {status: "ok", n: urls.length};
        const f = await SB.call({op: "fetch", urls, cred: ["include", "omit"], type: "^image/", conc: 4}, 300000);
        const g = await SB.call({op: "get", keys: ["sbSettings"]});
        const t = r.tab || {};
        try{ await SB.call({op: "show", sender: true}); }catch(e){}
        return {status: "ok", book: {raw, imgs: (f && f.out) || {}, settings: (g.data && g.data.sbSettings) || {}, title: (t.title || "").replace(/\s*[-–]\s*Google Gemini\s*$/i, "").replace(/^Gemini$/, ""), url: (t.url || "").split("?")[0]}};
      }
      return {status: "gem_err"};
    })();
    p.catch(() => ({status: "gem_err"})).then(r => reply("sbGemStatus", q.id, r || {status: "gem_err"}));
  });
  on("sbMedia", q => {
    const t0 = Date.now();
    const p = q.text ? (/^\/(song|lyria)\b/.test(q.text) ? musicModel(q.model).then(() => late(t0) ? {status: "stopped"} : send({force: true, img: "", text: q.text})) : send({force: true, img: "", text: q.text})) : media({op: q.op, after: q.after, id: q.mid, n: q.n, skip: q.skip, show: q.show});
    p.catch(() => ({status: "err"})).then(r => reply("sbMediaStatus", q.id, r || {status: "err"}));
  });
}

/* ---------- popup: take the book from the open Gemini tab (was popup.js + background.js) ---------- */
// status codes for the popup: loading / notGemini / nobook / nodata / err / us_off / us_old
SB.grabBook = async (settings, say) => {
  if(!inFrame) return say("standalone");
  say("loading");
  const r = await run(grab, [], {active: true, match: GEMINI});
  if(!r.ok) return say(bad(r) || (r.err === "nomatch" || r.err === "notab" ? "notGemini" : "err"));
  const res = r.result;
  if(!res || !res.raw) return say((res && res.err) || "err");
  // book pictures in a person's own chat sit behind their sign-in and a redirect, so the extension downloads them itself
  const flat = res.raw.replace(/\\+\//g, "/");
  const urls = [...new Set((flat.match(/https:\/\/lh3\.googleusercontent\.com\/gg[A-Za-z0-9_\-\/]*/g) || []).map(u => u + "=s0"))];
  const t = r.tab || {};
  // the shell downloads the pictures and opens the site, so closing the popup doesn't break anything
  SB.call({op: "handoff", url: "https://book.pomoshnik.ai/?from=ext", urls, cred: ["include", "omit"], type: "^image/", conc: 4,
    data: {raw: res.raw, settings, title: (t.title || "").replace(/\s*[-–]\s*Google Gemini\s*$/i, "").replace(/^Gemini$/, ""), url: (t.url || "").split("?")[0]}});
};
if(inFrame) addEventListener("message", e => { if(e.source === window.parent && e.data && typeof e.data.sbShell === "string") shellVer = e.data.sbShell; });
})();
