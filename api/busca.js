// Sugestões da busca: consulta os produtos disponíveis na loja oficial e devolve só o necessário.
const LOJA = 'https://shop.fitassul.com.br/web_api/products';
const LIGA = new Set(['de', 'da', 'do', 'das', 'dos', 'com', 'sem', 'para', 'e', 'em', 'a', 'o', 'c', 'p', 'tamanho', 'tam', 'numero']);
const norm = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const sing = (f) => norm(f).split(' ').map((p) => p.replace(/s$/, '')).join(' ');

function achar(palavras, termos) { // posição em que o primeiro termo começa uma palavra
  return palavras.findIndex((p) => norm(p).startsWith(termos[0]));
}
function nota(nome, termos) {
  const ps = norm(nome).split(/[^a-z0-9]+/).filter(Boolean);
  let n = 0;
  termos.forEach((t) => { const i = ps.findIndex((p) => p.startsWith(t)); n += i === 0 ? 0 : i > 0 ? 2 + Math.min(i, 8) / 10 : 20; });
  return n;
}
function sugerir(nomes, termos) {
  const conta = new Map();
  nomes.forEach((nome, ordem) => {
    const ps = nome.replace(/[(),;]/g, ' ').split(/\s+/).filter(Boolean);
    const i = achar(ps, termos); if (i < 0) return;
    const frase = []; let uteis = 0;
    for (let k = i; k < ps.length && uteis < 3; k++) {
      const p = ps[k].toLowerCase(); frase.push(p);
      if (LIGA.has(norm(p))) continue;
      if (/^\d/.test(p)) break;
      uteis++;
      const f = frase.join(' '), c = conta.get(norm(f)) || { f, n: 0, uteis, ordem };
      c.n++; conta.set(norm(f), c);
    }
  });
  const alvo = termos.join(' ');
  return [...conta.values()]
    .filter((c) => termos.every((t) => norm(c.f).split(' ').some((p) => p.startsWith(t))) && norm(c.f) !== alvo)
    .sort((a, b) => a.uteis - b.uteis || b.n - a.n || a.ordem - b.ordem).map((c) => c.f)
    .filter((f, i, l) => l.findIndex((g) => sing(g) === sing(f)) === i) // singular e plural contam uma vez
    .slice(0, 5);
}

async function buscar(q) {
  const termos = norm(q).split(/[^a-z0-9]+/).filter(Boolean).slice(0, 5);
  if (termos.join('').length < 2) return { sugestoes: [], produtos: [], total: 0 };
  // mantém os acentos digitados; só letras, números, espaço e hífen passam
  const like = '%' + q.replace(/[^\p{L}\p{N}\s.-]/gu, ' ').trim().split(/\s+/).slice(0, 5).join('%') + '%';
  const url = LOJA + '?' + new URLSearchParams({ available: '1', limit: '50', name: like, attrs: 'Product.id,Product.name,Product.url,Product.ProductImage' });
  const r = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'fitassul-site-busca' }, signal: AbortSignal.timeout(7000) });
  if (!r.ok) throw new Error('loja ' + r.status);
  const j = await r.json();
  const lista = (j.Products || []).map((x) => x.Product || x).map((p) => {
    const im = (p.ProductImage || [])[0] || {}, th = im.thumbs || {};
    return { nome: String(p.name || '').trim(), url: (p.url && p.url.https) || '', img: (th[90] && th[90].https) || im.https || '' };
  }).filter((p) => p.nome && p.url.startsWith('https://'));
  lista.sort((a, b) => nota(a.nome, termos) - nota(b.nome, termos));
  return { sugestoes: sugerir(lista.map((p) => p.nome), termos), produtos: lista.slice(0, 6), total: Number(j.paging && j.paging.total) || lista.length };
}

module.exports = async (req, res) => {
  const q = String((req.query && req.query.q) || '').slice(0, 60);
  try {
    const d = await buscar(q);
    res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=86400');
    res.status(200).json(d);
  } catch (e) {
    console.error('busca', e && e.message);
    res.setHeader('Cache-Control', 'no-store');
    res.status(502).json({ erro: true });
  }
};
module.exports.buscar = buscar;
