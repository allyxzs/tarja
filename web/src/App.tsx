import { useRef, useState } from 'react'
import { ArrowDownToLine, ArrowLeft, ArrowRight, CheckCircle2, ChevronLeft, ChevronRight, CircleHelp, Eye, FileCheck2, FileSearch, FileUp, Info, LockKeyhole, Scan, Search, ShieldCheck, Sparkles, Trash2, WandSparkles, X } from 'lucide-react'

type Mark = { page: number; x0: number; y0: number; x1: number; y1: number; source?: string }
type DocumentInfo = { id: string; filename: string; pages: number; sizes: { width: number; height: number }[]; metadata_fields: number }
type Report = { pages: number; marks: number; terms_checked: number; text_intersections: number; metadata_removed: boolean; output_bytes: number; output_sha256: string; checked_at: string; status: string }
const API = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000'
async function payload(response: Response) {
  const data = await response.json()
  if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Não foi possível concluir esta ação.')
  return data
}
function clamp(x: number) { return Math.max(0, Math.min(1, x)) }

export function App() {
  const [doc, setDoc] = useState<DocumentInfo | null>(null)
  const [page, setPage] = useState(0)
  const [marks, setMarks] = useState<Mark[]>([])
  const [terms, setTerms] = useState<string[]>([])
  const [term, setTerm] = useState('')
  const [metadata, setMetadata] = useState(true)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [report, setReport] = useState<Report | null>(null)
  const [draft, setDraft] = useState<Mark | null>(null)
  const start = useRef<{ x: number; y: number } | null>(null)
  const stage = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  async function load(file: File) {
    setBusy(true); setError(''); setStatus(''); setReport(null)
    try {
      const data = new FormData(); data.append('file', file)
      const loaded = await payload(await fetch(`${API}/api/documents`, { method: 'POST', body: data })) as DocumentInfo
      setDoc(loaded); setPage(0); setMarks([]); setTerms([]); setStatus(`${loaded.filename} pronto para editar.`)
    } catch (err) { setError(err instanceof Error ? err.message : 'Falha ao importar PDF.') } finally { setBusy(false) }
  }
  async function search() {
    if (!doc || !term.trim()) return
    setBusy(true); setError(''); setReport(null)
    try {
      const data = await payload(await fetch(`${API}/api/documents/${doc.id}/search`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ term: term.trim() }) })) as { matches: Mark[] }
      if (!data.matches.length) { setStatus('Nenhuma ocorrência encontrada. Você pode marcar a área manualmente.'); return }
      setMarks(old => [...old, ...data.matches.map(hit => ({ ...hit, source: term.trim() }))]); setTerms(old => [...new Set([...old, term.trim()])]); setPage(data.matches[0].page)
      setStatus(`${data.matches.length} ocorrência(s) marcada(s) em todas as páginas.`)
    } catch (err) { setError(err instanceof Error ? err.message : 'Falha na busca.') } finally { setBusy(false) }
  }
  function point(event: React.PointerEvent) {
    const box = stage.current!.getBoundingClientRect()
    return { x: clamp((event.clientX - box.left) / box.width), y: clamp((event.clientY - box.top) / box.height) }
  }
  function pointerDown(event: React.PointerEvent) {
    if (!doc || !stage.current) return
    const p = point(event); start.current = p; stage.current.setPointerCapture(event.pointerId)
    setDraft({ page, x0: p.x, y0: p.y, x1: p.x, y1: p.y })
  }
  function pointerMove(event: React.PointerEvent) {
    if (!start.current || !stage.current) return
    const p = point(event), s = start.current
    setDraft({ page, x0: Math.min(s.x, p.x), y0: Math.min(s.y, p.y), x1: Math.max(s.x, p.x), y1: Math.max(s.y, p.y) })
  }
  function pointerUp(event: React.PointerEvent) {
    if (!start.current) return
    const p = point(event), s = start.current
    const mark = { page, x0: Math.min(s.x, p.x), y0: Math.min(s.y, p.y), x1: Math.max(s.x, p.x), y1: Math.max(s.y, p.y) }
    if (mark.x1 - mark.x0 > .005 && mark.y1 - mark.y0 > .005) { setMarks(old => [...old, mark]); setReport(null); setStatus('Área marcada. Confira antes de exportar.') }
    start.current = null; setDraft(null)
  }
  function remove(index: number) {
    const next = marks.filter((_, i) => i !== index); setMarks(next)
    setTerms(old => old.filter(value => next.some(mark => mark.source === value)))
    setReport(null)
  }
  async function exportPdf() {
    if (!doc || !marks.length) return
    setBusy(true); setError(''); setStatus('Aplicando redação e conferindo o PDF salvo…')
    try {
      const body = { marks: marks.map(({ page, x0, y0, x1, y1 }) => ({ page, x0, y0, x1, y1 })), terms, remove_metadata: metadata }
      const data = await payload(await fetch(`${API}/api/documents/${doc.id}/redact`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })) as { export_id: string; filename: string; report: Report }
      const response = await fetch(`${API}/api/exports/${data.export_id}`)
      if (!response.ok) throw new Error('Falha no download do PDF conferido.')
      const url = URL.createObjectURL(await response.blob()); const a = document.createElement('a'); a.href = url; a.download = data.filename; a.click(); setTimeout(() => URL.revokeObjectURL(url), 2000)
      setReport(data.report); setStatus('PDF redigido e conferido. Revise visualmente o arquivo baixado antes de compartilhar.')
    } catch (err) { setError(err instanceof Error ? err.message : 'Falha ao exportar PDF.'); setStatus('') } finally { setBusy(false) }
  }
  function downloadReport() {
    if (!report) return
    const url = URL.createObjectURL(new Blob([JSON.stringify({ document: doc?.filename, ...report }, null, 2)], { type: 'application/json' }))
    const a = document.createElement('a'); a.href = url; a.download = 'tarja-relatorio.json'; a.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }
  const current = marks.map((mark, index) => ({ mark, index })).filter(({ mark }) => mark.page === page)
  return <div className="app"><aside className="sidebar"><div className="brand"><span className="brand-icon"><span/></span><div>tarja<span className="brand-period">.</span><small>PDF PRIVACY STUDIO</small></div></div><p className="side-caption">WORKSPACE</p><nav><a href="#estudio" className="selected"><Scan size={18}/> Estúdio <span/></a><a href="#marcacoes"><FileSearch size={18}/> Marcações</a><a href="#resultado"><FileCheck2 size={18}/> Resultado</a></nav><div className="side-bottom"><div className="side-star"><Sparkles size={18}/></div><strong>O que importa<br/>fica protegido.</strong><p>Remova conteúdo, confira o resultado e compartilhe com confiança.</p><small>v0.1.0 · allyxzs</small></div></aside>
    <main id="estudio"><header className="topbar"><div className="breadcrumbs">Workspace <span>/</span> <b>Estúdio de redação</b></div><div className="local"><LockKeyhole size={14}/> PROCESSAMENTO LOCAL</div></header><div className="content"><div className="hero"><div><span className="eyebrow">✳ &nbsp; PRIVACIDADE EM CADA PÁGINA</span><h1>Mostre o necessário.<br/><em>Proteja o restante.</em></h1><p>Marque trechos ou áreas, aplique a remoção e confira o PDF antes de compartilhar.</p></div><div className="hero-art" aria-hidden="true"><div className="art-page"><i/><i/><i/><i/></div><div className="art-orbit"/></div></div>
      <div className="stats"><div className="stat"><span>PÁGINAS</span><strong>{doc?.pages ?? '—'}</strong><small>no documento</small><FileSearch size={17}/></div><div className="stat"><span>MARCAÇÕES</span><strong>{String(marks.length).padStart(2, '0')}</strong><small>áreas selecionadas</small><Scan size={17}/></div><div className="stat"><span>METADADOS</span><strong>{doc?.metadata_fields ?? '—'}</strong><small>campos encontrados</small><Info size={17}/></div><div className="stat accent"><span>ESTADO DO DOCUMENTO</span><strong>{report ? 'Conferido' : doc ? 'Em edição' : 'Pronto'}</strong><small>{report ? 'exportação concluída' : 'aguardando exportação'}</small><ShieldCheck size={19}/></div></div>
      {error && <div className="banner error" role="alert"><CircleHelp size={17}/>{error}<button onClick={() => setError('')} aria-label="Fechar"><X size={15}/></button></div>}
      {status && <div className="banner" role="status"><CheckCircle2 size={17}/>{status}<button onClick={() => setStatus('')} aria-label="Fechar"><X size={15}/></button></div>}
      <div className="grid"><section className="card source-card"><div className="card-title"><div><span className="index">01 / DOCUMENTO</span><h2>O arquivo que você controla</h2><p>Importe um PDF e selecione o que deve desaparecer.</p></div><div className="small-icon"><FileUp size={19}/></div></div><input ref={fileRef} type="file" accept=".pdf,application/pdf" hidden onChange={e => { const file = e.target.files?.[0]; if (file) void load(file); e.target.value = '' }}/><div className="upload" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); const file = e.dataTransfer.files[0]; if (file) void load(file) }}><div className="upload-icon"><FileUp size={22}/></div><strong>{doc ? doc.filename : 'Arraste seu PDF até aqui'}</strong><span>{doc ? `${doc.pages} página(s) pronta(s) para edição` : 'ou escolha um arquivo do seu computador'}</span><button disabled={busy} onClick={() => fileRef.current?.click()}>{doc ? 'Trocar PDF' : 'Escolher PDF'} <ArrowRight size={14}/></button></div><div className="card-note"><ShieldCheck size={14}/> Arquivo mantido apenas na sessão local</div></section>
      <section id="marcacoes" className="card tools-card"><div className="card-title"><div><span className="index">02 / FERRAMENTAS</span><h2>Escolha o que remover</h2><p>Busque um termo em todo o PDF ou desenhe uma área.</p></div><div className="small-icon"><WandSparkles size={19}/></div></div><label className="input-label">BUSCAR TEXTO EM TODAS AS PÁGINAS</label><div className="search-box"><Search size={18}/><input value={term} onChange={e => setTerm(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void search() }} placeholder="Digite um termo exato" disabled={!doc || busy}/><button onClick={() => void search()} disabled={!doc || busy || term.trim().length < 2}>Marcar <ArrowRight size={14}/></button></div><div className="tool-divider"><span>OU</span></div><div className="manual"><div className="manual-icon"><Scan size={19}/></div><div><strong>Marcar área livremente</strong><span>Arraste sobre a página na prévia ao lado.</span></div><span className="manual-tip">MOUSE</span></div><label className="check-line"><input type="checkbox" checked={metadata} onChange={e => setMetadata(e.target.checked)}/><span>Remover metadados e conteúdo auxiliar</span></label></section></div>
      <section className="card viewer"><div className="viewer-head"><div><span className="index">03 / PRÉVIA</span><h2>Veja antes de remover.</h2><p>As áreas marcadas serão removidas do arquivo exportado.</p></div><div className="pager"><button disabled={!doc || page <= 0} onClick={() => setPage(page - 1)} aria-label="Página anterior"><ChevronLeft size={17}/></button><span>Página {doc ? page + 1 : 0} / {doc?.pages ?? 0}</span><button disabled={!doc || page >= doc.pages - 1} onClick={() => setPage(page + 1)} aria-label="Próxima página"><ChevronRight size={17}/></button></div></div><div className="viewer-body"><div className="paper-surround">{doc ? <div className="page-stage" ref={stage} onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={() => { start.current = null; setDraft(null) }}><img src={`${API}/api/documents/${doc.id}/pages/${page}`} alt={`Prévia da página ${page + 1}`}/><div className="drawing-layer"/>{current.map(({ mark, index }) => <div key={index} className="redaction" style={{ left: `${mark.x0*100}%`, top: `${mark.y0*100}%`, width: `${(mark.x1-mark.x0)*100}%`, height: `${(mark.y1-mark.y0)*100}%` }}><span>TARJADO</span></div>)}{draft && <div className="draft" style={{ left: `${draft.x0*100}%`, top: `${draft.y0*100}%`, width: `${(draft.x1-draft.x0)*100}%`, height: `${(draft.y1-draft.y0)*100}%` }}/>}</div> : <div className="paper-placeholder"><div className="mock-page"><div className="mock-line wide"/><div className="mock-line"/><div className="mock-tarja">TARJA</div><div className="mock-line mid"/><div className="mock-line"/><div className="mock-line short"/></div><p><Eye size={16}/> A prévia do seu PDF aparecerá aqui.</p></div>}</div><div className="marks-panel"><div className="marks-title"><span>ÁREAS MARCADAS</span><b>{String(marks.length).padStart(2, '0')}</b></div>{marks.length ? <div className="mark-list">{marks.map((mark, index) => <div className="mark-row" key={index}><span className="mark-number">{String(index + 1).padStart(2, '0')}</span><div><strong>{mark.source ? `Busca: ${mark.source}` : 'Área manual'}</strong><small>Página {mark.page + 1}</small></div><button aria-label={`Remover marcação ${index + 1}`} onClick={() => remove(index)}><Trash2 size={15}/></button></div>)}</div> : <div className="empty-marks"><Scan size={23}/><strong>Nenhuma área marcada</strong><span>Busque um termo ou arraste sobre a página para começar.</span></div>}<div className="mark-footer"><Info size={15}/> Confira todas as páginas antes de exportar.</div></div></div></section>
      <section id="resultado" className="export-panel"><div><span className="index">04 / RESULTADO</span><h2>Pronto para compartilhar com cuidado.</h2><p>{report ? `${report.marks} área(s) redigida(s) em ${report.pages} página(s). Termos e texto nas áreas conferidos no PDF salvo.` : 'O sistema confere o PDF exportado. Faça também uma revisão visual antes de enviar.'}</p></div><div className="export-buttons">{report && <button className="report-button" onClick={downloadReport}><FileCheck2 size={17}/> Baixar relatório</button>}<button disabled={!doc || !marks.length || busy} onClick={() => void exportPdf()}><ArrowDownToLine size={18}/> {busy ? 'Processando…' : 'Aplicar e baixar PDF'} <ArrowRight size={16}/></button></div></section><footer><span>tarja.</span> · privacidade com prova · feito por allyxzs <span className="foot-right"><ArrowLeft size={13}/> Volte quando precisar</span></footer></div></main></div>
}
