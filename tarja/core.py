"""PDF inspection and verified destructive redaction."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from hashlib import sha256
from io import BytesIO
from typing import Any

import pymupdf

MAX_BYTES = 20 * 1024 * 1024
MAX_PAGES = 100
MAX_MARKS = 500
PERSONAL_METADATA = ("title", "author", "subject", "keywords", "creator", "producer", "creationDate", "modDate", "trapped")


@dataclass(frozen=True)
class Mark:
    page: int
    x0: float
    y0: float
    x1: float
    y1: float


def open_pdf(data: bytes) -> pymupdf.Document:
    if not data or len(data) > MAX_BYTES:
        raise ValueError("Selecione um PDF com até 20 MB.")
    try:
        doc = pymupdf.open(stream=data, filetype="pdf")
    except Exception as exc:
        raise ValueError("Não foi possível abrir o PDF.") from exc
    if doc.needs_pass:
        doc.close()
        raise ValueError("PDF protegido por senha não é aceito nesta versão.")
    if doc.page_count < 1 or doc.page_count > MAX_PAGES:
        doc.close()
        raise ValueError("O PDF deve ter entre 1 e 100 páginas.")
    if any(page.rotation for page in doc):
        doc.close()
        raise ValueError("Páginas com rotação não são aceitas nesta versão. Salve uma cópia sem rotação antes de importar.")
    return doc


def info(data: bytes) -> dict[str, Any]:
    with open_pdf(data) as doc:
        return {"pages": doc.page_count, "sizes": [{"width": round(p.rect.width, 2), "height": round(p.rect.height, 2)} for p in doc], "metadata_fields": sum(bool(doc.metadata.get(key)) for key in PERSONAL_METADATA)}


def image(data: bytes, page_index: int, max_width: int = 1100) -> bytes:
    with open_pdf(data) as doc:
        if not 0 <= page_index < doc.page_count:
            raise ValueError("Página inexistente.")
        page = doc[page_index]
        scale = min(2, max_width / max(1, page.rect.width))
        return page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), alpha=False).tobytes("png")


def find_text(data: bytes, term: str) -> list[Mark]:
    term = term.strip()
    if len(term) < 2 or len(term) > 120:
        raise ValueError("Digite um termo de 2 a 120 caracteres.")
    matches: list[Mark] = []
    with open_pdf(data) as doc:
        for i, page in enumerate(doc):
            bounds = page.rect
            for rect in page.search_for(term):
                matches.append(Mark(i, rect.x0 / bounds.width, rect.y0 / bounds.height, rect.x1 / bounds.width, rect.y1 / bounds.height))
                if len(matches) > MAX_MARKS:
                    raise ValueError("A busca excedeu 500 marcações. Use um termo mais específico.")
    return matches


def _rect(page: pymupdf.Page, mark: Mark) -> pymupdf.Rect:
    values = [mark.x0, mark.y0, mark.x1, mark.y1]
    if not all(0 <= v <= 1 for v in values) or mark.x1 - mark.x0 < .001 or mark.y1 - mark.y0 < .001:
        raise ValueError("Área inválida ou fora da página.")
    bounds = page.rect
    return pymupdf.Rect(bounds.x0 + mark.x0*bounds.width, bounds.y0 + mark.y0*bounds.height, bounds.x0 + mark.x1*bounds.width, bounds.y0 + mark.y1*bounds.height)


def redact(data: bytes, marks: list[Mark], terms: list[str], remove_metadata: bool) -> tuple[bytes, dict[str, Any]]:
    if not marks or len(marks) > MAX_MARKS:
        raise ValueError("Marque entre 1 e 500 áreas antes de exportar.")
    if len(terms) > 50 or any(len(t.strip()) < 2 or len(t) > 120 for t in terms):
        raise ValueError("A lista de termos é inválida.")
    with open_pdf(data) as doc:
        per_page: dict[int, list[pymupdf.Rect]] = {}
        for mark in marks:
            if mark.page < 0 or mark.page >= doc.page_count:
                raise ValueError("Uma marcação aponta para uma página inexistente.")
            page = doc[mark.page]
            rect = _rect(page, mark)
            per_page.setdefault(mark.page, []).append(rect)
            page.add_redact_annot(rect, fill=(0.08, 0.09, 0.11), cross_out=False)
        for i in per_page:
            # Remove text and graphics; replace affected image pixels.
            doc[i].apply_redactions(images=2, graphics=1, text=0)
        if remove_metadata:
            # Scrub auxiliary content that could retain sensitive information.
            doc.scrub(attached_files=True, clean_pages=True, embedded_files=True,
                      hidden_text=True, javascript=True, metadata=True,
                      redactions=False, remove_links=True, reset_fields=True,
                      reset_responses=True, thumbnails=True, xml_metadata=True)
            doc.set_metadata({})
            doc.del_xml_metadata()
        output = doc.tobytes(garbage=4, deflate=True, clean=True)

    # Reopen the exported bytes: verification must inspect the saved artifact.
    with pymupdf.open(stream=output, filetype="pdf") as check:
        remaining: list[str] = []
        for term in terms:
            if any(page.search_for(term.strip()) for page in check):
                remaining.append(term)
        intersecting = 0
        for i, rects in per_page.items():
            for word in check[i].get_text("words"):
                box = pymupdf.Rect(word[:4])
                if any(box.intersects(rect) for rect in rects):
                    intersecting += 1
        if remaining or intersecting:
            raise ValueError("A verificação encontrou texto nas áreas marcadas ou termos ainda presentes. O PDF não foi liberado.")
        metadata_remaining = sum(bool(check.metadata.get(key)) for key in PERSONAL_METADATA) if remove_metadata else None
        if remove_metadata and metadata_remaining:
            raise ValueError("Metadados permaneceram no PDF exportado.")
    report = {"pages": len(per_page), "marks": len(marks), "terms_checked": len(terms), "text_intersections": 0, "metadata_removed": remove_metadata, "output_bytes": len(output), "output_sha256": sha256(output).hexdigest(), "checked_at": datetime.now(timezone.utc).isoformat(), "status": "verified"}
    return output, report
