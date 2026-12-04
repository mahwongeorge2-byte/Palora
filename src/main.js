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
let follows = [], bookmarks = [], entryTags = [], tags = [], directMessages = [];
let collections = [], collectionEntries = [], entryViews = [], userBlocks = [], feedPreferences = { poetry_types: ["poem","letter"], show_challenges: true, following_first: false };
let selectedMessageUserId = null;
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
  const [entryResult, challengeResult, xpResult, friendResult, likeResult, commentResult, notificationResult, followResult, bookmarkResult, tagResult, entryTagResult, messageResult, collectionResult, collectionEntryResult, viewResult, blockResult, preferenceResult] = await Promise.all([
    supabase.from("entries").select("*").order("updated_at", { ascending: false }),
    supabase.from("challenges").select("*").eq("is_active", true).order("created_at", { ascending: false }),
    supabase.from("xp_events").select("points, reason, created_at").eq("user_id", currentUser.id).order("created_at", { ascending: false }),
    supabase.from("friend_requests").select("*").order("created_at", { ascending: false }),
    supabase.from("post_likes").select("*"),
    supabase.from("post_comments").select("*").order("created_at", { ascending: true }),
    supabase.from("notifications").select("*").order("created_at", { ascending: false }).limit(50),
    supabase.from("follows").select("*"),
    supabase.from("bookmarks").select("*").eq("user_id", currentUser.id),
    supabase.from("tags").select("*").order("slug"),
    supabase.from("entry_tags").select("*"),
    supabase.from("direct_messages").select("*").or(`sender_id.eq.${currentUser.id},recipient_id.eq.${currentUser.id}`).order("created_at", { ascending: true }),
    supabase.from("poem_collections").select("*").order("updated_at", { ascending: false }),
    supabase.from("collection_entries").select("*").order("position", { ascending: true }),
    supabase.from("entry_views").select("*"),
    supabase.from("user_blocks").select("*"),
    supabase.from("feed_preferences").select("*").eq("user_id", currentUser.id).maybeSingle()
  ]);
  if (entryResult.error) throw entryResult.error;
  if (challengeResult.error) throw challengeResult.error;
  if (xpResult.error) throw xpResult.error;
  if (friendResult.error) throw friendResult.error;
  if (likeResult.error) throw likeResult.error;
  if (commentResult.error) throw commentResult.error;
  if (notificationResult.error) throw notificationResult.error;
  if (followResult.error) throw followResult.error;
  if (bookmarkResult.error) throw bookmarkResult.error;
  if (tagResult.error) throw tagResult.error;
  if (entryTagResult.error) throw entryTagResult.error;
  if (messageResult.error) throw messageResult.error;
  if (collectionResult.error) throw collectionResult.error;
  if (collectionEntryResult.error) throw collectionEntryResult.error;
  if (viewResult.error) throw viewResult.error;
  if (blockResult.error) throw blockResult.error;
  if (preferenceResult.error) throw preferenceResult.error;
  collections=collectionResult.data||[]; collectionEntries=collectionEntryResult.data||[]; entryViews=viewResult.data||[]; userBlocks=blockResult.data||[];
  feedPreferences=preferenceResult.data||{ poetry_types:["poem","letter"], show_challenges:true, following_first:false };
  postLikes=likeResult.data||[]; postComments=commentResult.data||[]; notifications=notificationResult.data||[];
  follows=followResult.data||[]; bookmarks=bookmarkResult.data||[]; tags=tagResult.data||[]; entryTags=entryTagResult.data||[]; directMessages=messageResult.data||[];
  entries = entryResult.data || [];
  challenges = challengeResult.data || [];
  xpEvents = xpResult.data || [];
  friendRequests = friendResult.data || [];
  const relatedIds = [...new Set([...friendRequests.flatMap((item) => [item.requester_id, item.recipient_id]), ...follows.flatMap((item) => [item.follower_id, item.following_id]), ...entries.filter((item) => item.space === "community" && item.published_at).map((item) => item.author_id), ...postComments.map((item) => item.author_id), ...notifications.map((item) => item.actor_id).filter(Boolean), ...directMessages.flatMap((item) => [item.sender_id, item.recipient_id]), ...collections.map(item => item.owner_id), ...userBlocks.map(item=>item.blocked_id)].filter((id) => id && id !== currentUser.id))];
  if (relatedIds.length) {
    const { data: people, error: peopleError } = await supabase.from("profiles").select("*").in("id", relatedIds);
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
            <button class="nav-item ${activeView === "following" ? "active" : ""}" data-view="following">＋ &nbsp; Following</button>
            <button class="nav-item ${activeView === "saved" ? "active" : ""}" data-view="saved">▣ &nbsp; Saved poems</button>
            <button class="nav-item ${activeView === "discover" ? "active" : ""}" data-view="discover">⌕ &nbsp; Discover</button>
            <button class="nav-item ${activeView === "messages" ? "active" : ""}" data-view="messages">✉ &nbsp; Messages</button>
            <button class="nav-item ${activeView === "collections" ? "active" : ""}" data-view="collections">▤ &nbsp; Collections</button>
            <button class="nav-item ${activeView === "feed-settings" ? "active" : ""}" data-view="feed-settings">⚙ &nbsp; Feed settings</button>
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
  if (activeView === "following") renderFollowing(target);
  if (activeView === "saved") renderSaved(target);
  if (activeView === "discover") renderDiscover(target);
  if (activeView === "messages") renderMessages(target);
  if (activeView === "collections") renderCollections(target);
  if (activeView === "feed-settings") renderFeedSettings(target);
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
    if (destination !== "private") await syncEntryTags(result.data.id, title + " " + body);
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
async function syncEntryTags(entryId, textValue) {
  const slugs = [...new Set([...String(textValue).matchAll(/#([\p{L}\p{N}_]{2,30})/gu)].map(match => match[1].toLowerCase()))].slice(0, 8);
  for (const slug of slugs) {
    let tag = tags.find(item => item.slug === slug);
    if (!tag) {
      const { data, error } = await supabase.from("tags").insert({ slug, label: slug }).select().single();
      if (error && error.code !== "23505") throw error;
      if (data) tag = data;
      else {
        const lookup = await supabase.from("tags").select("*").eq("slug", slug).single();
        if (lookup.error) throw lookup.error;
        tag = lookup.data;
      }
      tags.push(tag);
    }
    if (!entryTags.some(item => item.entry_id === entryId && item.tag_id === tag.id)) {
      const { error } = await supabase.from("entry_tags").insert({ entry_id: entryId, tag_id: tag.id });
      if (error && error.code !== "23505") throw error;
      entryTags.push({ entry_id: entryId, tag_id: tag.id });
    }
  }
}
function renderCommunity(target){
 const posts=personalizeFeed(entries.filter(e=>(e.space==="community"||e.space==="challenge")&&e.published_at));
 target.innerHTML=pageHeader("For you","A feed full of words.","Discover poems and creative writing from across Palora.")+
 '<section class="panel composer-panel"><div class="composer-title">Share something you have written</div><form id="quick-post-form"><input id="quick-post-title" maxlength="120" placeholder="Title (optional)"/><textarea id="quick-post-body" maxlength="20000" placeholder="Let your words meet the world…" required></textarea><div class="composer-bottom"><select id="quick-post-type"><option value="poem">Poem</option><option value="letter">Letter</option></select><button class="btn btn-primary" type="submit">Publish post</button></div><div id="quick-post-message"></div></form></section>'+
 '<div class="feed-label"><span>FOR YOU</span><span>'+posts.length+' public posts</span></div><section class="feed-list">'+(posts.length?posts.map(renderPostCard).join(""):'<div class="empty"><strong>Your feed is ready.</strong>When writers publish, their poems will appear here.</div>')+'</section>';
 target.querySelector("#quick-post-form").addEventListener("submit",publishQuickPost);wirePostActions(target);
}
function renderPostCard(post){
 const likes=postLikes.filter(x=>x.entry_id===post.id),comments=postComments.filter(x=>x.entry_id===post.id),liked=likes.some(x=>x.user_id===currentUser.id);
 const ownPost=post.author_id===currentUser.id;
 const saved=bookmarks.some(x=>x.entry_id===post.id);
 const postTags=entryTags.filter(x=>x.entry_id===post.id).map(x=>tags.find(t=>t.id===x.tag_id)?.slug).filter(Boolean);
 return '<article class="post-card" data-view-entry="'+post.id+'" data-author-id="'+post.author_id+'"><div class="post-author"><button class="author-link" data-open-profile="'+post.author_id+'"><span class="avatar-dot">'+escapeHtml(publicPersonName(post.author_id).slice(0,1).toUpperCase())+'</span><span><strong>'+escapeHtml(publicPersonName(post.author_id))+'</strong><small>'+shortDate(post.published_at)+'</small></span></button><span class="post-type">'+escapeHtml(post.entry_type)+'</span></div><h3>'+escapeHtml(post.title||"Untitled")+'</h3><div class="post-body">'+escapeHtml(post.body.slice(0,1800))+'</div>'+(postTags.length?'<div class="post-tags">'+postTags.map(t=>'<span>#'+escapeHtml(t)+'</span>').join('')+'</div>':'')+'<div class="post-actions"><button class="post-action '+(liked?"liked":"")+'" data-like-post="'+post.id+'">'+(liked?"♥ Liked":"♡ Like")+' · '+likes.length+'</button><button class="post-action" data-bookmark-post="'+post.id+'">'+(saved?"▣ Saved":"▢ Save")+'</button><span>☷ '+comments.length+' comments</span>'+(ownPost?'':'<button class="post-action" data-report-entry="'+post.id+'" data-report-user="'+post.author_id+'">Report</button><button class="post-action" data-block-user="'+post.author_id+'">Block writer</button>')+'</div><div class="comment-list">'+comments.map(x=>'<div class="comment-row"><strong>'+escapeHtml(publicPersonName(x.author_id))+'</strong><span>'+escapeHtml(x.body)+'</span></div>').join("")+'</div><form class="comment-form" data-comment-form="'+post.id+'"><input name="comment" maxlength="1200" placeholder="Write a thoughtful comment…" required/><button class="btn btn-secondary" type="submit">Comment</button></form></article>';
}
function wirePostActions(target){
 target.querySelectorAll("[data-like-post]").forEach(b=>b.addEventListener("click",()=>togglePostLike(b.dataset.likePost)));
 target.querySelectorAll("[data-bookmark-post]").forEach(b=>b.addEventListener("click",()=>toggleBookmark(b.dataset.bookmarkPost)));
 target.querySelectorAll("[data-comment-form]").forEach(f=>f.addEventListener("submit",e=>addPostComment(e,f.dataset.commentForm)));
 target.querySelectorAll("[data-open-profile]").forEach(b=>b.addEventListener("click",()=>{viewedProfileId=b.dataset.openProfile;activeView="public-profile";renderWorkspace()}));
 target.querySelectorAll("[data-report-entry]").forEach(b=>b.addEventListener("click",()=>reportContent({entry_id:b.dataset.reportEntry,reported_user_id:b.dataset.reportUser})));
 target.querySelectorAll("[data-block-user]").forEach(b=>b.addEventListener("click",()=>blockWriter(b.dataset.blockUser)));
 target.querySelectorAll("[data-view-entry]").forEach(card=>{
   const entryId=card.dataset.viewEntry;
   if(card.dataset.authorId===currentUser.id||entryViews.some(view=>view.entry_id===entryId&&view.viewer_id===currentUser.id))return;
   if(typeof IntersectionObserver!=="undefined"){
     const observer=new IntersectionObserver(async(items)=>{
       if(items.some(item=>item.isIntersecting)){
         observer.disconnect();
         const {data,error}=await supabase.from("entry_views").insert({entry_id:entryId,viewer_id:currentUser.id}).select().single();
         if(!error&&data)entryViews.push(data);
       }
     },{threshold:0.55});
     observer.observe(card);
   }
 });
}
async function publishQuickPost(e){
 e.preventDefault();const body=app.querySelector("#quick-post-body").value.trim();if(!body)return;
 const b=e.currentTarget.querySelector("button[type=submit]");b.disabled=true;b.textContent="Publishing…";
 const {data,error}=await supabase.from("entries").insert({author_id:currentUser.id,title:app.querySelector("#quick-post-title").value.trim(),body,entry_type:app.querySelector("#quick-post-type").value,space:"community",published_at:new Date().toISOString(),updated_at:new Date().toISOString()}).select().single();
 if(error){app.querySelector("#quick-post-message").innerHTML='<div class="notice error">'+escapeHtml(error.message)+'</div>';b.disabled=false;b.textContent="Publish post";return}
 try { await syncEntryTags(data.id, data.title + " " + data.body); } catch (tagError) { console.warn("Post tags could not be saved", tagError); }
 await loadWorkspace();
}
async function togglePostLike(id){
 const old=postLikes.find(x=>x.entry_id===id&&x.user_id===currentUser.id);
 const r=old?await supabase.from("post_likes").delete().eq("id",old.id):await supabase.from("post_likes").insert({entry_id:id,user_id:currentUser.id});
 if(r.error){alert(r.error.message);return}await loadWorkspace();
}
async function toggleBookmark(id) {
 const old = bookmarks.find(item => item.entry_id === id);
 const result = old ? await supabase.from("bookmarks").delete().eq("id", old.id) : await supabase.from("bookmarks").insert({ user_id: currentUser.id, entry_id: id });
 if (result.error) { alert(result.error.message); return; }
 await loadWorkspace();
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
 const p=friendProfiles.find(x=>x.id===viewedProfileId),posts=personalizeFeed(entries.filter(x=>x.author_id===viewedProfileId&&x.space==="community"&&x.published_at));
 if(!p){target.innerHTML=pageHeader("Creator","Profile unavailable","This profile could not be loaded.");return}
 const isFollowing = follows.some(item => item.follower_id === currentUser.id && item.following_id === viewedProfileId);
 const followerCount = follows.filter(item => item.following_id === viewedProfileId).length;
 const banner=p.banner_url?'<div class="creator-banner" style="background-image:url(\''+escapeHtml(p.banner_url)+'\')"></div>':'';
 const avatar=p.avatar_url?'<img class="creator-avatar" src="'+escapeHtml(p.avatar_url)+'" alt="Profile picture"/>':'<span class="creator-avatar creator-avatar-fallback">'+escapeHtml((p.display_name||"P").slice(0,1).toUpperCase())+'</span>';
 target.innerHTML=pageHeader("Creator profile",escapeHtml(p.display_name||"Palora writer"),escapeHtml(p.bio||"A writer in the Palora community."),'<button class="btn btn-secondary" id="back-to-feed">Back to For You</button>')+banner+'<div class="creator-identity">'+avatar+'<div><p class="profile-handle">'+(p.username?"@"+escapeHtml(p.username):"Palora creator")+'</p>'+(p.website?'<a href="'+escapeHtml(p.website)+'" target="_blank" rel="noopener noreferrer">Website ↗</a>':'')+'</div></div><div class="creator-follow-row"><span>'+followerCount+' followers</span><button class="btn btn-primary" id="toggle-follow">'+(isFollowing?"Following · Unfollow":"Follow creator")+'</button></div><div class="feed-label"><span>PUBLIC WRITING</span><span>'+posts.length+' posts</span></div><section class="feed-list">'+(posts.length?posts.map(renderPostCard).join(""):'<div class="empty">No public writing yet.</div>')+'</section>';
 const profileCollections=collections.filter(item=>item.owner_id===viewedProfileId&&item.is_public);
 if(profileCollections.length){
   const html='<section class="creator-collections"><h2>Collections</h2>'+profileCollections.map(collection=>{
     const pieces=collectionEntries.filter(link=>link.collection_id===collection.id).map(link=>entries.find(entry=>entry.id===link.entry_id)).filter(Boolean);
     return '<article class="collection-card"><strong>'+escapeHtml(collection.title)+'</strong><p>'+escapeHtml(collection.description||"")+'</p><small>'+pieces.length+' pieces</small><div class="collection-piece-list">'+pieces.map(piece=>'<div>'+escapeHtml(piece.title||"Untitled")+'</div>').join("")+'</div></article>';
   }).join("")+'</section>';
   target.querySelector(".feed-list")?.insertAdjacentHTML("beforebegin",html);
 }
 target.querySelector("#back-to-feed").addEventListener("click",()=>{activeView="community";renderWorkspace()});
 target.querySelector("#toggle-follow").addEventListener("click",()=>toggleFollow(viewedProfileId));
 wirePostActions(target);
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


async function toggleFollow(personId) {
  const old = follows.find(item => item.follower_id === currentUser.id && item.following_id === personId);
  const result = old ? await supabase.from("follows").delete().eq("id", old.id) : await supabase.from("follows").insert({ follower_id: currentUser.id, following_id: personId });
  if (result.error) { alert(result.error.message); return; }
  await loadWorkspace();
}
function renderFollowing(target) {
  const ids = new Set(follows.filter(item => item.follower_id === currentUser.id).map(item => item.following_id));
  const posts = personalizeFeed(entries.filter(item => item.space === "community" && item.published_at && ids.has(item.author_id)));
  target.innerHTML = pageHeader("Your following", "Writers you follow.", "A feed of public writing from creators you chose to follow.") + '<section class="feed-list">' + (posts.length ? posts.map(renderPostCard).join("") : '<div class="empty"><strong>Your following feed is quiet.</strong>Visit a creator profile and follow writers whose work you enjoy.</div>') + '</section>';
  wirePostActions(target);
}
function renderSaved(target) {
  const ids = new Set(bookmarks.map(item => item.entry_id));
  const saved = entries.filter(item => ids.has(item.id) && item.published_at && item.space !== "private").sort((a,b) => new Date(b.published_at)-new Date(a.published_at));
  target.innerHTML = pageHeader("Your library", "Saved poems.", "Public pieces you bookmarked to return to later.") + '<section class="feed-list">' + (saved.length ? saved.map(renderPostCard).join("") : '<div class="empty"><strong>No saved poems yet.</strong>Use Save on a public post to keep it here.</div>') + '</section>';
  wirePostActions(target);
}
function renderDiscover(target) {
  const recent = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const publicPosts = personalizeFeed(entries.filter(item => item.space === "community" && item.published_at));
  const trending = publicPosts.map(post => {
    const likes = postLikes.filter(item => item.entry_id === post.id && new Date(item.created_at).getTime() >= recent).length;
    const comments = postComments.filter(item => item.entry_id === post.id && new Date(item.created_at).getTime() >= recent).length;
    return { post, score: likes + comments * 2 };
  }).filter(item => new Date(item.post.published_at).getTime() >= recent).sort((a,b) => b.score-a.score || new Date(b.post.published_at)-new Date(a.post.published_at)).slice(0, 5);
  const popularTags = tags.filter(tag => entryTags.some(link => link.tag_id === tag.id)).sort((a,b) => entryTags.filter(link => link.tag_id === b.id).length - entryTags.filter(link => link.tag_id === a.id).length).slice(0, 12);
  target.innerHTML = pageHeader("Explore Palora", "Discover words and writers.", "Search public poems, find creators, or explore popular hashtags.") +
    '<section class="panel discover-panel"><form id="discover-search-form" class="friend-search"><input id="discover-search-input" maxlength="80" placeholder="Search poems, writers, or #hashtags…" aria-label="Search Palora"/><button class="btn btn-primary" type="submit">Search</button></form><div id="discover-results"><div class="empty compact-empty">Search titles, poem text, usernames, or hashtags.</div></div></section>' +
    '<div class="discover-columns"><section><div class="section-heading"><h2>Trending this week</h2></div><div class="feed-list">' + (trending.length ? trending.map(item => renderPostCard(item.post)).join("") : '<div class="empty compact-empty">Trending poems will appear as the community grows.</div>') + '</div></section><section><div class="section-heading"><h2>Popular hashtags</h2></div><div class="tag-cloud">' + (popularTags.length ? popularTags.map(tag => '<button class="tag-chip" data-search-tag="' + escapeHtml(tag.slug) + '">#' + escapeHtml(tag.label) + '</button>').join("") : '<div class="empty compact-empty">Hashtags from public posts will appear here.</div>') + '</div></section></div>';
  target.querySelector("#discover-search-form").addEventListener("submit", searchDiscover);
  target.querySelectorAll("[data-search-tag]").forEach(button => button.addEventListener("click", () => {
    target.querySelector("#discover-search-input").value = "#" + button.dataset.searchTag;
    searchDiscover({ preventDefault() {} });
  }));
  wirePostActions(target);
}
async function searchDiscover(event) {
  event.preventDefault();
  const term = app.querySelector("#discover-search-input").value.trim().toLowerCase();
  const result = app.querySelector("#discover-results");
  if (term.length < 2) { result.innerHTML = '<div class="notice">Enter at least two characters to search.</div>'; return; }
  result.innerHTML = '<div class="loading-line">Searching Palora…</div>';
  const hashtag = term.startsWith("#") ? term.slice(1).replace(/[^\p{L}\p{N}_]/gu, "") : "";
  const publicPosts = entries.filter(item => item.space === "community" && item.published_at);
  let matchedPosts;
  if (hashtag) {
    const tag = tags.find(item => item.slug === hashtag);
    const ids = new Set(tag ? entryTags.filter(link => link.tag_id === tag.id).map(link => link.entry_id) : []);
    matchedPosts = publicPosts.filter(item => ids.has(item.id));
  } else {
    matchedPosts = publicPosts.filter(item => (item.title + " " + item.body).toLowerCase().includes(term) ||
      entryTags.some(link => link.entry_id === item.id && tags.find(tag => tag.id === link.tag_id)?.slug.includes(term.replace(/^#/, ""))));
  }
  const safeTerm = term.replace(/[%,()]/g, "").slice(0, 40);
  let people = [];
  if (!hashtag) {
    const { data, error } = await supabase.from("profiles").select("id, username, display_name, bio").neq("id", currentUser.id)
      .or("username.ilike.%" + safeTerm + "%,display_name.ilike.%" + safeTerm + "%").limit(8);
    if (!error) people = data || [];
  }
  const profileCards = people.map(person => '<article class="person-card"><div class="person-info"><strong>' + escapeHtml(personName(person)) + '</strong><span>' + (person.username ? "@" + escapeHtml(person.username) : "Palora writer") + '</span><p>' + escapeHtml(person.bio || "") + '</p></div><button class="btn btn-secondary" data-discover-profile="' + person.id + '">View profile</button></article>').join("");
  matchedPosts = personalizeFeed(matchedPosts);
  result.innerHTML = '<div class="section-heading"><h2>Poems (' + matchedPosts.length + ')</h2><h2>Writers (' + people.length + ')</h2></div>' +
    (matchedPosts.length ? '<div class="feed-list">' + matchedPosts.slice(0, 12).map(renderPostCard).join("") + '</div>' : '<div class="empty compact-empty">No matching public poems found.</div>') +
    (profileCards ? '<div class="friend-results">' + profileCards + '</div>' : '');
  result.querySelectorAll("[data-discover-profile]").forEach(button => button.addEventListener("click", () => {
    viewedProfileId = button.dataset.discoverProfile;
    const person = people.find(item => item.id === viewedProfileId);
    if (person && !friendProfiles.some(item => item.id === person.id)) friendProfiles.push(person);
    activeView = "public-profile"; renderWorkspace();
  }));
  wirePostActions(result);
}
function renderMessages(target) {
  const accepted = friendRequests.filter(request => request.status === "accepted");
  const blockedIds = new Set(userBlocks.map(item=>item.blocked_id));
  const friendIds = [...new Set(accepted.map(request => request.requester_id === currentUser.id ? request.recipient_id : request.requester_id))].filter(id=>!blockedIds.has(id));
  if (!selectedMessageUserId || !friendIds.includes(selectedMessageUserId)) selectedMessageUserId = friendIds[0] || null;
  const options = friendIds.map(id => '<option value="' + id + '" ' + (id === selectedMessageUserId ? "selected" : "") + '>' + escapeHtml(publicPersonName(id)) + '</option>').join("");
  const conversation = selectedMessageUserId ? directMessages.filter(message =>
    (message.sender_id === currentUser.id && message.recipient_id === selectedMessageUserId) ||
    (message.sender_id === selectedMessageUserId && message.recipient_id === currentUser.id)
  ) : [];
  target.innerHTML = pageHeader("Private conversations", "Messages", "Send private messages to people you have accepted as friends.") +
    (friendIds.length ? '<section class="panel messages-panel"><label for="message-person">Conversation</label><select id="message-person">' + options + '</select><div class="message-thread">' +
      (conversation.length ? conversation.map(message => '<article class="message-bubble ' + (message.sender_id === currentUser.id ? "sent" : "received") + '"><p>' + escapeHtml(message.body) + '</p><small>' + shortDate(message.created_at) + '</small></article>').join("") : '<div class="empty compact-empty">No messages yet. Start the conversation with a kind hello.</div>') +
      '</div><form id="send-message-form" class="send-message-form"><textarea name="message" maxlength="4000" placeholder="Write a message…" required></textarea><button class="btn btn-primary" type="submit">Send message</button></form></section>' :
      '<div class="empty"><strong>Messages are for friends.</strong>Accept a friend request or add a friend first, then you can message each other privately.</div>');
  target.querySelector("#message-person")?.addEventListener("change", event => { selectedMessageUserId = event.currentTarget.value; renderWorkspace(); });
  target.querySelector("#send-message-form")?.addEventListener("submit", sendDirectMessage);
  if (selectedMessageUserId) {
    const unread = conversation.filter(message => message.recipient_id === currentUser.id && !message.read_at);
    if (unread.length) {
      const ids = unread.map(message => message.id);
      supabase.from("direct_messages").update({ read_at: new Date().toISOString() }).in("id", ids).then(({ error }) => {
        if (!error) directMessages = directMessages.map(message => ids.includes(message.id) ? { ...message, read_at: new Date().toISOString() } : message);
      });
    }
  }
}
async function sendDirectMessage(event) {
  event.preventDefault();
  const body = new FormData(event.currentTarget).get("message").toString().trim();
  if (!body || !selectedMessageUserId) return;
  const button = event.currentTarget.querySelector("button[type=submit]");
  button.disabled = true;
  const { error } = await supabase.from("direct_messages").insert({ sender_id: currentUser.id, recipient_id: selectedMessageUserId, body });
  if (error) { alert(error.message); button.disabled = false; return; }
  await loadWorkspace();
  activeView = "messages"; renderWorkspace();
}


function personalizeFeed(posts) {
  const blocked = new Set(userBlocks.map(item=>item.blocked_id));
  const types = feedPreferences.poetry_types?.length ? feedPreferences.poetry_types : ["poem","letter"];
  const following = new Set(follows.filter(item=>item.follower_id===currentUser.id).map(item=>item.following_id));
  return posts.filter(item=>!blocked.has(item.author_id)&&types.includes(item.entry_type)&&(feedPreferences.show_challenges||item.space!=="challenge"))
    .sort((a,b)=>{
      if(feedPreferences.following_first){const af=following.has(a.author_id)?1:0,bf=following.has(b.author_id)?1:0;if(af!==bf)return bf-af;}
      return new Date(b.published_at)-new Date(a.published_at);
    });
}
async function reportContent({entry_id=null,reported_user_id=null}) {
  const reason=prompt("Why are you reporting this? Enter harassment, spam, inappropriate, impersonation, or other.");
  if(!reason)return;
  const normalized=reason.trim().toLowerCase();
  if(!["harassment","spam","inappropriate","impersonation","other"].includes(normalized)){alert("Choose one of the listed report reasons.");return;}
  const details=prompt("Optional details (up to 1000 characters):")||"";
  const {error}=await supabase.from("content_reports").insert({reporter_id:currentUser.id,entry_id,reported_user_id,reason:normalized,details:details.slice(0,1000)});
  if(error){alert(error.message);return;}alert("Report submitted. Thank you for helping keep Palora respectful.");
}
async function blockWriter(personId) {
  if(personId===currentUser.id)return;
  if(!confirm("Block this writer? Their posts will be hidden from your feeds."))return;
  const {error}=await supabase.from("user_blocks").insert({blocker_id:currentUser.id,blocked_id:personId});
  if(error&&error.code!=="23505"){alert(error.message);return;}await loadWorkspace();
}
async function unblockWriter(id){
 const {error}=await supabase.from("user_blocks").delete().eq("id",id);
 if(error){alert(error.message);return;}await loadWorkspace();
}
function renderCollections(target) {
  const own=collections.filter(item=>item.owner_id===currentUser.id);
  const published=entries.filter(item=>item.author_id===currentUser.id&&item.published_at&&item.space!=="private");
  target.innerHTML=pageHeader("Your library","Poem collections.","Gather published poems into books, themes, or series.")+
    '<section class="panel collection-create"><form id="collection-create-form"><div class="field"><label for="collection-title">Collection title</label><input id="collection-title" maxlength="80" placeholder="e.g. Letters to Tomorrow" required/></div><div class="field"><label for="collection-description">Description</label><textarea id="collection-description" maxlength="400" placeholder="What connects these pieces?"></textarea></div><label class="check-row"><input id="collection-public" type="checkbox" checked/> Make this collection public</label><button class="btn btn-primary" type="submit">Create collection</button></form></section>'+
    (own.length?own.map(collection=>{
      const items=collectionEntries.filter(link=>link.collection_id===collection.id).map(link=>entries.find(entry=>entry.id===link.entry_id)).filter(Boolean);
      return '<article class="panel collection-card"><div class="collection-heading"><div><h2>'+escapeHtml(collection.title)+'</h2><p>'+escapeHtml(collection.description||"")+'</p><small>'+(collection.is_public?"Public collection":"Private collection")+' · '+items.length+' pieces</small></div><button class="btn btn-quiet" data-delete-collection="'+collection.id+'">Delete</button></div><form class="collection-add-form" data-collection-add="'+collection.id+'"><select name="entry_id" required><option value="">Choose one of your published pieces…</option>'+published.map(entry=>'<option value="'+entry.id+'">'+escapeHtml(entry.title||"Untitled")+'</option>').join("")+'</select><button class="btn btn-secondary" type="submit">Add poem</button></form><div class="collection-piece-list">'+(items.length?items.map(item=>'<div><strong>'+escapeHtml(item.title||"Untitled")+'</strong><span>'+escapeHtml(item.entry_type)+'</span></div>').join(""):'<p class="subtle">No poems added yet.</p>')+'</div></article>';
    }).join(""):'<div class="empty">Your first collection can hold poems connected by a theme, story, or time in your life.</div>');
  target.querySelector("#collection-create-form").addEventListener("submit",createCollection);
  target.querySelectorAll("[data-collection-add]").forEach(form=>form.addEventListener("submit",addToCollection));
  target.querySelectorAll("[data-delete-collection]").forEach(button=>button.addEventListener("click",()=>deleteCollection(button.dataset.deleteCollection)));
}
async function createCollection(event){
 event.preventDefault();
 const {error}=await supabase.from("poem_collections").insert({owner_id:currentUser.id,title:app.querySelector("#collection-title").value.trim(),description:app.querySelector("#collection-description").value.trim(),is_public:app.querySelector("#collection-public").checked});
 if(error){alert(error.message);return;}await loadWorkspace();
}
async function addToCollection(event){
 event.preventDefault();const form=event.currentTarget,entryId=new FormData(form).get("entry_id");
 const {error}=await supabase.from("collection_entries").insert({collection_id:form.dataset.collectionAdd,entry_id:entryId});
 if(error&&error.code!=="23505"){alert(error.message);return;}await loadWorkspace();
}
async function deleteCollection(id){
 if(!confirm("Delete this collection? The poems themselves will not be deleted."))return;
 const {error}=await supabase.from("poem_collections").delete().eq("id",id);
 if(error){alert(error.message);return;}await loadWorkspace();
}
function renderFeedSettings(target){
 const types=feedPreferences.poetry_types||["poem","letter"];
 target.innerHTML=pageHeader("Your preferences","Shape your For You feed.","Choose the writing you want to discover. These settings only affect what you see.")+
 '<section class="panel feed-preferences"><form id="feed-preferences-form"><h2>Writing types</h2><label class="check-row"><input type="checkbox" name="types" value="poem" '+(types.includes("poem")?"checked":"")+'/> Poems</label><label class="check-row"><input type="checkbox" name="types" value="letter" '+(types.includes("letter")?"checked":"")+'/> Letters</label><h2>Feed order</h2><label class="check-row"><input type="checkbox" name="following_first" '+(feedPreferences.following_first?"checked":"")+'/> Show writers I follow first</label><label class="check-row"><input type="checkbox" name="show_challenges" '+(feedPreferences.show_challenges?"checked":"")+'/> Include challenge entries</label><button class="btn btn-primary" type="submit">Save preferences</button><div id="feed-pref-message"></div></form></section>';
 target.querySelector("#feed-preferences-form").addEventListener("submit",saveFeedPreferences);
 const blockedSection='<section class="panel blocked-writers"><h2>Blocked writers</h2>'+(userBlocks.length?userBlocks.map(item=>'<div class="blocked-row"><span>'+escapeHtml(publicPersonName(item.blocked_id))+'</span><button class="btn btn-quiet" data-unblock="'+item.id+'">Unblock</button></div>').join(""):'<p class="subtle">You have not blocked anyone.</p>')+'</section>';
 target.insertAdjacentHTML("beforeend",blockedSection);
 target.querySelectorAll("[data-unblock]").forEach(button=>button.addEventListener("click",()=>unblockWriter(button.dataset.unblock)));
}
async function saveFeedPreferences(event){
 event.preventDefault();const form=event.currentTarget;
 const poetry_types=[...form.querySelectorAll('input[name="types"]:checked')].map(input=>input.value);
 const message=form.querySelector("#feed-pref-message");
 if(!poetry_types.length){message.innerHTML='<div class="notice error">Choose at least one writing type.</div>';return;}
 const payload={user_id:currentUser.id,poetry_types,following_first:form.elements.following_first.checked,show_challenges:form.elements.show_challenges.checked,updated_at:new Date().toISOString()};
 const {data,error}=await supabase.from("feed_preferences").upsert(payload).select().single();
 if(error){message.innerHTML='<div class="notice error">'+escapeHtml(error.message)+'</div>';return;}
 feedPreferences=data;message.innerHTML='<div class="notice">Your feed preferences have been saved.</div>';
}

function renderProfile(target) {
  const totalXp = xpEvents.reduce((sum, event) => sum + event.points, 0);
  const ownPosts = entries.filter(item => item.author_id===currentUser.id && item.space==="community" && item.published_at);
  const ownPostIds = new Set(ownPosts.map(item=>item.id));
  const views = entryViews.filter(item=>ownPostIds.has(item.entry_id)).length;
  const likes = postLikes.filter(item=>ownPostIds.has(item.entry_id)).length;
  const comments = postComments.filter(item=>ownPostIds.has(item.entry_id)).length;
  const followerGrowth = follows.filter(item=>item.following_id===currentUser.id && new Date(item.created_at).getTime()>=Date.now()-30*24*60*60*1000).length;
  target.innerHTML = pageHeader("Creator profile", "Your creative journey.", "A profile built around your work, not your follower count.") + `
    <section class="panel profile-grid">
      <div class="stat-row">
        <div class="stat"><strong>${totalXp}</strong><span>Creator XP</span></div>
        <div class="stat"><strong>${views}</strong><span>Unique views</span></div>
        <div class="stat"><strong>${likes}</strong><span>Likes</span></div>
        <div class="stat"><strong>${comments}</strong><span>Comments</span></div>
        <div class="stat"><strong>${followerGrowth}</strong><span>New followers · 30 days</span></div>
        <div class="stat"><strong>${entries.filter((entry) => entry.author_id === currentUser.id).length}</strong><span>Pieces saved</span></div>
        <div class="stat"><strong>${entries.filter((entry) => entry.author_id === currentUser.id && entry.published_at).length}</strong><span>Pieces shared</span></div>
        <div class="stat"><strong>${follows.filter(item => item.following_id === currentUser.id).length}</strong><span>Followers</span></div>
        <div class="stat"><strong>${follows.filter(item => item.follower_id === currentUser.id).length}</strong><span>Following</span></div>
      </div>
      <form id="profile-form">
        <div class="field"><label for="profile-name">Display name</label><input id="profile-name" maxlength="48" value="${escapeHtml(profile?.display_name || "")}" /></div>
        <div class="field"><label for="profile-username">Username</label><input id="profile-username" maxlength="24" minlength="3" pattern="[A-Za-z0-9_]+" value="${escapeHtml(profile?.username || "")}" placeholder="3–24 letters, numbers or underscores" /></div>
        <div class="field"><label for="profile-bio">A little about your writing</label><textarea id="profile-bio" maxlength="280" style="min-height:100px">${escapeHtml(profile?.bio || "")}</textarea></div>
        <div class="field"><label for="profile-website">Website link</label><input id="profile-website" type="url" maxlength="240" value="${escapeHtml(profile?.website||"")}" placeholder="https://example.com"/></div>
        <div class="field"><label for="profile-avatar">Profile picture (JPG, PNG or WebP · max 5 MB)</label><input id="profile-avatar" type="file" accept="image/jpeg,image/png,image/webp"/></div>
        <div class="field"><label for="profile-banner">Profile banner (JPG, PNG or WebP · max 5 MB)</label><input id="profile-banner" type="file" accept="image/jpeg,image/png,image/webp"/></div>
        <div class="profile-preview">${profile?.avatar_url?'<img src="'+escapeHtml(profile.avatar_url)+'" alt="Current profile picture"/>':'<span>No profile picture yet</span>'}</div>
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
    website: app.querySelector("#profile-website").value.trim() || null,
    updated_at: new Date().toISOString()
  };
  if(payload.website){try{const url=new URL(payload.website);if(!["http:","https:"].includes(url.protocol))throw new Error();}catch{message.innerHTML='<div class="notice error">Enter a valid website URL beginning with https://</div>';return;}}
  for (const [field, column] of [["profile-avatar","avatar_url"],["profile-banner","banner_url"]]) {
    const file=app.querySelector("#"+field).files[0];
    if(file){
      if(file.size>5*1024*1024||!["image/jpeg","image/png","image/webp"].includes(file.type)){message.innerHTML='<div class="notice error">Choose a JPG, PNG or WebP image under 5 MB.</div>';return;}
      const ext=file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg";
      const path=currentUser.id+"/"+column+"-"+Date.now()+"."+ext;
      const upload=await supabase.storage.from("profile-media").upload(path,file,{upsert:true,contentType:file.type});
      if(upload.error){message.innerHTML='<div class="notice error">'+escapeHtml(upload.error.message)+'</div>';return;}
      payload[column]=supabase.storage.from("profile-media").getPublicUrl(path).data.publicUrl;
    }
  }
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
