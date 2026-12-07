'use strict';

const grid = document.getElementById('grid');
const empty = document.getElementById('empty');
const modal = document.getElementById('modal');
const modalTitle = document.getElementById('modalTitle');
const slotInput = document.getElementById('slotInput');
const labelInput = document.getElementById('labelInput');
const fileInput = document.getElementById('fileInput');
const hiddenFile = document.getElementById('hiddenFile');
const toast = document.getElementById('toast');
const lightbox = document.getElementById('lightbox');
const lightboxImg = document.getElementById('lightboxImg');

let slots = [];
let replaceTarget = null;

function fmtSize(n) {
  if (!n) return '—';
  if (n < 1024) return n + ' B';
  if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1048576).toFixed(2) + ' MB';
}
function fmtTime(iso) {
  if (!iso) return '—';
  try { return new Date(iso).toLocaleString('zh-CN', { hour12: false }); }
  catch { return iso; }
}
function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function showToast(msg, type) {
  toast.textContent = msg;
  toast.hidden = false;
  toast.className = 'toast show ' + (type || 'ok');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => { toast.className = 'toast'; toast.hidden = true; }, 2600);
}

async function load() {
  const res = await fetch('/api/animations', { cache: 'no-store' });
  const data = await res.json();
  slots = data.slots || [];
  render();
}

function render() {
  grid.innerHTML = '';
  empty.hidden = slots.length > 0;
  for (const s of slots) {
    const card = document.createElement('div');
    card.className = 'card';
    const stamp = encodeURIComponent(s.updatedAt || '');
    card.innerHTML =
      '<div class="thumb"><img src="' + s.url + '?t=' + stamp + '" alt="' + escapeHtml(s.label) + '"></div>' +
      '<div class="meta">' +
        '<div class="row1"><strong>' + escapeHtml(s.label) + '</strong><code>' + escapeHtml(s.slot) + '</code></div>' +
        '<div class="row2"><span>' + fmtSize(s.size) + '</span><span>' + fmtTime(s.updatedAt) + '</span></div>' +
      '</div>' +
      '<div class="actions">' +
        '<button class="btn small" data-act="preview">预览</button>' +
        '<button class="btn small" data-act="replace">替换</button>' +
        '<button class="btn small danger" data-act="delete">删除</button>' +
      '</div>';

    const thumb = card.querySelector('.thumb img');
    thumb.onclick = () => openLightbox(s.url);
    card.querySelector('[data-act="preview"]').onclick = () => openLightbox(s.url);
    card.querySelector('[data-act="replace"]').onclick = () => pickReplace(s.slot);
    card.querySelector('[data-act="delete"]').onclick = () => removeSlot(s);

    card.addEventListener('dragover', (e) => { e.preventDefault(); card.classList.add('dragover'); });
    card.addEventListener('dragleave', () => card.classList.remove('dragover'));
    card.addEventListener('drop', (e) => {
      e.preventDefault();
      card.classList.remove('dragover');
      const f = e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) uploadTo(s.slot, s.label, f);
    });

    grid.appendChild(card);
  }
}

function openLightbox(url) {
  lightboxImg.src = url;
  lightbox.hidden = false;
}
lightbox.onclick = () => { lightbox.hidden = true; lightboxImg.src = ''; };

// ---- 替换已有动图 ----
function pickReplace(slot) {
  replaceTarget = slot;
  hiddenFile.value = '';
  hiddenFile.click();
}
hiddenFile.onchange = () => {
  const f = hiddenFile.files[0];
  if (!f || !replaceTarget) return;
  const existing = slots.find((s) => s.slot === replaceTarget);
  uploadTo(replaceTarget, existing ? existing.label : undefined, f);
};

// ---- 新增动图 ----
document.getElementById('addBtn').onclick = () => {
  modalTitle.textContent = '新增动图';
  slotInput.value = '';
  labelInput.value = '';
  fileInput.value = '';
  modal.hidden = false;
  slotInput.focus();
};
document.getElementById('cancelBtn').onclick = () => { modal.hidden = true; };
document.getElementById('saveBtn').onclick = async () => {
  const slot = slotInput.value.trim();
  const label = labelInput.value.trim();
  const file = fileInput.files[0];
  if (!slot) return showToast('请填写标识名', 'err');
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(slot)) return showToast('标识名仅支持字母、数字、- 和 _', 'err');
  if (!file) return showToast('请选择图片文件', 'err');
  const ok = await uploadTo(slot, label || undefined, file);
  if (ok) modal.hidden = true;
};

// ---- 上传（原始二进制 PUT）----
async function uploadTo(slot, label, file) {
  try {
    const q = label ? ('?label=' + encodeURIComponent(label)) : '';
    const res = await fetch('/api/animations/' + encodeURIComponent(slot) + q, {
      method: 'PUT',
      headers: { 'x-filename': file.name },
      body: file,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { showToast(data.error || '上传失败', 'err'); return false; }
    showToast('已保存：' + slot, 'ok');
    await load();
    return true;
  } catch (e) {
    showToast('上传失败：' + e.message, 'err');
    return false;
  }
}

async function removeSlot(s) {
  if (!confirm('确定删除「' + s.label + '」(' + s.slot + ') 吗？')) return;
  const res = await fetch('/api/animations/' + encodeURIComponent(s.slot), { method: 'DELETE' });
  if (res.ok) { showToast('已删除', 'ok'); await load(); }
  else showToast('删除失败', 'err');
}

load();
