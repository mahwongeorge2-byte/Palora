import { createClient } from "https://esm.sh/@supabase/supabase-js@2.95.0";

const app = document.querySelector("#app");
let supabase;
let currentUser = null;
let activeView = "private";
let entries = [];
let challenges = [];
let xpEvents = [];
let editingEntry = null;
let selectedChallengeId = null;
let profile = null;
let friendRequests = [];
let friendProfiles = [];
let postLikes = [];
let postComments = [];
let notifications = [];
let viewedProfileId = null;

const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[char]));

const shortDate = (value) => new Date(value).toLocaleDateString(undefined, {
  month: "short", day: "numeric", year: "numeric"
});

function renderAuth(message = "", isError = false, signup = false) {
  app.innerHTML = `
    <main class="auth-shell">
      <section class="auth-art">
        <div class="wordmark"><span class="brand-mark">P</span> PALORA</div>
        <div>
          <div class="eyebrow">A home for words</div>
          <h1>Your words deserve a place to <em>belong.</em></h1>
          <p>Write privately, share when you're ready, and find a community that values the meaning behind the words.</p>
        </div>
        <div class="art-foot">Private by default · Creative by nature</div>
      </section>
      <section class="auth-panel">
        <form class="auth-card" id="auth-form">
          <div class="eyebrow">Your writing space</div>
          <h2>${signup ? "Create your space" : "Welcome back"}</h2>
          <p class="subtle">${signup ? "Start with a name and an email. Your private writing stays yours." : "Sign in to return to your words."}</p>
          ${signup ? `<div class="field"><label for="display-name">Display name</label><input id="display-name" name="displayName" maxlength="48" placeholder="How should we address you?" required /></div>` : ""}
          <div class="field"><label for="email">Email address</label><input id="email" name="email" type="email" autocomplete="email" placeholder="you@example.com" required /></div>
          <div class="field"><label for="password">Password</label><input id="password" name="password" type="password" minlength="8" autocomplete="${signup ? "new-password" : "current-password"}" placeholder="At least 8 characters" required /></div>
          ${message ? `<div class="notice ${isError ? "error" : ""}">${escapeHtml(message)}</div>` : ""}
          <button class="btn btn-primary btn-block" type="submit">${signup ? "Create account" : "Sign in"}</button>
          <div class="auth-switch">${signup ? "Already have an account?" : "New to this space?"} <button type="button" id="auth-switch">${signup ? "Sign in" : "Create an account"}</button></div>
        </form>
      </section>
    </main>`;
  app.querySelector("#auth-switch").addEventListener("click", () => renderAuth("", false, !signup));
  app.querySelector("#auth-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email")).trim();
    const password = String(form.get("password"));
    const displayName = String(form.get("displayName") || "").trim();
    const button = event.currentTarget.querySelector("button[type=submit]");
    button.disabled = true;
    button.textContent = signup ? "Creating…" : "Signing in…";
    try {
      if (signup) {
        const { data, error } = await supabase.auth.signUp({
          email, password, options: { data: { display_name: displayName } }
        });
        if (error) throw error;
        if (data.user && data.session) {
          currentUser = data.user;
          await ensureProfile(displayName);
          await loadWorkspace();
        } else {
          renderAuth("Your account request was received. Check your email if confirmation is enabled, then sign in.", false, false);
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        currentUser = data.user;
        await ensureProfile();
        await loadWorkspace();
      }
    } catch (error) {
      renderAuth(error.message || "We couldn't complete that request. Please try again.", true, signup);
    }
  });
}

async function ensureProfile(displayName = "") {
  const { data, error } = await supabase.from("profiles").select("*").eq("id", currentUser.id).maybeSingle();
  if (error) throw error;
  if (data) {
    profile = data;
    return;
  }
  const newProfile = {
    id: currentUser.id,
    display_name: displayName || currentUser.user_metadata?.display_name || "",
    username: null,
    bio: ""
  };
  const { data: created, error: createError } = await supabase.from("profiles").insert(newProfile).select().single();
  if (createError) throw createError;
  profile = created;
}

async function loadWorkspace() {
  app.innerHTML = '<div class="boot-screen"><span class="brand-mark">P</span><p>Opening your writing space…</p></div>';
  const [entryResult, challengeResult, xpResult, friendResult, likeResult, commentResult, notificationResult] = await Promise.all([
    supabase.from("entries").select("*").order("updated_at", { ascending: false }),
    supabase.from("challenges").select("*").eq("is_active", true).order("created_at", { ascending: false }),
    supabase.from("xp_events").select("points, reason, created_at").eq("user_id", currentUser.id).order("created_at", { ascending: false }),
    supabase.from("friend_requests").select("*").order("created_at", { ascending: false }),
    supabase.from("post_likes").select("*"),
    supabase.from("post_comments").select("*").order("created_at", { ascending: true }),
    supabase.from("notifications").select("*").order("created_at", { ascending: false }).limit(50)
  ]);
  if (entryResult.error) throw entryResult.error;
  if (challengeResult.error) throw challengeResult.error;
  if (xpResult.error) throw xpResult.error;
  if (friendResult.error) throw friendResult.error;
  if (likeResult.error) throw likeResult.error;
  if (commentResult.error) throw commentResult.error;
  if (notificationResult.error) throw notificationResult.error;
  postLikes=likeResult.data||[]; postComments=commentResult.data||[]; notifications=notificationResult.data||[];
  entries = entryResult.data || [];
  challenges = challengeResult.data || [];
  xpEvents = xpResult.data || [];
  friendRequests = friendResult.data || [];
  const relatedIds = [...new Set([...friendRequests.flatMap((item) => [item.requester_id, item.recipient_id]), ...entries.filter((item) => item.space === "community" && item.published_at).map((item) => item.author_id), ...postComments.map((item) => item.author_id), ...notifications.map((item) => item.actor_id).filter(Boolean)].filter((id) => id && id !== currentUser.id))];
  if (relatedIds.length) {
    const { data: people, error: peopleError } = await supabase.from("profiles").select("id, username, display_name, bio").in("id", relatedIds);
    if (peopleError) throw peopleError;
    friendProfiles = people || [];
  } else friendProfiles = [];
  renderWorkspace();
}

function renderWorkspace() {
  const displayName = profile?.display_name || currentUser.email?.split("@")[0] || "Writer";
  app.innerHTML = `
    <div class="app-shell">
      <header class="topbar">
        <div class="wordmark"><span class="brand-mark">P</span> PALORA</div>
        <div class="top-actions"><span class="user-chip">${escapeHtml(displayName)}</span><button class="btn btn-quiet" id="sign-out">Sign out</button></div>
      </header>
      <div class="layout">
        <aside class="sidebar">
          <div class="side-label">Your spaces</div>
          <nav class="nav-list" aria-label="Main navigation">
            <button class="nav-item ${activeView === "private" ? "active" : ""}" data-view="private">✦ &nbsp; Private space</button>
            <button class="nav-item ${activeView === "community" ? "active" : ""}" data-view="community">⌂ &nbsp; For You</button>
            <button class="nav-item ${activeView === "notifications" ? "active" : ""}" data-view="notifications">♧ &nbsp; Notifications</button>
            <button class="nav-item ${activeView === "challenges" ? "active" : ""}" data-view="challenges">✧ &nbsp; Challenges</button>
            <button class="nav-item ${activeView === "profile" ? "active" : ""}" data-view="profile">○ &nbsp; Creator profile</button>
            <button class="nav-item ${activeView === "friends" ? "active" : ""}" data-view="friends">♡ &nbsp; Find friends</button>
          </nav>
          <div class="sidebar-note">Your private writing is private by default. Nothing moves into the community unless you choose to publish it.</div>
        </aside>
        <main class="content" id="view-content"></main>
      </div>
    </div>`;
  app.querySelectorAll("[data-view]").forEach((button) => button.addEventListener("click", () => {
    activeView = button.dataset.view;
    editingEntry = null;
    renderWorkspace();
  }));
  app.querySelector("#sign-out").addEventListener("click", async () => {
    await supabase.auth.signOut();
    currentUser = null;
    entries = [];
    renderAuth();
  });
  renderActiveView();
}

function pageHeader(kicker, title, description, action = "") {
  return `<div class="page-head"><div><div class="eyebrow">${kicker}</div><h1>${title}</h1><p>${description}</p></div>${action}</div>`;
}

function renderActiveView() {
  const target = app.querySelector("#view-content");
  if (activeView === "private") renderPrivate(target);
  if (activeView === "community") renderCommunity(target);
  if (activeView === "notifications") renderNotifications(target);
  if (activeView === "public-profile") renderPublicProfile(target);
  if (activeView === "challenges") renderChallenges(target);
  if (activeView === "profile") renderProfile(target);
  if (activeView === "friends") renderFriends(target);
}

function entryCard(entry, own = false) {
  const excerpt = entry.body.length > 320 ? entry.body.slice(0, 320) + "…" : entry.body;
  return `
    <article class="entry-card">
      <div class="entry-meta"><span>${escapeHtml(entry.entry_type)} · ${entry.space === "private" ? "Private" : "Published"}</span><span>${shortDate(entry.updated_at)}</span></div>
      <h3>${escapeHtml(entry.title || "Untitled")}</h3>
      <div class="entry-excerpt">${escapeHtml(excerpt)}</div>
      ${own ? `<div class="entry-actions"><button class="btn btn-secondary" data-edit="${entry.id}">Edit</button><button class="btn btn-quiet" data-delete="${entry.id}">Delete</button></div>` : ""}
    </article>`;
}

function renderPrivate(target) {
  const ownEntries = entries.filter((entry) => entry.author_id === currentUser.id && entry.space === "private");
  target.innerHTML = pageHeader("Private space", "A page of your own.", "Draft poems, letters, and journal entries. Only you can see them.") + `
    <section class="panel editor-grid" id="editor-panel">
      <div class="eyebrow">${editingEntry ? "Continue writing" : "New entry"}</div>
      <input id="entry-title" maxlength="120" placeholder="Give this piece a title…" value="${escapeHtml(editingEntry?.title || "")}" />
      <textarea id="entry-body" maxlength="20000" placeholder="Begin wherever you are…">${escapeHtml(editingEntry?.body || "")}</textarea>
      <div class="editor-tools">
        <select id="entry-type" aria-label="Entry type">
          <option value="poem" ${editingEntry?.entry_type === "poem" ? "selected" : ""}>Poem</option>
          <option value="letter" ${editingEntry?.entry_type === "letter" ? "selected" : ""}>Letter</option>
          <option value="journal" ${editingEntry?.entry_type === "journal" ? "selected" : ""}>Journal</option>
        </select>
        <select id="entry-destination" aria-label="Save destination"><option value="private" ${editingEntry?.space === "private" ? "selected" : ""}>Keep private</option><option value="community" ${editingEntry?.space === "community" ? "selected" : ""}>Publish to community</option>${selectedChallengeId ? `<option value="challenge" ${editingEntry?.space === "challenge" ? "selected" : ""}>Submit to challenge</option>` : ""}</select>
        <button class="btn btn-primary" id="save-entry">${editingEntry ? "Save changes" : "Save entry"}</button>
      </div>
      <div class="editor-actions"><span class="private-hint">Private is always the default. Publishing is a deliberate choice.</span><button class="btn btn-quiet" id="clear-editor">Clear</button></div>
      <div id="editor-message" aria-live="polite"></div>
    </section>
    <div style="height:28px"></div>
    <div class="eyebrow" style="margin-bottom:14px">Your private library · ${ownEntries.length}</div>
    <section class="entry-list">${ownEntries.length ? ownEntries.map((entry) => entryCard(entry, true)).join("") : '<div class="empty"><strong>Your page is still blank.</strong>Your first saved piece will live here, just for you.</div>'}</section>`;
  target.querySelector("#save-entry").addEventListener("click", saveEntry);
  target.querySelector("#clear-editor").addEventListener("click", () => { editingEntry = null; renderPrivate(target); });
  target.querySelectorAll("[data-edit]").forEach((button) => button.addEventListener("click", () => {
    editingEntry = entries.find((entry) => entry.id === button.dataset.edit);
    selectedChallengeId = editingEntry?.challenge_id || null;
    renderPrivate(target);
    target.querySelector("#entry-title").focus();
  }));
  target.querySelectorAll("[data-delete]").forEach((button) => button.addEventListener("click", () => deleteEntry(button.dataset.delete)));
}

async function saveEntry() {
  const title = app.querySelector("#entry-title").value.trim();
  const body = app.querySelector("#entry-body").value.trim();
  const entryType = app.querySelector("#entry-type").value;
  const destination = app.querySelector("#entry-destination").value;
  const message = app.querySelector("#editor-message");
  if (!body) { message.innerHTML = '<div class="notice error">Add some words before saving.</div>'; return; }
  if (entryType === "journal" && destination !== "private") {
    message.innerHTML = '<div class="notice error">Journal entries must stay in your private space. Create a poem or letter if you want to publish.</div>';
    return;
  }
  const button = app.querySelector("#save-entry");
  button.disabled = true;
  button.textContent = "Saving…";
  const payload = {
    author_id: currentUser.id,
    title,
    body,
    entry_type: entryType,
    space: destination,
    challenge_id: destination === "community" ? null : selectedChallengeId,
    published_at: destination === "private" ? null : new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
  try {
    const result = editingEntry
      ? await supabase.from("entries").update(payload).eq("id", editingEntry.id).select().single()
      : await supabase.from("entries").insert(payload).select().single();
    if (result.error) throw result.error;
    editingEntry = null;
    selectedChallengeId = null;
    await loadWorkspace();
  } catch (error) {
    message.innerHTML = `<div class="notice error">${escapeHtml(error.message)}</div>`;
    button.disabled = false;
    button.textContent = "Try again";
  }
}

async function deleteEntry(id) {
  if (!confirm("Delete this entry? This cannot be undone.")) return;
  const { error } = await supabase.from("entries").delete().eq("id", id);
  if (error) { alert(error.message); return; }
  await loadWorkspace();
}


function publicPersonName(id){const p=friendProfiles.find(x=>x.id===id);return p?.display_name||(p?.username?"@"+p.username:"Palora writer")}
function renderCommunity(target){
 const posts=entries.filter(e=>e.space==="community"&&e.published_at).sort((a,b)=>new Date(b.published_at)-new Date(a.published_at));
 target.innerHTML=pageHeader("For you","A feed full of words.","Discover poems and creative writing from across Palora.")+
 '<section class="panel composer-panel"><div class="composer-title">Share something you have written</div><form id="quick-post-form"><input id="quick-post-title" maxlength="120" placeholder="Title (optional)"/><textarea id="quick-post-body" maxlength="20000" placeholder="Let your words meet the world…" required></textarea><div class="composer-bottom"><select id="quick-post-type"><option value="poem">Poem</option><option value="letter">Letter</option></select><button class="btn btn-primary" type="submit">Publish post</button></div><div id="quick-post-message"></div></form></section>'+
 '<div class="feed-label"><span>FOR YOU</span><span>'+posts.length+' public posts</span></div><section class="feed-list">'+(posts.length?posts.map(renderPostCard).join(""):'<div class="empty"><strong>Your feed is ready.</strong>When writers publish, their poems will appear here.</div>')+'</section>';
 target.querySelector("#quick-post-form").addEventListener("submit",publishQuickPost);wirePostActions(target);
}
function renderPostCard(post){
 const likes=postLikes.filter(x=>x.entry_id===post.id),comments=postComments.filter(x=>x.entry_id===post.id),liked=likes.some(x=>x.user_id===currentUser.id);
 return '<article class="post-card"><div class="post-author"><button class="author-link" data-open-profile="'+post.author_id+'"><span class="avatar-dot">'+escapeHtml(publicPersonName(post.author_id).slice(0,1).toUpperCase())+'</span><span><strong>'+escapeHtml(publicPersonName(post.author_id))+'</strong><small>'+shortDate(post.published_at)+'</small></span></button><span class="post-type">'+escapeHtml(post.entry_type)+'</span></div><h3>'+escapeHtml(post.title||"Untitled")+'</h3><div class="post-body">'+escapeHtml(post.body.slice(0,1800))+'</div><div class="post-actions"><button class="post-action '+(liked?"liked":"")+'" data-like-post="'+post.id+'">'+(liked?"♥ Liked":"♡ Like")+' · '+likes.length+'</button><span>☷ '+comments.length+' comments</span></div><div class="comment-list">'+comments.map(x=>'<div class="comment-row"><strong>'+escapeHtml(publicPersonName(x.author_id))+'</strong><span>'+escapeHtml(x.body)+'</span></div>').join("")+'</div><form class="comment-form" data-comment-form="'+post.id+'"><input name="comment" maxlength="1200" placeholder="Write a thoughtful comment…" required/><button class="btn btn-secondary" type="submit">Comment</button></form></article>';
}
function wirePostActions(target){
 target.querySelectorAll("[data-like-post]").forEach(b=>b.addEventListener("click",()=>togglePostLike(b.dataset.likePost)));
 target.querySelectorAll("[data-comment-form]").forEach(f=>f.addEventListener("submit",e=>addPostComment(e,f.dataset.commentForm)));
 target.querySelectorAll("[data-open-profile]").forEach(b=>b.addEventListener("click",()=>{viewedProfileId=b.dataset.openProfile;activeView="public-profile";renderWorkspace()}));
}
async function publishQuickPost(e){
 e.preventDefault();const body=app.querySelector("#quick-post-body").value.trim();if(!body)return;
 const b=e.currentTarget.querySelector("button[type=submit]");b.disabled=true;b.textContent="Publishing…";
 const {error}=await supabase.from("entries").insert({author_id:currentUser.id,title:app.querySelector("#quick-post-title").value.trim(),body,entry_type:app.querySelector("#quick-post-type").value,space:"community",published_at:new Date().toISOString(),updated_at:new Date().toISOString()});
 if(error){app.querySelector("#quick-post-message").innerHTML='<div class="notice error">'+escapeHtml(error.message)+'</div>';b.disabled=false;b.textContent="Publish post";return}await loadWorkspace();
}
async function togglePostLike(id){
 const old=postLikes.find(x=>x.entry_id===id&&x.user_id===currentUser.id);
 const r=old?await supabase.from("post_likes").delete().eq("id",old.id):await supabase.from("post_likes").insert({entry_id:id,user_id:currentUser.id});
 if(r.error){alert(r.error.message);return}await loadWorkspace();
}
async function addPostComment(e,id){
 e.preventDefault();const body=new FormData(e.currentTarget).get("comment").toString().trim();if(!body)return;
 const {error}=await supabase.from("post_comments").insert({entry_id:id,author_id:currentUser.id,body});
 if(error){alert(error.message);return}await loadWorkspace();
}
function renderNotifications(target){
 const unread=notifications.filter(x=>!x.read_at);
 target.innerHTML=pageHeader("Your activity","Notifications","Likes, comments and friend activity.")+
 '<div class="notification-tools">'+(unread.length?'<button class="btn btn-secondary" id="mark-all-read">Mark all as read</button>':'<span class="subtle">You are all caught up.</span>')+'</div><section class="notification-list">'+(notifications.length?notifications.map(n=>'<article class="notification-card '+(n.read_at?"":"unread")+'"><span class="notification-symbol">'+(n.kind==="like"?"♥":n.kind==="comment"?"☷":n.kind==="friend_request"?"＋":"♡")+'</span><div><strong>'+escapeHtml(publicPersonName(n.actor_id))+'</strong> '+escapeHtml(n.message)+'<small>'+shortDate(n.created_at)+'</small></div></article>').join(""):'<div class="empty"><strong>No notifications yet.</strong>Interactions will appear here.</div>')+'</section>';
 target.querySelector("#mark-all-read")?.addEventListener("click",async()=>{const {error}=await supabase.from("notifications").update({read_at:new Date().toISOString()}).is("read_at",null);if(error){alert(error.message);return}await loadWorkspace()});
}
function renderPublicProfile(target){
 const p=friendProfiles.find(x=>x.id===viewedProfileId),posts=entries.filter(x=>x.author_id===viewedProfileId&&x.space==="community"&&x.published_at);
 if(!p){target.innerHTML=pageHeader("Creator","Profile unavailable","This profile could not be loaded.");return}
 target.innerHTML=pageHeader("Creator profile",escapeHtml(p.display_name||"Palora writer"),escapeHtml(p.bio||"A writer in the Palora community."),'<button class="btn btn-secondary" id="back-to-feed">Back to For You</button>')+'<p class="profile-handle">'+(p.username?"@"+escapeHtml(p.username):"Palora creator")+'</p><div class="feed-label"><span>PUBLIC WRITING</span><span>'+posts.length+' posts</span></div><section class="feed-list">'+(posts.length?posts.map(renderPostCard).join(""):'<div class="empty">No public writing yet.</div>')+'</section>';
 target.querySelector("#back-to-feed").addEventListener("click",()=>{activeView="community";renderWorkspace()});wirePostActions(target);
}

function renderCommunityLegacy(target) {
  const publicEntries = entries.filter((entry) => entry.space === "community" && entry.published_at);
  target.innerHTML = pageHeader("Community", "Words bring us together.", "Discover writing shared by the community. Read for meaning, not popularity.") +
    `<section class="entry-list">${publicEntries.length ? publicEntries.map((entry) => entryCard(entry, entry.author_id === currentUser.id)).join("") : '<div class="empty"><strong>The community is waiting.</strong>When writers choose to publish, their work will appear here.</div>'}</section>`;
}

function renderChallenges(target) {
  const ownSubmissions = entries.filter((entry) => entry.author_id === currentUser.id && entry.space === "challenge");
  target.innerHTML = pageHeader("Challenge space", "Make something from a prompt.", "Creative prompts and writing challenges. Your entry stays private until you choose to submit it.") +
    `<section class="entry-list">${challenges.length ? challenges.map((challenge) => `
      <article class="challenge-card">
        <div class="eyebrow">Writing prompt</div><h3>${escapeHtml(challenge.title)}</h3>
        <p>${escapeHtml(challenge.description || challenge.prompt)}</p>
        <div class="notice">${escapeHtml(challenge.prompt)}</div>
        <button class="btn btn-secondary" data-challenge="${challenge.id}">Write for this challenge</button>
      </article>`).join("") : '<div class="empty"><strong>No active challenges yet.</strong>New prompts will appear here when they are added.</div>'}</section>
    <div style="height:28px"></div>
    <div class="eyebrow" style="margin-bottom:14px">Your challenge entries · ${ownSubmissions.length}</div>
    <section class="entry-list">${ownSubmissions.length ? ownSubmissions.map((entry) => entryCard(entry, true)).join("") : '<div class="empty"><strong>No challenge entries yet.</strong>Your challenge writing will appear here.</div>'}</section>`;
  target.querySelectorAll("[data-challenge]").forEach((button) => button.addEventListener("click", () => {
    const challenge = challenges.find((item) => item.id === button.dataset.challenge);
    selectedChallengeId = challenge.id;
    activeView = "private";
    editingEntry = null;
    renderWorkspace();
    const type = app.querySelector("#entry-type");
    const destination = app.querySelector("#entry-destination");
    type.value = "poem";
    destination.value = "private";
    const title = app.querySelector("#entry-title");
    title.value = challenge.title;
    app.querySelector("#entry-body").placeholder = challenge.prompt;
    app.querySelector("#editor-message").innerHTML = '<div class="notice">Challenge prompt: ' + escapeHtml(challenge.prompt) + ' · Keep your draft private until you are ready.</div>';
  }));
  target.querySelectorAll("[data-edit]").forEach((button) => button.addEventListener("click", () => {
    editingEntry = ownSubmissions.find((entry) => entry.id === button.dataset.edit);
    selectedChallengeId = editingEntry?.challenge_id || null;
    activeView = "private";
    renderWorkspace();
  }));
  target.querySelectorAll("[data-delete]").forEach((button) => button.addEventListener("click", () => deleteEntry(button.dataset.delete)));
}


function personName(person) {
  return person?.display_name || (person?.username ? "@" + person.username : "Palora writer");
}

function renderFriends(target) {
  const incoming = friendRequests.filter((request) => request.recipient_id === currentUser.id && request.status === "pending");
  const outgoing = friendRequests.filter((request) => request.requester_id === currentUser.id && request.status === "pending");
  const accepted = friendRequests.filter((request) => request.status === "accepted");
  const friendIds = [...new Set(accepted.map((request) => request.requester_id === currentUser.id ? request.recipient_id : request.requester_id))];
  const profileById = new Map(friendProfiles.map((person) => [person.id, person]));
  target.innerHTML = pageHeader("Your circle", "Find your people.", "Search for writers by username or display name. Your private writing stays private.") + `
    <section class="panel friend-search-panel">
      <form id="friend-search-form" class="friend-search">
        <input id="friend-search-input" maxlength="40" placeholder="Search usernames or names…" aria-label="Search writers" />
        <button class="btn btn-primary" type="submit">Search</button>
      </form>
      <div id="friend-search-results" class="friend-results"><div class="empty compact-empty">Search for a writer to find them on Palora.</div></div>
    </section>
    <div class="friend-columns">
      <section class="friend-section"><div class="section-heading"><h2>Friend requests</h2><span class="count-pill">${incoming.length}</span></div>
        ${incoming.length ? incoming.map((request) => {
          const person = profileById.get(request.requester_id);
          return `<article class="person-card"><div class="person-info"><strong>${escapeHtml(personName(person))}</strong><span>${person?.username ? "@" + escapeHtml(person.username) : "Palora writer"}</span></div><div class="person-actions"><button class="btn btn-primary" data-accept="${request.id}">Accept</button><button class="btn btn-quiet" data-decline="${request.id}">Decline</button></div></article>`;
        }).join("") : '<div class="empty compact-empty">No new requests.</div>'}
      </section>
      <section class="friend-section"><div class="section-heading"><h2>Your friends</h2><span class="count-pill">${friendIds.length}</span></div>
        ${friendIds.length ? friendIds.map((id) => {
          const person = profileById.get(id);
          return `<article class="person-card"><div class="person-info"><strong>${escapeHtml(personName(person))}</strong><span>${person?.username ? "@" + escapeHtml(person.username) : "Palora writer"}</span></div><span class="friend-status">Friends</span></article>`;
        }).join("") : '<div class="empty compact-empty">Your circle starts here. Search for writers above.</div>'}
      </section>
    </div>
    ${outgoing.length ? `<section class="friend-section outgoing-section"><div class="section-heading"><h2>Sent requests</h2><span class="count-pill">${outgoing.length}</span></div>${outgoing.map((request) => {
      const person = profileById.get(request.recipient_id);
      return `<article class="person-card"><div class="person-info"><strong>${escapeHtml(personName(person))}</strong><span>Request sent</span></div><button class="btn btn-quiet" data-cancel="${request.id}">Cancel</button></article>`;
    }).join("")}</section>` : ""}`;
  target.querySelector("#friend-search-form").addEventListener("submit", searchWriters);
  target.querySelectorAll("[data-accept]").forEach((button) => button.addEventListener("click", () => respondToFriendRequest(button.dataset.accept, "accepted")));
  target.querySelectorAll("[data-decline]").forEach((button) => button.addEventListener("click", () => respondToFriendRequest(button.dataset.decline, "declined")));
  target.querySelectorAll("[data-cancel]").forEach((button) => button.addEventListener("click", () => cancelFriendRequest(button.dataset.cancel)));
}

async function searchWriters(event) {
  event.preventDefault();
  const target = app.querySelector("#friend-search-results");
  const term = app.querySelector("#friend-search-input").value.trim().replace(/[%,()]/g, "").slice(0, 40);
  if (term.length < 2) {
    target.innerHTML = '<div class="notice">Enter at least two characters to search.</div>';
    return;
  }
  target.innerHTML = '<div class="loading-line">Searching writers…</div>';
  const { data, error } = await supabase.from("profiles")
    .select("id, username, display_name, bio")
    .neq("id", currentUser.id)
    .or(`username.ilike.%${term}%,display_name.ilike.%${term}%`)
    .limit(12);
  if (error) {
    target.innerHTML = `<div class="notice error">${escapeHtml(error.message)}</div>`;
    return;
  }
  const people = data || [];
  if (!people.length) {
    target.innerHTML = '<div class="empty compact-empty">No writers found. Check the spelling and try again.</div>';
    return;
  }
  target.innerHTML = people.map((person) => {
    const relation = friendRequests.find((request) =>
      (request.requester_id === currentUser.id && request.recipient_id === person.id) ||
      (request.requester_id === person.id && request.recipient_id === currentUser.id)
    );
    let action = "";
    if (relation?.status === "accepted") action = '<span class="friend-status">Friends</span>';
    else if (relation?.status === "pending" && relation.requester_id === currentUser.id) action = '<span class="friend-status">Request sent</span>';
    else if (relation?.status === "pending") action = '<span class="friend-status">They requested you</span>';
    else action = `<button class="btn btn-secondary" data-add-friend="${person.id}">Add friend</button>`;
    return `<article class="person-card"><div class="person-info"><strong>${escapeHtml(personName(person))}</strong><span>${person.username ? "@" + escapeHtml(person.username) : "Palora writer"}</span><p>${escapeHtml(person.bio || "A member of the Palora writing community.")}</p></div>${action}</article>`;
  }).join("");
  target.querySelectorAll("[data-add-friend]").forEach((button) => button.addEventListener("click", () => sendFriendRequest(button.dataset.addFriend, button)));
}

async function sendFriendRequest(personId, button) {
  button.disabled = true;
  button.textContent = "Sending…";
  const { error } = await supabase.from("friend_requests").insert({ requester_id: currentUser.id, recipient_id: personId });
  if (error) {
    button.disabled = false;
    button.textContent = "Add friend";
    alert(error.message);
    return;
  }
  await loadWorkspace();
}

async function respondToFriendRequest(requestId, status) {
  const { error } = await supabase.from("friend_requests").update({ status, updated_at: new Date().toISOString() }).eq("id", requestId);
  if (error) { alert(error.message); return; }
  await loadWorkspace();
}

async function cancelFriendRequest(requestId) {
  const { error } = await supabase.from("friend_requests").delete().eq("id", requestId);
  if (error) { alert(error.message); return; }
  await loadWorkspace();
}

function renderProfile(target) {
  const totalXp = xpEvents.reduce((sum, event) => sum + event.points, 0);
  target.innerHTML = pageHeader("Creator profile", "Your creative journey.", "A profile built around your work, not your follower count.") + `
    <section class="panel profile-grid">
      <div class="stat-row">
        <div class="stat"><strong>${totalXp}</strong><span>Creator XP</span></div>
        <div class="stat"><strong>${entries.filter((entry) => entry.author_id === currentUser.id).length}</strong><span>Pieces saved</span></div>
        <div class="stat"><strong>${entries.filter((entry) => entry.author_id === currentUser.id && entry.published_at).length}</strong><span>Pieces shared</span></div>
      </div>
      <form id="profile-form">
        <div class="field"><label for="profile-name">Display name</label><input id="profile-name" maxlength="48" value="${escapeHtml(profile?.display_name || "")}" /></div>
        <div class="field"><label for="profile-username">Username</label><input id="profile-username" maxlength="24" minlength="3" pattern="[A-Za-z0-9_]+" value="${escapeHtml(profile?.username || "")}" placeholder="3–24 letters, numbers or underscores" /></div>
        <div class="field"><label for="profile-bio">A little about your writing</label><textarea id="profile-bio" maxlength="280" style="min-height:100px">${escapeHtml(profile?.bio || "")}</textarea></div>
        <button class="btn btn-primary" type="submit">Save profile</button>
        <div id="profile-message" aria-live="polite"></div>
      </form>
    </section>`;
  target.querySelector("#profile-form").addEventListener("submit", saveProfile);
}

async function saveProfile(event) {
  event.preventDefault();
  const message = app.querySelector("#profile-message");
  const username = app.querySelector("#profile-username").value.trim().toLowerCase() || null;
  const payload = {
    id: currentUser.id,
    display_name: app.querySelector("#profile-name").value.trim(),
    username,
    bio: app.querySelector("#profile-bio").value.trim(),
    updated_at: new Date().toISOString()
  };
  const { data, error } = await supabase.from("profiles").upsert(payload).select().single();
  if (error) {
    message.innerHTML = `<div class="notice error">${escapeHtml(error.message)}</div>`;
    return;
  }
  profile = data;
  message.innerHTML = '<div class="notice">Profile saved.</div>';
}

async function start() {
  try {
    const response = await fetch("/api/config", { cache: "no-store" });
    const config = await response.json();
    if (!response.ok || !config.configured) {
      app.innerHTML = `
        <main class="auth-shell"><section class="auth-art">
          <div class="wordmark"><span class="brand-mark">P</span> PALORA</div>
          <div><div class="eyebrow">A home for words</div><h1>Your words deserve a place to <em>belong.</em></h1><p>Write privately, share when you're ready, and find a community that values the meaning behind the words.</p></div>
          <div class="art-foot">Private by default · Creative by nature</div>
        </section><section class="auth-panel"><div class="auth-card"><div class="eyebrow">Almost ready</div><h2>One connection remains.</h2><p class="subtle">The app is in place. Add the Supabase project URL and publishable key to the Vercel environment variables to activate accounts and private writing.</p><div class="notice">Required: SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY. Never add a service-role or secret key to the browser.</div></div></section></main>`;
      return;
    }
    supabase = createClient(config.url, config.publishableKey);
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.user) {
      currentUser = session.user;
      await ensureProfile();
      await loadWorkspace();
    } else {
      renderAuth();
    }
    supabase.auth.onAuthStateChange(async (_event, sessionUpdate) => {
      if (sessionUpdate?.user && sessionUpdate.user.id !== currentUser?.id) {
        currentUser = sessionUpdate.user;
        try { await ensureProfile(); await loadWorkspace(); }
        catch (error) { renderAuth(error.message, true); }
      }
    });
  } catch (error) {
    app.innerHTML = `<main class="auth-panel"><div class="auth-card"><div class="eyebrow">Connection issue</div><h2>We couldn't open the writing space.</h2><p class="subtle">${escapeHtml(error.message || "Please refresh and try again.")}</p></div></main>`;
  }
}

start();
