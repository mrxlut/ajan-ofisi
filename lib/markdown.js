// E-posta ve rapor görünümü için küçük bir Markdown -> HTML çevirici (başlık, liste, tablo, kod, kalın, italik, link).
const kac = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function satirIci(s) {
  return kac(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2">$1</a>');
}
export function mdHtml(md = '') {
  const satirlar = md.replace(/\r/g, '').split('\n');
  const out = []; let i = 0;
  while (i < satirlar.length) {
    const s = satirlar[i];
    if (/^```/.test(s)) {
      const blok = []; i++;
      while (i < satirlar.length && !/^```/.test(satirlar[i])) blok.push(satirlar[i++]);
      i++; out.push(`<pre><code>${kac(blok.join('\n'))}</code></pre>`); continue;
    }
    const h = s.match(/^(#{1,4})\s+(.*)/);
    if (h) { out.push(`<h${h[1].length}>${satirIci(h[2])}</h${h[1].length}>`); i++; continue; }
    if (/^\s*\|.*\|\s*$/.test(s) && i + 1 < satirlar.length && /^\s*\|?[\s:-]+\|/.test(satirlar[i + 1])) {
      const hucre = r => r.trim().replace(/^\||\|$/g, '').split('|').map(x => satirIci(x.trim()));
      const bas = hucre(s); i += 2; const govde = [];
      while (i < satirlar.length && /^\s*\|.*\|\s*$/.test(satirlar[i])) govde.push(hucre(satirlar[i++]));
      out.push(`<table><thead><tr>${bas.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${govde.map(r => `<tr>${r.map(x => `<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
      continue;
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(s)) {
      const sirali = /^\s*\d+\./.test(s); const ogeler = [];
      while (i < satirlar.length && /^\s*([-*]|\d+\.)\s+/.test(satirlar[i])) ogeler.push(satirlar[i++].replace(/^\s*([-*]|\d+\.)\s+/, ''));
      out.push(`<${sirali ? 'ol' : 'ul'}>${ogeler.map(x => `<li>${satirIci(x)}</li>`).join('')}</${sirali ? 'ol' : 'ul'}>`);
      continue;
    }
    if (/^\s*(---|\*\*\*)\s*$/.test(s)) { out.push('<hr>'); i++; continue; }
    if (!s.trim()) { i++; continue; }
    const p = [];
    while (i < satirlar.length && satirlar[i].trim() && !/^(#{1,4}\s|```|\s*([-*]|\d+\.)\s+|\s*\|)/.test(satirlar[i])) p.push(satirlar[i++]);
    if (!p.length) p.push(satirlar[i++]);
    out.push(`<p>${p.map(satirIci).join('<br>')}</p>`);
  }
  return out.join('\n');
}
