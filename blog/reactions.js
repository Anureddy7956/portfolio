// Like / dislike buttons. Counts come from /api/reactions.
document.querySelectorAll('.reactions').forEach(box => {
  const post = box.dataset.post;
  const btns = [...box.querySelectorAll('.react')];
  let mine = 'none', busy = false;

  function render(data) {
    mine = data.mine || 'none';
    box.querySelector('[data-count="likes"]').textContent = data.likes;
    box.querySelector('[data-count="dislikes"]').textContent = data.dislikes;
    btns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.vote === mine)));
  }

  fetch('/api/reactions?post=' + encodeURIComponent(post))
    .then(r => r.ok ? r.json() : Promise.reject())
    .then(render)
    .catch(() => box.hidden = true); // storage not set up yet: hide the buttons

  btns.forEach(b => b.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    const vote = b.dataset.vote === mine ? 'none' : b.dataset.vote; // click again to undo
    try {
      const r = await fetch('/api/reactions', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ post, vote }),
      });
      if (r.ok) render(await r.json());
    } finally { busy = false; }
  }));
});
