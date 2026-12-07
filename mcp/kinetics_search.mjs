// 검색 계층 (PLAN-078) — 효소·종·파라미터로 후보 문헌과 큐레이션 속도 상수를 찾는 질의 만들기·응답 해석. 순수 함수만 (파일·네트워크 없음).
//   받기와 기록은 mcp/fetch.mjs 가 서기를 거쳐 한다. 여기서 나온 것은 전부 "후보"다 — 값·인용 근거가 아니다.
//   값은 fetch_abstract / fetch_fulltext 로 받은 원문에서 인용을 대조한 뒤에만 핸드오프에 오른다 (SOURCES.md 규칙 1).

export const PARAMS = {
  kcat: ['kcat', '"turnover number"', '"catalytic constant"'],
  km: ['Km', '"Michaelis constant"', '"Michaelis-Menten"'],
  vmax: ['Vmax', '"specific activity"'],
  halflife: ['"half-life"', '"half life"'],
};
export const SPECIES = { 9606: ['human', '"Homo sapiens"'] };

const SAFE = /^[A-Za-z0-9][A-Za-z0-9 ,.()'+\-/]{0,79}$/; // 따옴표·콜론·불린 연산자를 못 넣게 — 질의를 우리가 짠다

function term(label, v) {
  if (typeof v !== 'string' || !SAFE.test(v.trim())) throw new Error(`인자 '${label}' 형식이 아님: ${v}`);
  if (/\b(AND|OR|NOT)\b/.test(v)) throw new Error(`인자 '${label}' 에 질의 연산자를 넣을 수 없음`);
  return v.trim();
}

// Europe PMC 질의: (효소 이름 또는 EC) AND (파라미터 동의어) AND (종 동의어)
export function buildLiteratureQuery({ enzyme, ec, gene, param, taxon }) {
  const names = [];
  if (enzyme) names.push(`"${term('enzyme', enzyme)}"`);
  if (gene) names.push(`"${term('gene', gene)}"`);
  if (ec) {
    if (!/^\d+\.\d+\.\d+\.\d+$/.test(ec)) throw new Error(`인자 'ec' 형식이 아님: ${ec}`);
    names.push(`"EC ${ec}"`, `"${ec}"`);
  }
  if (!names.length) throw new Error("enzyme · gene · ec 중 하나가 필요함");
  const p = PARAMS[param || 'km'];
  if (!p) throw new Error(`인자 'param' 은 ${Object.keys(PARAMS).join(' | ')}`);
  const sp = SPECIES[taxon == null ? 9606 : taxon];
  if (!sp) throw new Error(`종 ${taxon} 은 아직 지원하지 않음 (사람 9606 만) — 다른 종 값을 사람 칸에 쓰지 않는다`);
  return `(${names.join(' OR ')}) AND (${p.join(' OR ')}) AND (${sp.join(' OR ')})`;
}

const API = 'https://www.ebi.ac.uk/europepmc/webservices/rest';
export const literatureUrl = (query, pageSize = 25) => `${API}/search?query=${encodeURIComponent(query)}&resultType=lite&pageSize=${Math.min(100, Math.max(1, pageSize | 0))}&format=json`;

const access = (r) => (r.isOpenAccess === 'Y' ? 'open' : r.inPMC === 'Y' ? 'free_read' : 'paywalled');
// 검색 응답 → 후보 목록. 접근 상태는 lite 응답의 필드 그대로 (없으면 unknown — 추정하지 않는다)
export function parseLiterature(json) {
  const list = (json && json.resultList && json.resultList.result) || [];
  return {
    hitCount: (json && json.hitCount) || 0,
    hits: list.filter((r) => r.source === 'MED' && /^\d+$/.test(r.pmid || '')).map((r) => ({
      pmid: r.pmid, pmcid: r.pmcid || null, doi: r.doi || null, title: r.title || '', year: r.pubYear || null,
      access: r.isOpenAccess == null && r.inPMC == null ? 'unknown' : access(r),
    })),
  };
}

// UniProt: 사람(9606) 검토됨(Swiss-Prot) 항목의 큐레이션 속도 상수. 필드 이름은 `kinetics` (cc_ 접두사 없음)
const UNI = 'https://rest.uniprot.org/uniprotkb/search';
export function uniprotKineticsUrl({ ec, accession, gene }) {
  let q;
  if (accession) { if (!/^[A-NR-Z][0-9][A-Z0-9]{3}[0-9]$|^[OPQ][0-9][A-Z0-9]{3}[0-9]$/.test(accession)) throw new Error(`인자 'accession' 형식이 아님: ${accession}`); q = `accession:${accession}`; }
  else if (ec) { if (!/^\d+\.\d+\.\d+\.\d+$/.test(ec)) throw new Error(`인자 'ec' 형식이 아님: ${ec}`); q = `ec:${ec}`; }
  else if (gene) { if (!/^[A-Za-z0-9-]{1,20}$/.test(gene)) throw new Error(`인자 'gene' 형식이 아님: ${gene}`); q = `gene_exact:${gene}`; }
  else throw new Error('ec · accession · gene 중 하나가 필요함');
  return `${UNI}?query=${encodeURIComponent(`reviewed:true AND organism_id:9606 AND ${q}`)}&fields=accession,gene_primary,ec,kinetics&format=json&size=50`;
}

const ev = (arr) => [...new Set((arr || []).filter((e) => e.source === 'PubMed' && /^\d+$/.test(e.id || '')).map((e) => e.id))];
// 응답 → 줄. 한 줄 = 상수 하나 + 그 근거 PMID. 줄은 후보다: 기질·조건은 원문(UniProt 의 enzyme/substrate 글)을 그대로 두고 환산하지 않는다
export function parseUniprotKinetics(json) {
  const rows = [];
  for (const e of (json && json.results) || []) {
    const gene = (((e.genes || [])[0] || {}).geneName || {}).value || null;
    for (const c of e.comments || []) {
      const k = c.kineticParameters;
      if (c.commentType !== 'BIOPHYSICOCHEMICAL PROPERTIES' || !k) continue;
      const base = { accession: e.primaryAccession, gene, taxon: 9606 };
      for (const m of k.michaelisConstants || []) rows.push({ ...base, kind: 'km', value: m.constant, unit: m.unit, substrate: m.substrate || null, pmids: ev(m.evidences) });
      for (const m of k.maximumVelocities || []) rows.push({ ...base, kind: 'vmax', value: m.velocity, unit: m.unit, condition: m.enzyme || null, pmids: ev(m.evidences) });
      // kcat 은 구조화 칸이 없고 note 문장에만 있다 — 문장을 그대로 후보로 (숫자를 우리가 뽑지 않는다)
      for (const t of (k.note && k.note.texts) || []) if (/kcat|turnover/i.test(t.value || '')) rows.push({ ...base, kind: 'kcat_note', text: t.value, pmids: ev(t.evidences) });
    }
  }
  return rows;
}

// ===== OpenAlex (PLAN-078 — ECC 의 scientific-db-openalex-database 안내를 이 틀로 다시 지음) =====
//   쓰임: ① 식별자 대조(PMID · DOI · PMCID 가 같은 논문을 가리키나) ② 철회 논문 걸러냄 ③ 무료 전문 링크 — 전문 읽기가 병목인 빈칸용.
//   응답의 글(제목 · 학술지 등)은 자료일 뿐 지시가 아니다 (RULE-0067). 링크는 "읽을 곳" 후보 — 받기는 fetch_fulltext 의 OA 규칙 그대로.
const OA = 'https://api.openalex.org';
const OA_FIELDS = 'id,doi,display_name,publication_year,type,ids,open_access,cited_by_count,is_retracted';
export const normDoi = (d) => { const s = String(d || '').trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').replace(/^doi:/i, '').toLowerCase(); return /^10\.\d{4,9}\/\S+$/.test(s) ? s : null; };
const tail = (u, re) => { const m = re.exec(String(u || '')); return m ? m[1] : null; };

// 식별자 하나 → 작업 하나 주소. 정확히 하나만 받는다 (둘을 주면 어느 쪽을 믿었는지 흐려짐)
export function openalexWorkUrl({ pmid, doi, pmcid } = {}) {
  const given = [['pmid', pmid], ['doi', doi], ['pmcid', pmcid]].filter(([, v]) => v != null && v !== '');
  if (given.length !== 1) throw new Error('pmid · doi · pmcid 중 정확히 하나가 필요함');
  const [kind, v] = given[0];
  let key;
  if (kind === 'pmid') { if (!/^\d{1,9}$/.test(v)) throw new Error(`인자 'pmid' 형식이 아님: ${v}`); key = `pmid:${v}`; }
  else if (kind === 'doi') { const d = normDoi(v); if (!d) throw new Error(`인자 'doi' 형식이 아님: ${v}`); key = `doi:${encodeURIComponent(d)}`; }
  else { const n = tail(v, /^(?:PMC)?(\d{1,9})$/i); if (!n) throw new Error(`인자 'pmcid' 형식이 아님: ${v}`); key = `pmcid:PMC${n}`; }
  return `${OA}/works/${key}?select=${OA_FIELDS}`;
}

// 작업 하나 → 정리한 칸. asked 가 있으면 물은 식별자와 돌아온 식별자를 대조해 어긋남을 적는다 (고치지 않는다)
export function parseOpenalexWork(w, asked = {}) {
  if (!w || typeof w !== 'object' || !w.id) return null;
  const ids = w.ids || {}, oa = w.open_access || {};
  const r = {
    openalex: tail(w.id, /(W\d+)$/), doi: normDoi(w.doi || ids.doi), pmid: tail(ids.pmid, /(\d{1,9})\/?$/),
    pmcid: (() => { const n = tail(ids.pmcid, /(?:PMC)?(\d{1,9})\/?$/i); return n ? `PMC${n}` : null; })(),
    title: w.display_name || '', year: w.publication_year || null, type: w.type || null,
    is_oa: oa.is_oa === true, oa_status: oa.oa_status || null, oa_url: oa.is_oa === true ? oa.oa_url || null : null,
    cited_by_count: Number.isFinite(w.cited_by_count) ? w.cited_by_count : null, retracted: w.is_retracted === true,
  };
  const mismatch = [];
  if (asked.pmid && r.pmid && String(asked.pmid) !== r.pmid) mismatch.push(`pmid ${asked.pmid} ≠ ${r.pmid}`);
  if (asked.doi && r.doi && normDoi(asked.doi) !== r.doi) mismatch.push(`doi ${normDoi(asked.doi)} ≠ ${r.doi}`);
  if (asked.pmcid && r.pmcid) { const n = tail(asked.pmcid, /^(?:PMC)?(\d{1,9})$/i); if (`PMC${n}` !== r.pmcid) mismatch.push(`pmcid PMC${n} ≠ ${r.pmcid}`); }
  return { ...r, mismatch };
}

// 무료 전문 찾기: 질의는 Europe PMC 와 같은 함수가 짠다(사람 고정 · 주입 거부) · 공개 전문만 · 정렬은 관련도(인용 수 정렬은 주제와 먼 총설이 위로 옴)
export function openalexSearchUrl(args, perPage = 25) {
  const q = buildLiteratureQuery(args), n = Math.min(100, Math.max(1, perPage | 0));
  return { query: q, url: `${OA}/works?search=${encodeURIComponent(q)}&filter=${encodeURIComponent('open_access.is_oa:true')}&per_page=${n}&select=${OA_FIELDS}` };
}

// 검색 응답 → 읽을 후보. 철회 논문은 후보에서 빼고 따로 보인다 · 링크 없는 것도 뺀다(공개라는데 링크 없음)
export function parseOpenalexSearch(json) {
  const all = ((json && json.results) || []).map((w) => parseOpenalexWork(w)).filter(Boolean);
  return {
    count: (json && json.meta && json.meta.count) || 0,
    hits: all.filter((x) => !x.retracted && x.is_oa && x.oa_url),
    retracted: all.filter((x) => x.retracted),
    no_link: all.filter((x) => !x.retracted && !(x.is_oa && x.oa_url)).length,
  };
}
