// Sauvegarde : tout de suite dans le navigateur, puis sur le compte Claude quand il est disponible.
const COL = 'data/users/';
/** fusionne deux sauvegardes : les réglages et l'argent de la plus récente, les meilleures étoiles des deux */
export function merge(a, b) {
  if (!b) return a; if (!a) return b; const n = (b.rev || 0) > (a.rev || 0) ? b : a, o = n === a ? b : a, done = { ...(o.done || {}) };
  for (const [k, d] of Object.entries(n.done || {})) if (!done[k] || (d.stars || 0) >= (done[k].stars || 0)) done[k] = d;
  return { ...o, ...n, done, own: { ...(o.own || {}), ...(n.own || {}) }, guns: [...new Set([...(o.guns || []), ...(n.guns || [])])] };
}
export class Cloud {
  constructor() { this.state = 'local'; this.busy = false; this.next = null; }
  /** lit la sauvegarde du compte ; renvoie null si elle est absente ou injoignable */
  async open() {
    try {
      const use = window.claude?.use; if (!use) return null; const [db, user] = await Promise.all([use('db'), use('user')]); if (!db || !user) return null; const id = await user.id(); if (!id) return null;
      this.ref = db.collection(COL + id).doc('partie'); let s = await this.ref.get(); if (!s.exists && s.metadata?.fromCache) return null; this.ready = true; this.state = 'compte'; return s.exists ? JSON.parse(s.data().json) : {};
    } catch (e) { console.warn('sauvegarde du compte indisponible', e); return null; }
  }
  /** une seule écriture à la fois, la dernière version gagne */
  push(save) { if (!this.ready) return; this.next = JSON.stringify(save); clearTimeout(this.tm); this.tm = setTimeout(() => this.flush(), 1500); }
  async flush() { clearTimeout(this.tm); if (!this.ready || this.busy || !this.next || this.next === this.sent) return; this.busy = true; const j = this.next; try { await this.ref.set({ json: j, t: Date.now() }); this.sent = j; this.state = 'compte'; } catch (e) { this.state = 'local'; } this.busy = false; if (this.next !== j) this.push(JSON.parse(this.next)); }
}
